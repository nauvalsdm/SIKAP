import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '@/firebase-applet-config.json';
import {
  auth,
  db,
  getSecondaryAuth,
  handleFirestoreError,
  OperationType,
} from '@/src/lib/firebase';
import {
  BOOTSTRAPPED_ADMIN_INTERNAL_EMAIL,
  BOOTSTRAPPED_ADMIN_USERNAME,
  FULL_READER_ROLES,
  LEGACY_BOOTSTRAPPED_ADMIN_EMAIL,
  REVIEWER_ROLE_LABELS,
  UNIT_REVIEWER_ROLES,
  authEmailToDisplayUsername,
  createSaltedAuthEmail,
  isInternalAuthEmail,
  isLeadershipJabatan,
  isUnitLeadershipJabatan,
  normalizeAuthPassword,
  suggestedRoleForJabatanAndUnit,
  usernameToAuthEmail,
  usernameToDirectoryKey,
  type AuthorityRole,
  type AuthorizedReviewer,
  type EmployeeProfile,
  type Jabatan,
  type KanwilUnit,
  type ResponseRoleLabel,
  type ReviewerRole,
} from '@/src/lib/schema';

export const SESSION_IDLE_TIMEOUT_MINUTES = 15;
const SESSION_IDLE_TIMEOUT_MS = SESSION_IDLE_TIMEOUT_MINUTES * 60 * 1000;
const SESSION_IDLE_WARNING_MS = 60 * 1000;
const LAST_ACTIVITY_STORAGE_PREFIX = 'sikap_last_activity_';

interface AuthContextValue {
  authReady: boolean;
  loadingData: boolean;
  user: User | null;
  username: string;
  profile: EmployeeProfile | null;
  reviewerRecord: AuthorizedReviewer | null;
  isBootstrappedAdmin: boolean;
  isFullSubmissionReader: boolean;
  isUnitReviewer: boolean;
  isAuthorizedReviewer: boolean;
  hasUnitJabatanDashboard: boolean;
  hasLeadershipJabatanDashboard: boolean;
  isKepalaKanwil: boolean;
  isAdmin: boolean;
  reviewerUnitLabel: string | null;
  reviewerRoleLabel: ResponseRoleLabel;
  authError: string | null;
  idleWarningSeconds: number | null;
  resetIdleTimer: () => void;
  signInWithUsername: (usernameOrEmail: string, password: string) => Promise<void>;
  registerWithUsername: (input: {
    username: string;
    password: string;
    displayName: string;
    unit: KanwilUnit;
    jabatan: Jabatan;
    nip: string;
  }) => Promise<void>;
  sendPasswordReset: (usernameOrEmail: string) => Promise<void>;
  changeOwnPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  createEmployeeAuthAccount: (input: {
    usernameOrEmail: string;
    password: string;
    displayName: string;
    forceFreshAlias?: boolean;
  }) => Promise<{ created: boolean; uid?: string; authEmail?: string; note?: string }>;
  signOut: () => Promise<void>;
  saveProfile: (input: {
    displayName: string;
    unit: KanwilUnit;
    jabatan: Jabatan;
    nip: string;
  }) => Promise<void>;
  refreshAuthData: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function mapFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';

  switch (code) {
    case 'auth/operation-not-allowed':
      return `Provider Email/Password belum diaktifkan di Firebase Console proyek "${firebaseConfig.projectId}". Buka Authentication -> Sign-in method -> Email/Password -> Enable -> Save.`;
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Username atau kata sandi tidak sesuai. Periksa kembali lalu coba lagi.';
    case 'auth/email-already-in-use':
      return 'Username tersebut sudah tercatat di sistem autentikasi. Gunakan tab Login dengan kata sandi sebelumnya, atau pilih username lain.';
    case 'auth/weak-password':
      return 'Kata sandi tidak dapat diproses oleh sistem. Coba kombinasi lain.';
    case 'auth/invalid-email':
      return 'Username tidak valid atau terlalu panjang.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan masuk. Tunggu beberapa saat sebelum mencoba lagi.';
    default:
      return error instanceof Error ? error.message : 'Terjadi kendala saat proses autentikasi.';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<EmployeeProfile | null>(null);
  const [reviewerRecord, setReviewerRecord] = useState<AuthorizedReviewer | null>(null);
  const [bootstrapAdminUid, setBootstrapAdminUid] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [idleWarningSeconds, setIdleWarningSeconds] = useState<number | null>(null);

  const pendingRegistrationRef = useRef<Promise<void> | null>(null);
  const inFlightLoadRef = useRef<{ uid: string; token: symbol; promise: Promise<void> } | null>(
    null
  );
  const lastActivityMsRef = useRef<number>(Date.now());
  const lastEventStampRef = useRef<number>(0);
  const idleSigningOutRef = useRef<boolean>(false);

  const loadUserRecords = useCallback(
    async (firebaseUser: User, options?: { force?: boolean }) => {
      if (pendingRegistrationRef.current) {
        try {
          await pendingRegistrationRef.current;
        } catch {
          // Registration errors are handled by registerWithUsername
        }
      }

      const uid = firebaseUser.uid;
      if (!options?.force && inFlightLoadRef.current?.uid === uid) {
        return inFlightLoadRef.current.promise;
      }

      if (options?.force && inFlightLoadRef.current?.uid === uid) {
        try {
          await inFlightLoadRef.current.promise;
        } catch {
          // Proceed with fresh reload
        }
      }

      const loadToken = Symbol('loadUserRecords');
      const runPromise = (async () => {
        setLoadingData(true);
        setAuthError(null);
        const emailLower = (firebaseUser.email || '').trim().toLowerCase();

    try {
      // -1. Check if this UID has been revoked by Admin before any other Firestore reads
      const revokedRef = doc(db, 'revoked_uids', uid);
      try {
        const revokedSnap = await getDoc(revokedRef);
        if (revokedSnap.exists()) {
          await firebaseSignOut(auth);
          setBootstrapAdminUid(null);
          setProfile(null);
          setReviewerRecord(null);
          setAuthError('Akun ini telah dihapus oleh Admin. Silakan daftar akun baru atau hubungi Admin.');
          return;
        }
      } catch {
        // Proceed if revoked_uids check is transiently unavailable
      }

      // 0. Check one-time system_config/bootstrap document
      const bootstrapRef = doc(db, 'system_config', 'bootstrap');
      let bootstrapSnap;
      try {
        bootstrapSnap = await getDoc(bootstrapRef);
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, 'system_config/bootstrap');
      }

      let resolvedBootstrapUid: string | null = bootstrapSnap.exists()
        ? ((bootstrapSnap.data() as { adminUid?: string }).adminUid ?? null)
        : null;

      // 1. Load employee profile
      const profileRef = doc(db, 'users', uid);
      let profileSnap;
      try {
        profileSnap = await getDoc(profileRef);
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `users/${uid}`);
      }

      let currentProfile: EmployeeProfile | null = profileSnap.exists()
        ? (profileSnap.data() as EmployeeProfile)
        : null;

      // 2. Load authorized_reviewers record
      const reviewerRef = doc(db, 'authorized_reviewers', uid);
      let reviewerSnap;
      try {
        reviewerSnap = await getDoc(reviewerRef);
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `authorized_reviewers/${uid}`);
      }

      let currentReviewer: AuthorizedReviewer | null = reviewerSnap.exists()
        ? (reviewerSnap.data() as AuthorizedReviewer)
        : null;

      // 2b. One-time initial Admin bootstrap if /system_config/bootstrap does not exist yet
      const isBootstrapEligible =
        emailLower === BOOTSTRAPPED_ADMIN_INTERNAL_EMAIL ||
        (firebaseUser.emailVerified && emailLower === LEGACY_BOOTSTRAPPED_ADMIN_EMAIL);

      if (!resolvedBootstrapUid && isBootstrapEligible) {
        const batch = writeBatch(db);
        const adminDisplayName =
          currentProfile?.displayName ||
          firebaseUser.displayName ||
          'Administrator SIKAP Kanwil DJPb Riau';

        batch.set(bootstrapRef, {
          adminUid: uid,
          initializedAt: serverTimestamp(),
        });

        if (!currentReviewer) {
          batch.set(reviewerRef, {
            uid,
            email: emailLower,
            displayName: adminDisplayName.slice(0, 120),
            role: 'admin',
            unitLabel: REVIEWER_ROLE_LABELS.admin,
            inviteId: '',
            assignedBy: uid,
            assignedAt: serverTimestamp(),
          });
        }

        if (!currentProfile) {
          batch.set(profileRef, {
            uid,
            displayName: adminDisplayName.slice(0, 120),
            email: emailLower,
            unit: 'Kepala Kanwil',
            jabatan: 'Kepala Kanwil',
            nip: '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        try {
          await batch.commit();
          resolvedBootstrapUid = uid;
          const [refreshedRev, refreshedProf] = await Promise.all([
            getDoc(reviewerRef),
            getDoc(profileRef),
          ]);
          if (refreshedRev.exists()) {
            currentReviewer = refreshedRev.data() as AuthorizedReviewer;
          }
          if (refreshedProf.exists()) {
            currentProfile = refreshedProf.data() as EmployeeProfile;
          }
        } catch (err) {
          let existingBootstrap = null;
          try {
            existingBootstrap = await getDoc(bootstrapRef);
          } catch {
            // Ignore secondary read failure and surface original error
          }
          if (existingBootstrap && existingBootstrap.exists()) {
            resolvedBootstrapUid =
              (existingBootstrap.data() as { adminUid?: string }).adminUid ?? null;
            const [refreshedRev, refreshedProf] = await Promise.all([
              getDoc(reviewerRef),
              getDoc(profileRef),
            ]);
            if (refreshedRev.exists()) {
              currentReviewer = refreshedRev.data() as AuthorizedReviewer;
            }
            if (refreshedProf.exists()) {
              currentProfile = refreshedProf.data() as EmployeeProfile;
            }
          } else {
            handleFirestoreError(err, OperationType.WRITE, 'system_config/bootstrap');
          }
        }
      }

      // 3. Check pre-authorized invite by email if profile or elevated role is not yet activated
      if ((!currentProfile || !currentReviewer) && emailLower) {
        let inviteSnap;
        try {
          const inviteQ = query(
            collection(db, 'reviewer_invites'),
            where('email', '==', emailLower),
            limit(1)
          );
          inviteSnap = await getDocs(inviteQ);
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, 'reviewer_invites');
        }

        if (inviteSnap && !inviteSnap.empty) {
          const inviteDoc = inviteSnap.docs[0];
          const inviteData = inviteDoc.data() as {
            email: string;
            displayName: string;
            role: AuthorityRole;
            unit?: KanwilUnit;
            jabatan?: Jabatan;
            nip?: string;
            createdBy: string;
          };

          if (!currentProfile && inviteData.unit) {
            const newProfilePayload = {
              uid,
              displayName:
                firebaseUser.displayName || inviteData.displayName || 'Pegawai Kanwil DJPb Riau',
              email: emailLower,
              unit: inviteData.unit,
              ...(inviteData.jabatan ? { jabatan: inviteData.jabatan } : {}),
              nip: inviteData.nip || '',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            try {
              await setDoc(profileRef, newProfilePayload);
              const createdProfileSnap = await getDoc(profileRef);
              if (createdProfileSnap.exists()) {
                currentProfile = createdProfileSnap.data() as EmployeeProfile;
              }
            } catch (err) {
              handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
            }
          }

          if (!currentReviewer && inviteData.role !== 'pegawai') {
            const elevatedRole = inviteData.role as ReviewerRole;
            const unitLabel = REVIEWER_ROLE_LABELS[elevatedRole];
            const newReviewerPayload = {
              uid,
              email: emailLower,
              displayName: firebaseUser.displayName || inviteData.displayName || unitLabel,
              role: elevatedRole,
              unitLabel,
              inviteId: inviteDoc.id,
              assignedBy: inviteData.createdBy,
              assignedAt: serverTimestamp(),
            };
            try {
              await setDoc(reviewerRef, newReviewerPayload);
              const activatedSnap = await getDoc(reviewerRef);
              if (activatedSnap.exists()) {
                currentReviewer = activatedSnap.data() as AuthorizedReviewer;
              }
            } catch (err) {
              handleFirestoreError(err, OperationType.CREATE, `authorized_reviewers/${uid}`);
            }
          }
        }
      }

      // 4. Fallback: check pending self-registration unit/jabatan/NIP saved during Daftar Akun
      if (!currentProfile && emailLower) {
        try {
          const rawPending = window.localStorage.getItem(`sikap_pending_profile_${emailLower}`);
          if (rawPending) {
            const parsed = JSON.parse(rawPending) as {
              displayName?: string;
              unit?: KanwilUnit;
              jabatan?: Jabatan;
              nip?: string;
            };
            if (parsed.unit) {
              const selfProfilePayload = {
                uid,
                displayName:
                  firebaseUser.displayName || parsed.displayName || 'Pegawai Kanwil DJPb Riau',
                email: emailLower,
                unit: parsed.unit,
                ...(parsed.jabatan ? { jabatan: parsed.jabatan } : {}),
                nip: parsed.nip || '',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              };
              await setDoc(profileRef, selfProfilePayload);
              const createdSnap = await getDoc(profileRef);
              if (createdSnap.exists()) {
                currentProfile = createdSnap.data() as EmployeeProfile;
              }
              window.localStorage.removeItem(`sikap_pending_profile_${emailLower}`);
            }
          }
        } catch {
          // Ignore malformed local storage
        }
      }

      // 4b. Auto-activate unit/sub-unit leadership (Kepala Bidang, Kepala Bagian, Kasubbag, Kasi)
      // Strictly excludes 'kepala_kanwil' and 'admin', which still require Admin approval/invite.
      if (!currentReviewer && currentProfile && emailLower) {
        const autoRole = suggestedRoleForJabatanAndUnit(
          currentProfile.jabatan,
          currentProfile.unit
        );
        if (autoRole && UNIT_REVIEWER_ROLES.includes(autoRole)) {
          const unitLabel = REVIEWER_ROLE_LABELS[autoRole];
          const autoReviewerPayload = {
            uid,
            email: emailLower,
            displayName: (
              currentProfile.displayName ||
              firebaseUser.displayName ||
              unitLabel
            ).slice(0, 120),
            role: autoRole,
            unitLabel,
            inviteId: '',
            assignedBy: uid,
            assignedAt: serverTimestamp(),
          };
          try {
            await setDoc(reviewerRef, autoReviewerPayload);
            const autoSnap = await getDoc(reviewerRef);
            if (autoSnap.exists()) {
              currentReviewer = autoSnap.data() as AuthorizedReviewer;
            }
          } catch (err) {
            console.error('Auto-activation of unit leadership reviewer failed:', err);
          }
        }
      }

        // 5. Sync / enforce username_directory status for active accounts
        const displayUsername = authEmailToDisplayUsername(emailLower);
        const dirKey = usernameToDirectoryKey(displayUsername);
        if (dirKey && dirKey.length <= 128 && emailLower && (currentProfile || currentReviewer)) {
          try {
            const dirRef = doc(db, 'username_directory', dirKey);
            const dirSnap = await getDoc(dirRef);
            if (!dirSnap.exists()) {
              await setDoc(dirRef, {
                authAlias: emailLower,
                status: 'active',
                updatedAt: serverTimestamp(),
              });
            } else {
              const dirData = dirSnap.data() as { authAlias?: string; status?: string };
              const activeAlias = (dirData.authAlias || '').trim().toLowerCase();
              if (
                !isBootstrapEligible &&
                (dirData.status === 'deleted' || (dirData.status === 'active' && activeAlias && activeAlias !== emailLower))
              ) {
                await firebaseSignOut(auth);
                setBootstrapAdminUid(null);
                setProfile(null);
                setReviewerRecord(null);
                setAuthError('Username ini telah dihapus atau digantikan oleh Admin.');
                return;
              }
            }
          } catch {
            // Non-fatal if directory sync is skipped transiently
          }
        }

        setBootstrapAdminUid(resolvedBootstrapUid);
        setProfile(currentProfile);
        setReviewerRecord(currentReviewer);
      } finally {
        if (inFlightLoadRef.current?.token === loadToken) {
          inFlightLoadRef.current = null;
        }
        setLoadingData(false);
      }
      })();

      inFlightLoadRef.current = { uid, token: loadToken, promise: runPromise };
      return runPromise;
    },
    []
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        void loadUserRecords(firebaseUser);
      } else {
        setProfile(null);
        setReviewerRecord(null);
        setBootstrapAdminUid(null);
        setLoadingData(false);
      }
    });
    return unsubscribe;
  }, [loadUserRecords]);

  // Real-time sync for revocation, role changes, and profile updates on active sessions
  useEffect(() => {
    const uid = user?.uid;
    if (!authReady || loadingData || !uid) return;

    let unsubscribed = false;

    const handleRevokedSignOut = async (message: string) => {
      if (unsubscribed) return;
      try {
        await firebaseSignOut(auth);
      } catch {
        // Ignore secondary sign-out errors
      }
      if (!unsubscribed) {
        setBootstrapAdminUid(null);
        setProfile(null);
        setReviewerRecord(null);
        setAuthError(message);
      }
    };

    const unsubRevoked = onSnapshot(
      doc(db, 'revoked_uids', uid),
      (snap) => {
        if (snap.exists()) {
          void handleRevokedSignOut(
            'Akun ini telah dihapus atau diperbarui aksesnya oleh Admin. Silakan login kembali atau daftar akun baru.'
          );
        }
      },
      (err) => {
        if (!auth.currentUser || auth.currentUser.uid !== uid) return;
        handleFirestoreError(err, OperationType.GET, `revoked_uids/${uid}`);
      }
    );

    const unsubReviewer = onSnapshot(
      doc(db, 'authorized_reviewers', uid),
      (snap) => {
        if (pendingRegistrationRef.current) return;
        setReviewerRecord(snap.exists() ? (snap.data() as AuthorizedReviewer) : null);
      },
      async (err) => {
        if (!auth.currentUser || auth.currentUser.uid !== uid) return;
        try {
          const revSnap = await getDoc(doc(db, 'revoked_uids', uid));
          if (revSnap.exists()) {
            await handleRevokedSignOut(
              'Akun ini telah dihapus atau diperbarui aksesnya oleh Admin. Silakan login kembali atau daftar akun baru.'
            );
            return;
          }
        } catch {
          // Fall through to structured error handler if not revoked
        }
        handleFirestoreError(err, OperationType.GET, `authorized_reviewers/${uid}`);
      }
    );

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (pendingRegistrationRef.current) return;
        if (snap.exists()) {
          setProfile(snap.data() as EmployeeProfile);
        }
      },
      async (err) => {
        if (!auth.currentUser || auth.currentUser.uid !== uid) return;
        try {
          const revSnap = await getDoc(doc(db, 'revoked_uids', uid));
          if (revSnap.exists()) {
            await handleRevokedSignOut(
              'Akun ini telah dihapus atau diperbarui aksesnya oleh Admin. Silakan login kembali atau daftar akun baru.'
            );
            return;
          }
        } catch {
          // Fall through to structured error handler if not revoked
        }
        handleFirestoreError(err, OperationType.GET, `users/${uid}`);
      }
    );

    return () => {
      unsubscribed = true;
      unsubRevoked();
      unsubReviewer();
      unsubProfile();
    };
  }, [authReady, loadingData, user?.uid]);

  const stampUserActivity = useCallback((uid?: string) => {
    const now = Date.now();
    lastActivityMsRef.current = now;
    lastEventStampRef.current = now;
    setIdleWarningSeconds((prev) => (prev === null ? prev : null));
    if (uid) {
      try {
        window.sessionStorage.setItem(`${LAST_ACTIVITY_STORAGE_PREFIX}${uid}`, String(now));
      } catch {
        // Ignore storage unavailability
      }
    }
  }, []);

  const resetIdleTimer = useCallback(() => {
    if (!user?.uid) return;
    stampUserActivity(user.uid);
  }, [stampUserActivity, user?.uid]);

  // Automatic logout when application is left idle (PC & Mobile, including background/sleep tabs)
  useEffect(() => {
    const uid = user?.uid;
    if (!authReady || !uid) {
      setIdleWarningSeconds(null);
      idleSigningOutRef.current = false;
      return;
    }

    idleSigningOutRef.current = false;
    let initialMs = Date.now();
    try {
      const storedRaw = window.sessionStorage.getItem(`${LAST_ACTIVITY_STORAGE_PREFIX}${uid}`);
      if (storedRaw) {
        const parsed = Number(storedRaw);
        if (Number.isFinite(parsed) && parsed > 0 && parsed <= initialMs) {
          initialMs = parsed;
        }
      } else {
        window.sessionStorage.setItem(`${LAST_ACTIVITY_STORAGE_PREFIX}${uid}`, String(initialMs));
      }
    } catch {
      // Ignore storage errors
    }
    lastActivityMsRef.current = initialMs;

    const performIdleLogout = async () => {
      if (idleSigningOutRef.current) return;
      idleSigningOutRef.current = true;
      setIdleWarningSeconds(null);
      try {
        window.sessionStorage.removeItem(`${LAST_ACTIVITY_STORAGE_PREFIX}${uid}`);
      } catch {
        // Ignore storage errors
      }
      try {
        await firebaseSignOut(auth);
      } catch {
        // Ignore sign-out errors
      }
      setBootstrapAdminUid(null);
      setProfile(null);
      setReviewerRecord(null);
      setAuthError(
        `Sesi Anda terlogout otomatis karena aplikasi tidak digunakan selama ${SESSION_IDLE_TIMEOUT_MINUTES} menit. Silakan login kembali.`
      );
    };

    const evaluateIdleState = () => {
      if (idleSigningOutRef.current) return;
      const elapsed = Date.now() - lastActivityMsRef.current;
      const remaining = SESSION_IDLE_TIMEOUT_MS - elapsed;
      if (remaining <= 0) {
        void performIdleLogout();
        return;
      }
      if (remaining <= SESSION_IDLE_WARNING_MS) {
        setIdleWarningSeconds(Math.max(1, Math.ceil(remaining / 1000)));
      } else {
        setIdleWarningSeconds((prev) => (prev === null ? prev : null));
      }
    };

    const handleUserActivity = () => {
      if (idleSigningOutRef.current) return;
      const now = Date.now();
      if (now - lastEventStampRef.current < 1000) return;
      // If already expired before this wakeup tap, enforce logout immediately
      if (now - lastActivityMsRef.current >= SESSION_IDLE_TIMEOUT_MS) {
        void performIdleLogout();
        return;
      }
      stampUserActivity(uid);
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        evaluateIdleState();
      }
    };

    evaluateIdleState();

    const activityEvents: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'touchstart',
      'wheel',
    ];
    activityEvents.forEach((evt) => {
      window.addEventListener(evt, handleUserActivity, { passive: true });
    });
    window.addEventListener('scroll', handleUserActivity, { passive: true, capture: true });
    window.addEventListener('focus', evaluateIdleState);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    const intervalId = window.setInterval(evaluateIdleState, 1000);

    return () => {
      window.clearInterval(intervalId);
      activityEvents.forEach((evt) => {
        window.removeEventListener(evt, handleUserActivity);
      });
      window.removeEventListener('scroll', handleUserActivity, { capture: true });
      window.removeEventListener('focus', evaluateIdleState);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [authReady, stampUserActivity, user?.uid]);

  const signInWithUsername = useCallback(async (usernameOrEmail: string, password: string) => {
    setAuthError(null);
    const cleanInput = usernameOrEmail.trim();
    const dirKey = usernameToDirectoryKey(cleanInput);
    let authEmail = usernameToAuthEmail(cleanInput);

    try {
      if (dirKey && dirKey.length <= 128) {
        const dirSnap = await getDoc(doc(db, 'username_directory', dirKey));
        if (dirSnap.exists()) {
          const dirData = dirSnap.data() as { authAlias?: string; status?: string };
          if (dirData.status === 'deleted') {
            throw new Error(
              'Username tersebut telah dihapus oleh Admin. Silakan gunakan tab Daftar Akun untuk mendaftar ulang atau hubungi Admin.'
            );
          }
          if (dirData.status === 'active' && dirData.authAlias) {
            authEmail = dirData.authAlias.trim().toLowerCase();
          }
        }
      }

      const cred = await signInWithEmailAndPassword(auth, authEmail, normalizeAuthPassword(password));
      const revokedSnap = await getDoc(doc(db, 'revoked_uids', cred.user.uid));
      if (revokedSnap.exists()) {
        await firebaseSignOut(auth);
        throw new Error('Akun ini telah dihapus oleh Admin. Silakan daftar ulang atau hubungi Admin.');
      }
      stampUserActivity(cred.user.uid);
    } catch (error: unknown) {
      const msg = mapFirebaseAuthError(error);
      setAuthError(msg);
      throw new Error(msg);
    }
  }, [stampUserActivity]);

  const registerWithUsername = useCallback(
    async (input: {
      username: string;
      password: string;
      displayName: string;
      unit: KanwilUnit;
      jabatan: Jabatan;
      nip: string;
    }) => {
      setAuthError(null);
      const cleanUsername = input.username.trim();
      const dirKey = usernameToDirectoryKey(cleanUsername);
      const dirRef = dirKey && dirKey.length <= 128 ? doc(db, 'username_directory', dirKey) : null;
      const defaultAuthEmail = usernameToAuthEmail(cleanUsername);
      const cleanName = input.displayName.trim();
      const cleanNip = input.nip.trim();

      let usedAuthEmail = defaultAuthEmail;
      const registrationPromise = (async (): Promise<User> => {
        let dirStatus: string | null = null;
        let dirAlias = '';

        if (dirRef) {
          try {
            const dirSnap = await getDoc(dirRef);
            if (dirSnap.exists()) {
              const dirData = dirSnap.data() as { authAlias?: string; status?: string };
              dirStatus = dirData.status || null;
              dirAlias = (dirData.authAlias || '').trim().toLowerCase();
            }
          } catch {
            // Proceed with default email if directory read fails
          }
        }

        if (dirStatus === 'deleted') {
          usedAuthEmail = isInternalAuthEmail(defaultAuthEmail)
            ? createSaltedAuthEmail(cleanUsername)
            : defaultAuthEmail;
        } else if (dirStatus === 'active' && dirAlias) {
          usedAuthEmail = dirAlias;
        }

        try {
          window.localStorage.setItem(
            `sikap_pending_profile_${usedAuthEmail}`,
            JSON.stringify({
              displayName: cleanName,
              unit: input.unit,
              jabatan: input.jabatan,
              nip: cleanNip,
            })
          );
        } catch {
          // Ignore storage unavailability
        }

        let cred;
        if (dirStatus === 'active' && dirAlias) {
          try {
            cred = await signInWithEmailAndPassword(
              auth,
              dirAlias,
              normalizeAuthPassword(input.password)
            );
            const revokedSnap = await getDoc(doc(db, 'revoked_uids', cred.user.uid));
            if (revokedSnap.exists()) {
              await firebaseSignOut(auth);
              throw new Error(
                `Username "${cleanUsername}" sudah dinonaktifkan oleh Admin. Hubungi Admin atau pilih username lain.`
              );
            }
          } catch (signInErr: unknown) {
            if (signInErr instanceof Error && signInErr.message.includes('dinonaktifkan')) {
              throw signInErr;
            }
            throw new Error(
              `Username "${cleanUsername}" sudah terdaftar. Silakan gunakan tab Login atau pilih username lain.`
            );
          }
        } else {
          try {
            cred = await createUserWithEmailAndPassword(
              auth,
              usedAuthEmail,
              normalizeAuthPassword(input.password)
            );
          } catch (createErr: unknown) {
            const createCode =
              typeof createErr === 'object' && createErr !== null && 'code' in createErr
                ? String((createErr as { code: unknown }).code)
                : '';
            if (createCode === 'auth/email-already-in-use') {
              if (dirStatus === 'deleted' && isInternalAuthEmail(defaultAuthEmail)) {
                usedAuthEmail = createSaltedAuthEmail(cleanUsername);
                cred = await createUserWithEmailAndPassword(
                  auth,
                  usedAuthEmail,
                  normalizeAuthPassword(input.password)
                );
              } else {
                try {
                  cred = await signInWithEmailAndPassword(
                    auth,
                    usedAuthEmail,
                    normalizeAuthPassword(input.password)
                  );
                  const revokedSnap = await getDoc(doc(db, 'revoked_uids', cred.user.uid));
                  if (revokedSnap.exists()) {
                    await firebaseSignOut(auth);
                    throw new Error(
                      `Username "${cleanUsername}" pernah dihapus. Minta Admin membebaskannya melalui Menu Admin atau pilih username lain.`
                    );
                  }
                } catch (recoverErr: unknown) {
                  if (
                    recoverErr instanceof Error &&
                    recoverErr.message.includes('pernah dihapus')
                  ) {
                    throw recoverErr;
                  }
                  throw new Error(
                    `Username "${cleanUsername}" sudah terdaftar. Silakan gunakan tab Login, pilih username lain, atau hapus melalui Menu Admin.`
                  );
                }
              }
            } else {
              throw createErr;
            }
          }
        }

        if (cleanName && cred.user.displayName !== cleanName) {
          await updateProfile(cred.user, { displayName: cleanName });
        }

        // Persist initial profile before onAuthStateChanged proceeds (also recovers deleted directory entries)
        const profileRef = doc(db, 'users', cred.user.uid);
        const existingSnap = await getDoc(profileRef);
        if (!existingSnap.exists()) {
          await setDoc(profileRef, {
            uid: cred.user.uid,
            displayName: cleanName || 'Pegawai Kanwil DJPb Riau',
            email: usedAuthEmail,
            unit: input.unit,
            jabatan: input.jabatan,
            nip: cleanNip,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (input.jabatan && (existingSnap.data() as EmployeeProfile).jabatan !== input.jabatan) {
          await updateDoc(profileRef, {
            jabatan: input.jabatan,
            updatedAt: serverTimestamp(),
          });
        }

        if (dirRef) {
          await setDoc(dirRef, {
            authAlias: usedAuthEmail,
            status: 'active',
            updatedAt: serverTimestamp(),
          });
        }

        try {
          window.localStorage.removeItem(`sikap_pending_profile_${usedAuthEmail}`);
        } catch {
          // Ignore
        }
        return cred.user;
      })();

      const trackingPromise = registrationPromise.then(
        () => undefined,
        () => undefined
      );
      pendingRegistrationRef.current = trackingPromise;

      let registeredUser: User;
      try {
        registeredUser = await registrationPromise;
      } catch (error: unknown) {
        try {
          window.localStorage.removeItem(`sikap_pending_profile_${usedAuthEmail}`);
        } catch {
          // Ignore
        }
        const msg = mapFirebaseAuthError(error);
        setAuthError(msg);
        throw new Error(msg);
      } finally {
        if (pendingRegistrationRef.current === trackingPromise) {
          pendingRegistrationRef.current = null;
        }
      }

      stampUserActivity(registeredUser.uid);
      await loadUserRecords(registeredUser, { force: true });
    },
    [loadUserRecords, stampUserActivity]
  );

  const sendPasswordReset = useCallback(async (usernameOrEmail: string) => {
    setAuthError(null);
    const authEmail = usernameToAuthEmail(usernameOrEmail);
    try {
      await sendPasswordResetEmail(auth, authEmail);
    } catch (error: unknown) {
      const msg = mapFirebaseAuthError(error);
      setAuthError(msg);
      throw new Error(msg);
    }
  }, []);

  const changeOwnPassword = useCallback(async (currentPassword: string, newPassword: string) => {
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.email) {
      throw new Error('Sesi akun tidak ditemukan. Silakan login kembali.');
    }
    try {
      const credential = EmailAuthProvider.credential(
        currentUser.email,
        normalizeAuthPassword(currentPassword)
      );
      await reauthenticateWithCredential(currentUser, credential);
      await updatePassword(currentUser, normalizeAuthPassword(newPassword));
    } catch (error: unknown) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code: unknown }).code)
          : '';
      if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        throw new Error('Kata sandi saat ini tidak sesuai.');
      }
      if (code === 'auth/weak-password') {
        throw new Error('Kata sandi baru tidak dapat diproses oleh sistem.');
      }
      if (code === 'auth/requires-recent-login') {
        throw new Error('Demi keamanan, silakan Logout lalu Login ulang sebelum mengganti kata sandi.');
      }
      throw new Error(mapFirebaseAuthError(error));
    }
  }, []);

  const createEmployeeAuthAccount = useCallback(
    async (input: {
      usernameOrEmail: string;
      password: string;
      displayName: string;
      forceFreshAlias?: boolean;
    }): Promise<{ created: boolean; uid?: string; authEmail?: string; note?: string }> => {
      const secAuth = getSecondaryAuth();
      const cleanInput = input.usernameOrEmail.trim();
      const defaultAuthEmail = usernameToAuthEmail(cleanInput);
      const isInternal = isInternalAuthEmail(defaultAuthEmail);
      const isBootstrapUsername = cleanInput.toLowerCase() === BOOTSTRAPPED_ADMIN_USERNAME;
      const dirKey = usernameToDirectoryKey(cleanInput);

      let targetAuthEmail = defaultAuthEmail;
      if (isInternal && !isBootstrapUsername) {
        if (input.forceFreshAlias) {
          targetAuthEmail = createSaltedAuthEmail(cleanInput);
        } else if (dirKey && dirKey.length <= 128) {
          try {
            const dirSnap = await getDoc(doc(db, 'username_directory', dirKey));
            if (dirSnap.exists()) {
              const dirData = dirSnap.data() as { status?: string };
              if (dirData.status === 'deleted') {
                targetAuthEmail = createSaltedAuthEmail(cleanInput);
              }
            }
          } catch {
            // Proceed with default email
          }
        }
      }

      try {
        const cred = await createUserWithEmailAndPassword(
          secAuth,
          targetAuthEmail,
          normalizeAuthPassword(input.password)
        );
        const createdUid = cred.user.uid;
        if (input.displayName.trim()) {
          await updateProfile(cred.user, { displayName: input.displayName.trim() });
        }
        await firebaseSignOut(secAuth);
        return { created: true, uid: createdUid, authEmail: targetAuthEmail };
      } catch (error: unknown) {
        const code =
          typeof error === 'object' && error !== null && 'code' in error
            ? String((error as { code: unknown }).code)
            : '';

        if (code === 'auth/email-already-in-use') {
          if (isInternal && !isBootstrapUsername) {
            try {
              const saltedEmail = createSaltedAuthEmail(cleanInput);
              const saltedCred = await createUserWithEmailAndPassword(
                secAuth,
                saltedEmail,
                normalizeAuthPassword(input.password)
              );
              const saltedUid = saltedCred.user.uid;
              if (input.displayName.trim()) {
                await updateProfile(saltedCred.user, { displayName: input.displayName.trim() });
              }
              await firebaseSignOut(secAuth);
              return { created: true, uid: saltedUid, authEmail: saltedEmail };
            } catch {
              try {
                await firebaseSignOut(secAuth);
              } catch {
                // ignore cleanup error
              }
            }
          }

          try {
            const existingCred = await signInWithEmailAndPassword(
              secAuth,
              targetAuthEmail,
              normalizeAuthPassword(input.password)
            );
            const existingUid = existingCred.user.uid;
            const revokedSnap = await getDoc(doc(db, 'revoked_uids', existingUid));
            await firebaseSignOut(secAuth);
            if (!revokedSnap.exists()) {
              return { created: true, uid: existingUid, authEmail: targetAuthEmail };
            }
            return {
              created: false,
              note: 'Akun lama sudah dicabut. Silakan coba lagi untuk membuat alias baru.',
            };
          } catch {
            try {
              await firebaseSignOut(secAuth);
            } catch {
              // ignore cleanup error
            }
            return {
              created: false,
              note: 'Username tersebut sudah terdaftar sebelumnya dengan kata sandi berbeda; data kewenangan tetap disimpan sebagai pra-otorisasi.',
            };
          }
        }

        try {
          await firebaseSignOut(secAuth);
        } catch {
          // ignore cleanup error
        }

        if (code === 'auth/operation-not-allowed') {
          return {
            created: false,
            note: 'Kewenangan tersimpan, namun provider Email/Password belum diaktifkan di Firebase Console (Authentication -> Sign-in method -> Email/Password).',
          };
        }
        return {
          created: false,
          note: mapFirebaseAuthError(error),
        };
      }
    },
    []
  );

  const signOut = useCallback(async () => {
    const activeUid = auth.currentUser?.uid;
    if (activeUid) {
      try {
        window.sessionStorage.removeItem(`${LAST_ACTIVITY_STORAGE_PREFIX}${activeUid}`);
      } catch {
        // Ignore storage errors
      }
    }
    setIdleWarningSeconds(null);
    await firebaseSignOut(auth);
    setProfile(null);
    setReviewerRecord(null);
    setBootstrapAdminUid(null);
  }, []);

  const saveProfile = useCallback(
    async (input: { displayName: string; unit: KanwilUnit; jabatan: Jabatan; nip: string }) => {
      if (!user || !user.email) {
        throw new Error('Sesi pengguna tidak ditemukan.');
      }
      const uid = user.uid;
      const profileRef = doc(db, 'users', uid);
      const cleanName = input.displayName.trim();
      const cleanNip = input.nip.trim();

      if (profile) {
        try {
          await updateDoc(profileRef, {
            displayName: cleanName,
            unit: input.unit,
            jabatan: input.jabatan,
            nip: cleanNip,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
        }
      } else {
        try {
          await setDoc(profileRef, {
            uid,
            displayName: cleanName,
            email: user.email.toLowerCase(),
            unit: input.unit,
            jabatan: input.jabatan,
            nip: cleanNip,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
        }
      }

      const refreshed = await getDoc(profileRef);
      if (refreshed.exists()) {
        setProfile(refreshed.data() as EmployeeProfile);
      }

      if (!reviewerRecord) {
        const autoRole = suggestedRoleForJabatanAndUnit(input.jabatan, input.unit);
        if (autoRole && UNIT_REVIEWER_ROLES.includes(autoRole)) {
          const reviewerRef = doc(db, 'authorized_reviewers', uid);
          const unitLabel = REVIEWER_ROLE_LABELS[autoRole];
          try {
            await setDoc(reviewerRef, {
              uid,
              email: user.email.toLowerCase(),
              displayName: (cleanName || user.displayName || unitLabel).slice(0, 120),
              role: autoRole,
              unitLabel,
              inviteId: '',
              assignedBy: uid,
              assignedAt: serverTimestamp(),
            });
            const revSnap = await getDoc(reviewerRef);
            if (revSnap.exists()) {
              setReviewerRecord(revSnap.data() as AuthorizedReviewer);
            }
          } catch (err) {
            console.error('Auto-activation on profile save failed:', err);
          }
        }
      }
    },
    [profile, reviewerRecord, user]
  );

  const refreshAuthData = useCallback(async () => {
    if (user) {
      await loadUserRecords(user, { force: true });
    }
  }, [loadUserRecords, user]);

  const emailLower = (user?.email || '').trim().toLowerCase();
  const isBootstrappedAdmin = Boolean(
    user &&
      ((bootstrapAdminUid && user.uid === bootstrapAdminUid) ||
        (user.emailVerified && emailLower === LEGACY_BOOTSTRAPPED_ADMIN_EMAIL))
  );

  const isFullSubmissionReader = Boolean(
    user &&
      (isBootstrappedAdmin ||
        (reviewerRecord !== null && FULL_READER_ROLES.includes(reviewerRecord.role)))
  );

  const isUnitReviewer = Boolean(
    user &&
      reviewerRecord !== null &&
      UNIT_REVIEWER_ROLES.includes(reviewerRecord.role)
  );

  const isAuthorizedReviewer = isFullSubmissionReader || isUnitReviewer;

  const hasUnitJabatanDashboard = Boolean(
    user && isUnitLeadershipJabatan(profile?.jabatan)
  );

  const hasLeadershipJabatanDashboard = Boolean(
    user && isLeadershipJabatan(profile?.jabatan)
  );

  const isKepalaKanwil = Boolean(user && reviewerRecord?.role === 'kepala_kanwil');

  const isAdmin = Boolean(
    user &&
      (isBootstrappedAdmin ||
        reviewerRecord?.role === 'admin' ||
        reviewerRecord?.role === 'kepala_kanwil')
  );

  const reviewerUnitLabel = reviewerRecord
    ? REVIEWER_ROLE_LABELS[reviewerRecord.role] || reviewerRecord.unitLabel
    : null;

  const reviewerRoleLabel: ResponseRoleLabel =
    reviewerRecord && reviewerRecord.role !== 'admin'
      ? (REVIEWER_ROLE_LABELS[reviewerRecord.role] as ResponseRoleLabel)
      : isBootstrappedAdmin || reviewerRecord?.role === 'admin'
        ? 'Administrator'
        : 'Pegawai Pelapor';

  const username = authEmailToDisplayUsername(user?.email);

  return (
    <AuthContext.Provider
      value={{
        authReady,
        loadingData,
        user,
        username,
        profile,
        reviewerRecord,
        isBootstrappedAdmin,
        isFullSubmissionReader,
        isUnitReviewer,
        isAuthorizedReviewer,
        hasUnitJabatanDashboard,
        hasLeadershipJabatanDashboard,
        isKepalaKanwil,
        isAdmin,
        reviewerUnitLabel,
        reviewerRoleLabel,
        authError,
        idleWarningSeconds,
        resetIdleTimer,
        signInWithUsername,
        registerWithUsername,
        sendPasswordReset,
        changeOwnPassword,
        createEmployeeAuthAccount,
        signOut,
        saveProfile,
        refreshAuthData,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}

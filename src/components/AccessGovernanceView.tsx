import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Pencil,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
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
} from 'firebase/firestore';
import { useAuth } from '@/src/contexts/AuthContext';
import { db, handleFirestoreError, OperationType } from '@/src/lib/firebase';
import {
  ALL_AUTHORITY_ROLES,
  AUTHORITY_ROLE_DESCRIPTIONS,
  AUTHORITY_ROLE_GROUPS,
  AUTHORITY_ROLE_LABELS,
  BOOTSTRAPPED_ADMIN_INTERNAL_EMAIL,
  BOOTSTRAPPED_ADMIN_USERNAME,
  FIELD_LIMITS,
  JABATAN_GROUPS,
  KANWIL_UNITS,
  LEGACY_BOOTSTRAPPED_ADMIN_EMAIL,
  PARENT_UNIT_REVIEWER_ROLES,
  REVIEWER_ROLE_LABELS,
  SUBUNIT_REVIEWER_ROLES,
  UNIT_REVIEWER_ROLES,
  authEmailToDisplayUsername,
  generateSafeId,
  isInternalAuthEmail,
  isUnitLeadershipJabatan,
  isValidUsernameOrEmailInput,
  jabatanForReviewerRole,
  roleToUnit,
  suggestedRoleForJabatanAndUnit,
  suggestedUnitForJabatan,
  usernameToAuthEmail,
  usernameToDirectoryKey,
  type AuthorityRole,
  type AuthorizedReviewer,
  type EmployeeProfile,
  type Jabatan,
  type KanwilUnit,
  type ReviewerInvite,
  type ReviewerRole,
} from '@/src/lib/schema';

type AdminSectionTab = 'directory' | 'create' | 'my_password';
type FilterTab =
  | 'semua'
  | 'pimpinan_utama'
  | 'bidang_bagian'
  | 'kasubbag_kasi'
  | 'pegawai'
  | 'pending'
  | AuthorityRole;

interface UnifiedDirectoryRow {
  key: string;
  source: 'registered' | 'pending';
  uid?: string;
  inviteId?: string;
  displayName: string;
  username: string;
  email: string;
  nip: string;
  unit: KanwilUnit;
  jabatan?: Jabatan;
  role: AuthorityRole;
  isSystemOwner: boolean;
  isSelf: boolean;
}

function generateStrongPassword(length = 12): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const all = upper + lower + digits;
  const picks = [
    upper.charAt(Math.floor(Math.random() * upper.length)),
    lower.charAt(Math.floor(Math.random() * lower.length)),
    digits.charAt(Math.floor(Math.random() * digits.length)),
  ];
  for (let i = picks.length; i < length; i += 1) {
    picks.push(all.charAt(Math.floor(Math.random() * all.length)));
  }
  return picks.sort(() => Math.random() - 0.5).join('');
}

export function AccessGovernanceView() {
  const {
    authReady,
    user,
    username,
    isAdmin,
    refreshAuthData,
    createEmployeeAuthAccount,
    sendPasswordReset,
    changeOwnPassword,
  } = useAuth();

  const [sectionTab, setSectionTab] = useState<AdminSectionTab>('directory');
  const [reviewers, setReviewers] = useState<AuthorizedReviewer[]>([]);
  const [invites, setInvites] = useState<ReviewerInvite[]>([]);
  const [employees, setEmployees] = useState<EmployeeProfile[]>([]);
  const [loading, setLoading] = useState(true);

  const [inviteUsername, setInviteUsername] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteNip, setInviteNip] = useState('');
  const [inviteUnit, setInviteUnit] = useState<KanwilUnit>('Bagian Umum');
  const [inviteJabatan, setInviteJabatan] = useState<Jabatan>('Pelaksana');
  const [inviteRole, setInviteRole] = useState<AuthorityRole>('pegawai');
  const [createLoginAccount, setCreateLoginAccount] = useState(true);
  const [initialPassword, setInitialPassword] = useState('');
  const [showInitialPassword, setShowInitialPassword] = useState(false);
  const [savingForm, setSavingForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [createdCredentials, setCreatedCredentials] = useState<{
    username: string;
    password: string;
    roleLabel: string;
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  // Admin own password change state
  const [currPass, setCurrPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [savingAdminPass, setSavingAdminPass] = useState(false);
  const [adminPassError, setAdminPassError] = useState<string | null>(null);
  const [adminPassSuccess, setAdminPassSuccess] = useState<string | null>(null);

  const [filterTab, setFilterTab] = useState<FilterTab>('semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [directoryNotice, setDirectoryNotice] = useState<string | null>(null);
  const [directoryError, setDirectoryError] = useState<string | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [orphanUsernameInput, setOrphanUsernameInput] = useState('');
  const [freeingUsername, setFreeingUsername] = useState(false);

  // Edit user modal state
  const [editingRow, setEditingRow] = useState<UnifiedDirectoryRow | null>(null);
  const [editName, setEditName] = useState('');
  const [editNip, setEditNip] = useState('');
  const [editUnit, setEditUnit] = useState<KanwilUnit>('Bagian Umum');
  const [editJabatan, setEditJabatan] = useState<Jabatan>('Pelaksana');
  const [editRole, setEditRole] = useState<AuthorityRole>('pegawai');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Password modal state for row actions
  const [passwordModalRow, setPasswordModalRow] = useState<UnifiedDirectoryRow | null>(null);
  const [reissueUsername, setReissueUsername] = useState('');
  const [reissuePassword, setReissuePassword] = useState('');
  const [showReissuePassword, setShowReissuePassword] = useState(true);
  const [removeOldOnReissue, setRemoveOldOnReissue] = useState(false);
  const [savingPasswordModal, setSavingPasswordModal] = useState(false);
  const [passwordModalError, setPasswordModalError] = useState<string | null>(null);
  const [passwordModalSuccess, setPasswordModalSuccess] = useState<string | null>(null);
  const [reissuedCreds, setReissuedCreds] = useState<{
    username: string;
    password: string;
  } | null>(null);
  const [copiedReissue, setCopiedReissue] = useState(false);

  useEffect(() => {
    if (!authReady || !user || !isAdmin) return;
    setLoading(true);

    let loadedCount = 0;
    const markLoaded = () => {
      loadedCount += 1;
      if (loadedCount >= 3) setLoading(false);
    };

    const unsubReviewers = onSnapshot(
      query(collection(db, 'authorized_reviewers'), limit(150)),
      (snap) => {
        setReviewers(snap.docs.map((d) => d.data() as AuthorizedReviewer));
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'authorized_reviewers')
    );

    const unsubInvites = onSnapshot(
      query(collection(db, 'reviewer_invites'), limit(150)),
      (snap) => {
        setInvites(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ReviewerInvite, 'id'>),
          }))
        );
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'reviewer_invites')
    );

    const unsubEmployees = onSnapshot(
      query(collection(db, 'users'), limit(200)),
      (snap) => {
        setEmployees(snap.docs.map((d) => d.data() as EmployeeProfile));
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );

    return () => {
      unsubReviewers();
      unsubInvites();
      unsubEmployees();
    };
  }, [authReady, isAdmin, user]);

  // Merge registered users + authorized_reviewers + pending invites
  const unifiedRows = useMemo<UnifiedDirectoryRow[]>(() => {
    const reviewerByUid = new Map<string, AuthorizedReviewer>();
    for (const rev of reviewers) {
      reviewerByUid.set(rev.uid, rev);
    }

    const registeredEmails = new Set<string>();
    const rows: UnifiedDirectoryRow[] = [];

    for (const emp of employees) {
      const emailLower = emp.email.toLowerCase();
      registeredEmails.add(emailLower);
      const rev = reviewerByUid.get(emp.uid);
      const isSystemOwner =
        emailLower === BOOTSTRAPPED_ADMIN_INTERNAL_EMAIL ||
        emailLower === LEGACY_BOOTSTRAPPED_ADMIN_EMAIL;
      const effectiveRole: AuthorityRole = rev
        ? rev.role
        : isSystemOwner
          ? 'admin'
          : 'pegawai';

      rows.push({
        key: `user_${emp.uid}`,
        source: 'registered',
        uid: emp.uid,
        displayName: emp.displayName,
        username: authEmailToDisplayUsername(emp.email),
        email: emp.email,
        nip: emp.nip || '',
        unit: emp.unit,
        jabatan: emp.jabatan,
        role: effectiveRole,
        isSystemOwner,
        isSelf: emp.uid === user?.uid,
      });
    }

    for (const rev of reviewers) {
      const emailLower = rev.email.toLowerCase();
      if (!registeredEmails.has(emailLower)) {
        registeredEmails.add(emailLower);
        rows.push({
          key: `rev_${rev.uid}`,
          source: 'registered',
          uid: rev.uid,
          displayName: rev.displayName,
          username: authEmailToDisplayUsername(rev.email),
          email: rev.email,
          nip: '',
          unit: roleToUnit(rev.role),
          role: rev.role,
          isSystemOwner:
            emailLower === BOOTSTRAPPED_ADMIN_INTERNAL_EMAIL ||
            emailLower === LEGACY_BOOTSTRAPPED_ADMIN_EMAIL,
          isSelf: rev.uid === user?.uid,
        });
      }
    }

    for (const inv of invites) {
      const emailLower = inv.email.toLowerCase();
      if (!registeredEmails.has(emailLower)) {
        rows.push({
          key: `inv_${inv.id}`,
          source: 'pending',
          inviteId: inv.id,
          displayName: inv.displayName,
          username: authEmailToDisplayUsername(inv.email),
          email: inv.email,
          nip: inv.nip || '',
          unit: inv.unit || 'Bagian Umum',
          jabatan: inv.jabatan,
          role: inv.role,
          isSystemOwner: false,
          isSelf: false,
        });
      }
    }

    return rows.sort((a, b) => a.displayName.localeCompare(b.displayName, 'id'));
  }, [employees, invites, reviewers, user?.uid]);

  const countsByRole = useMemo(() => {
    const counts = { pending: 0 } as Record<AuthorityRole | 'pending', number>;
    for (const role of ALL_AUTHORITY_ROLES) {
      counts[role] = 0;
    }
    for (const row of unifiedRows) {
      counts[row.role] = (counts[row.role] || 0) + 1;
      if (row.source === 'pending') counts.pending += 1;
    }
    return counts;
  }, [unifiedRows]);

  const filteredRows = useMemo(() => {
    const qLower = searchQuery.trim().toLowerCase();
    return unifiedRows.filter((row) => {
      if (filterTab === 'pending') {
        if (row.source !== 'pending') return false;
      } else if (filterTab === 'pimpinan_utama') {
        if (row.role !== 'admin' && row.role !== 'kepala_kanwil') return false;
      } else if (filterTab === 'bidang_bagian') {
        if (!(PARENT_UNIT_REVIEWER_ROLES as readonly string[]).includes(row.role)) return false;
      } else if (filterTab === 'kasubbag_kasi') {
        if (!(SUBUNIT_REVIEWER_ROLES as readonly string[]).includes(row.role)) return false;
      } else if (filterTab !== 'semua' && row.role !== filterTab) {
        return false;
      }
      if (qLower) {
        const hay = `${row.displayName} ${row.username} ${row.email} ${row.nip} ${row.unit} ${row.jabatan || ''} ${AUTHORITY_ROLE_LABELS[row.role]}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });
  }, [filterTab, searchQuery, unifiedRows]);

  const pendingActivationRows = useMemo(() => {
    return unifiedRows
      .map((row) => ({
        row,
        suggestedRole: suggestedRoleForJabatanAndUnit(row.jabatan, row.unit),
      }))
      .filter(
        (entry): entry is { row: UnifiedDirectoryRow; suggestedRole: ReviewerRole } =>
          entry.row.role === 'pegawai' && entry.suggestedRole !== null
      );
  }, [unifiedRows]);

  if (!isAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center max-w-lg mx-auto">
        <p className="text-sm text-slate-600">
          Pengaturan User & Password hanya dapat dibuka oleh Admin atau Kepala Kanwil.
        </p>
      </div>
    );
  }

  const handleAssignOrCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setFormError(null);
    setFormSuccess(null);
    setCreatedCredentials(null);
    setCopiedCreds(false);

    const rawUsername = inviteUsername.trim();
    const cleanAuthEmail = usernameToAuthEmail(rawUsername);
    const cleanName = inviteName.trim();
    const cleanNip = inviteNip.trim();

    if (!isValidUsernameOrEmailInput(rawUsername)) {
      setFormError(`Username wajib diisi (maksimal ${FIELD_LIMITS.usernameMax} karakter).`);
      return;
    }
    if (
      cleanName.length < FIELD_LIMITS.displayNameMin ||
      cleanName.length > FIELD_LIMITS.displayNameMax
    ) {
      setFormError(
        `Nama lengkap harus antara ${FIELD_LIMITS.displayNameMin} hingga ${FIELD_LIMITS.displayNameMax} karakter.`
      );
      return;
    }
    if (cleanNip.length > FIELD_LIMITS.nipMax || !FIELD_LIMITS.nipPattern.test(cleanNip)) {
      setFormError('NIP hanya boleh berisi angka, spasi, atau tanda hubung (maksimal 30 karakter).');
      return;
    }

    const rawUsernameLower = rawUsername.toLowerCase();
    const existingEmp = employees.find(
      (emp) => authEmailToDisplayUsername(emp.email).toLowerCase() === rawUsernameLower
    );
    if (!existingEmp && createLoginAccount && initialPassword.length === 0) {
      setFormError('Kata sandi awal wajib diisi.');
      return;
    }

    setSavingForm(true);
    try {
      if (existingEmp) {
        await updateDoc(doc(db, 'users', existingEmp.uid), {
          displayName: cleanName,
          unit: inviteUnit,
          jabatan: inviteJabatan,
          nip: cleanNip,
          updatedAt: serverTimestamp(),
        });

        const revRef = doc(db, 'authorized_reviewers', existingEmp.uid);
        const alreadyRev = reviewers.find((r) => r.uid === existingEmp.uid);

        if (inviteRole === 'pegawai') {
          if (alreadyRev) {
            await deleteDoc(revRef);
          }
          setFormSuccess(
            `Data dan kewenangan ${cleanName} (@${authEmailToDisplayUsername(existingEmp.email)}) diperbarui sebagai Pegawai (${inviteUnit}).${
              createLoginAccount && initialPassword.trim().length > 0
                ? ' Untuk mengganti sandi user yang sudah terdaftar, gunakan tombol Sandi pada Daftar User.'
                : ''
            }`
          );
        } else {
          const elevatedRole = inviteRole as ReviewerRole;
          if (alreadyRev) {
            await updateDoc(revRef, {
              role: elevatedRole,
              unitLabel: REVIEWER_ROLE_LABELS[elevatedRole],
              displayName: cleanName,
              assignedBy: user.uid,
            });
          } else {
            await setDoc(revRef, {
              uid: existingEmp.uid,
              email: existingEmp.email.toLowerCase(),
              displayName: cleanName,
              role: elevatedRole,
              unitLabel: REVIEWER_ROLE_LABELS[elevatedRole],
              inviteId: '',
              assignedBy: user.uid,
              assignedAt: serverTimestamp(),
            });
          }
          setFormSuccess(
            `Kewenangan ${AUTHORITY_ROLE_LABELS[inviteRole]} untuk ${cleanName} (@${authEmailToDisplayUsername(existingEmp.email)}) berhasil diaktifkan.${
              createLoginAccount && initialPassword.trim().length > 0
                ? ' Untuk mengganti sandi user yang sudah terdaftar, gunakan tombol Sandi pada Daftar User.'
                : ''
            }`
          );
        }

        if (existingEmp.uid === user.uid) {
          await refreshAuthData();
        }
      } else {
        if (createLoginAccount) {
          const authRes = await createEmployeeAuthAccount({
            usernameOrEmail: rawUsername,
            password: initialPassword,
            displayName: cleanName,
          });

          if (authRes.created && authRes.uid) {
            const effectiveEmail = (authRes.authEmail || cleanAuthEmail).toLowerCase();
            const targetUserRef = doc(db, 'users', authRes.uid);
            const targetUserSnap = await getDoc(targetUserRef);
            if (targetUserSnap.exists()) {
              await updateDoc(targetUserRef, {
                displayName: cleanName,
                unit: inviteUnit,
                jabatan: inviteJabatan,
                nip: cleanNip,
                updatedAt: serverTimestamp(),
              });
            } else {
              await setDoc(targetUserRef, {
                uid: authRes.uid,
                displayName: cleanName,
                email: effectiveEmail,
                unit: inviteUnit,
                jabatan: inviteJabatan,
                nip: cleanNip,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }

            const targetRevRef = doc(db, 'authorized_reviewers', authRes.uid);
            const targetRevSnap = await getDoc(targetRevRef);
            if (inviteRole === 'pegawai') {
              if (targetRevSnap.exists()) {
                await deleteDoc(targetRevRef);
              }
            } else {
              const elevatedRole = inviteRole as ReviewerRole;
              if (targetRevSnap.exists()) {
                await updateDoc(targetRevRef, {
                  role: elevatedRole,
                  unitLabel: REVIEWER_ROLE_LABELS[elevatedRole],
                  displayName: cleanName,
                  assignedBy: user.uid,
                });
              } else {
                await setDoc(targetRevRef, {
                  uid: authRes.uid,
                  email: effectiveEmail,
                  displayName: cleanName,
                  role: elevatedRole,
                  unitLabel: REVIEWER_ROLE_LABELS[elevatedRole],
                  inviteId: '',
                  assignedBy: user.uid,
                  assignedAt: serverTimestamp(),
                });
              }
            }

            const dirKey = usernameToDirectoryKey(rawUsername);
            if (dirKey && dirKey.length <= 128) {
              await setDoc(doc(db, 'username_directory', dirKey), {
                authAlias: effectiveEmail,
                status: 'active',
                updatedAt: serverTimestamp(),
              });
            }

            for (const inv of invites) {
              if (authEmailToDisplayUsername(inv.email).toLowerCase() === rawUsernameLower) {
                await deleteDoc(doc(db, 'reviewer_invites', inv.id));
              }
            }

            const displayUser = authEmailToDisplayUsername(effectiveEmail);
            setCreatedCredentials({
              username: displayUser,
              password: initialPassword,
              roleLabel: AUTHORITY_ROLE_LABELS[inviteRole],
            });
            setFormSuccess(
              `Akun login "${displayUser}" dengan kewenangan ${AUTHORITY_ROLE_LABELS[inviteRole]} (${inviteUnit}) berhasil dibuat.`
            );
          } else {
            const existingInv = invites.find(
              (inv) => authEmailToDisplayUsername(inv.email).toLowerCase() === rawUsernameLower
            );
            if (existingInv) {
              await updateDoc(doc(db, 'reviewer_invites', existingInv.id), {
                email: cleanAuthEmail,
                displayName: cleanName,
                role: inviteRole,
                unit: inviteUnit,
                jabatan: inviteJabatan,
                nip: cleanNip,
              });
            } else {
              const inviteId = generateSafeId('inv');
              await setDoc(doc(db, 'reviewer_invites', inviteId), {
                email: cleanAuthEmail,
                displayName: cleanName,
                role: inviteRole,
                unit: inviteUnit,
                jabatan: inviteJabatan,
                nip: cleanNip,
                createdBy: user.uid,
                createdAt: serverTimestamp(),
              });
            }
            setFormSuccess(
              `Pra-otorisasi ${AUTHORITY_ROLE_LABELS[inviteRole]} untuk "${authEmailToDisplayUsername(cleanAuthEmail)}" tersimpan. ${authRes.note || ''}`
            );
          }
        } else {
          const existingInv = invites.find((inv) => inv.email.toLowerCase() === cleanAuthEmail);
          if (existingInv) {
            await updateDoc(doc(db, 'reviewer_invites', existingInv.id), {
              email: cleanAuthEmail,
              displayName: cleanName,
              role: inviteRole,
              unit: inviteUnit,
              jabatan: inviteJabatan,
              nip: cleanNip,
            });
          } else {
            const inviteId = generateSafeId('inv');
            await setDoc(doc(db, 'reviewer_invites', inviteId), {
              email: cleanAuthEmail,
              displayName: cleanName,
              role: inviteRole,
              unit: inviteUnit,
              jabatan: inviteJabatan,
              nip: cleanNip,
              createdBy: user.uid,
              createdAt: serverTimestamp(),
            });
          }
          setFormSuccess(
            `Pra-otorisasi ${AUTHORITY_ROLE_LABELS[inviteRole]} (${inviteUnit}) untuk "${authEmailToDisplayUsername(cleanAuthEmail)}" tersimpan dan aktif otomatis saat login.`
          );
        }
      }

      setInviteUsername('');
      setInviteName('');
      setInviteNip('');
      setInitialPassword('');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'authorized_reviewers');
    } finally {
      setSavingForm(false);
    }
  };

  const handleAdminPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminPassError(null);
    setAdminPassSuccess(null);

    if (newPass.length === 0) {
      setAdminPassError('Kata sandi baru wajib diisi.');
      return;
    }
    if (newPass !== confirmPass) {
      setAdminPassError('Konfirmasi kata sandi baru tidak sesuai.');
      return;
    }

    setSavingAdminPass(true);
    try {
      await changeOwnPassword(currPass, newPass);
      setCurrPass('');
      setNewPass('');
      setConfirmPass('');
      setAdminPassSuccess('Kata sandi akun aktif berhasil diperbarui.');
    } catch (err) {
      setAdminPassError(err instanceof Error ? err.message : 'Gagal mengganti kata sandi.');
    } finally {
      setSavingAdminPass(false);
    }
  };

  const handleCopyCredentials = async () => {
    if (!createdCredentials) return;
    const text = `Akun SIKAP Kanwil DJPb Riau\nUsername: ${createdCredentials.username}\nPassword: ${createdCredentials.password}\nKewenangan: ${createdCredentials.roleLabel}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCreds(true);
      setTimeout(() => setCopiedCreds(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleInlineRoleChange = async (row: UnifiedDirectoryRow, nextRole: AuthorityRole) => {
    if (!user) return;
    setBusyKey(row.key);
    setDirectoryNotice(null);

    const syncedUnit: KanwilUnit =
      nextRole !== 'pegawai' && nextRole !== 'admin' ? roleToUnit(nextRole) : row.unit;
    const syncedJabatan: Jabatan | undefined =
      nextRole === 'pegawai' ? row.jabatan : jabatanForReviewerRole(nextRole, row.jabatan);

    try {
      if (row.source === 'pending' && row.inviteId) {
        await updateDoc(doc(db, 'reviewer_invites', row.inviteId), {
          email: row.email.toLowerCase(),
          displayName: row.displayName,
          role: nextRole,
          unit: syncedUnit,
          ...(syncedJabatan ? { jabatan: syncedJabatan } : {}),
          nip: row.nip,
        });
      } else if (row.uid) {
        const hasEmp = employees.some((emp) => emp.uid === row.uid);
        if (hasEmp) {
          if (nextRole !== 'pegawai' && nextRole !== 'admin') {
            await updateDoc(doc(db, 'users', row.uid), {
              displayName: row.displayName,
              unit: syncedUnit,
              ...(syncedJabatan ? { jabatan: syncedJabatan } : {}),
              nip: row.nip,
              updatedAt: serverTimestamp(),
            });
          } else if (nextRole === 'pegawai' && isUnitLeadershipJabatan(row.jabatan)) {
            await updateDoc(doc(db, 'users', row.uid), {
              jabatan: 'Pelaksana',
              updatedAt: serverTimestamp(),
            });
          }
        }

        const revRef = doc(db, 'authorized_reviewers', row.uid);
        const alreadyRev = reviewers.find((r) => r.uid === row.uid);

        if (nextRole === 'pegawai') {
          if (alreadyRev) {
            await deleteDoc(revRef);
          }
        } else {
          const elevated = nextRole as ReviewerRole;
          if (alreadyRev) {
            await updateDoc(revRef, {
              role: elevated,
              unitLabel: REVIEWER_ROLE_LABELS[elevated],
              displayName: row.displayName,
              assignedBy: user.uid,
            });
          } else {
            await setDoc(revRef, {
              uid: row.uid,
              email: row.email.toLowerCase(),
              displayName: row.displayName,
              role: elevated,
              unitLabel: REVIEWER_ROLE_LABELS[elevated],
              inviteId: '',
              assignedBy: user.uid,
              assignedAt: serverTimestamp(),
            });
          }
        }

        if (row.uid === user.uid) {
          await refreshAuthData();
        }
      }
      setDirectoryNotice(
        `Kewenangan ${row.displayName} diperbarui menjadi ${AUTHORITY_ROLE_LABELS[nextRole]}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'authorized_reviewers');
    } finally {
      setBusyKey(null);
    }
  };

  const handleInlineUnitChange = async (row: UnifiedDirectoryRow, nextUnit: KanwilUnit) => {
    if (!user) return;
    setBusyKey(row.key);
    setDirectoryNotice(null);

    const effectiveJabatan: Jabatan | undefined =
      row.jabatan || jabatanForReviewerRole(row.role);
    const shouldSyncReviewer =
      !row.isSystemOwner &&
      row.role !== 'admin' &&
      row.role !== 'pegawai' &&
      (UNIT_REVIEWER_ROLES.includes(row.role as ReviewerRole) || row.role === 'kepala_kanwil') &&
      roleToUnit(row.role) !== nextUnit;
    const syncedRole = shouldSyncReviewer
      ? suggestedRoleForJabatanAndUnit(
          nextUnit === 'Kepala Kanwil'
            ? 'Kepala Kanwil'
            : nextUnit === 'Bagian Umum'
              ? 'Kepala Bagian'
              : 'Kepala Bidang',
          nextUnit
        ) || null
      : null;

    try {
      if (row.source === 'pending' && row.inviteId) {
        await updateDoc(doc(db, 'reviewer_invites', row.inviteId), {
          email: row.email.toLowerCase(),
          displayName: row.displayName,
          role: syncedRole || row.role,
          unit: nextUnit,
          ...(effectiveJabatan ? { jabatan: effectiveJabatan } : {}),
          nip: row.nip,
        });
      } else if (row.uid) {
        await updateDoc(doc(db, 'users', row.uid), {
          displayName: row.displayName,
          unit: nextUnit,
          nip: row.nip,
          updatedAt: serverTimestamp(),
        });

        if (syncedRole) {
          const revRef = doc(db, 'authorized_reviewers', row.uid);
          const alreadyRev = reviewers.find((r) => r.uid === row.uid);
          if (alreadyRev) {
            await updateDoc(revRef, {
              role: syncedRole,
              unitLabel: REVIEWER_ROLE_LABELS[syncedRole],
              displayName: row.displayName,
              assignedBy: user.uid,
            });
          } else {
            await setDoc(revRef, {
              uid: row.uid,
              email: row.email.toLowerCase(),
              displayName: row.displayName,
              role: syncedRole,
              unitLabel: REVIEWER_ROLE_LABELS[syncedRole],
              inviteId: '',
              assignedBy: user.uid,
              assignedAt: serverTimestamp(),
            });
          }
        }

        if (row.uid === user.uid) {
          await refreshAuthData();
        }
      }
      setDirectoryNotice(
        syncedRole
          ? `Unit kerja & kewenangan ${row.displayName} diperbarui ke ${AUTHORITY_ROLE_LABELS[syncedRole]} (${nextUnit}).`
          : `Unit kerja ${row.displayName} diperbarui menjadi ${nextUnit}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${row.uid || row.inviteId}`);
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteUserOrInvite = async (row: UnifiedDirectoryRow) => {
    if (!user || row.isSystemOwner || row.isSelf) return;
    setBusyKey(row.key);
    setDirectoryNotice(null);
    setDirectoryError(null);
    try {
      const targetUsernameLower = row.username.trim().toLowerCase();

      if (row.source === 'pending' && row.inviteId) {
        await deleteDoc(doc(db, 'reviewer_invites', row.inviteId));
      } else if (row.uid) {
        const hasRev = reviewers.some((r) => r.uid === row.uid);
        if (hasRev) {
          await deleteDoc(doc(db, 'authorized_reviewers', row.uid));
        }
        const hasEmp = employees.some((e) => e.uid === row.uid);
        if (hasEmp) {
          await deleteDoc(doc(db, 'users', row.uid));
        }
        await setDoc(doc(db, 'revoked_uids', row.uid), {
          uid: row.uid,
          revokedBy: user.uid,
          revokedAt: serverTimestamp(),
        });
      }

      for (const inv of invites) {
        if (
          inv.id !== row.inviteId &&
          authEmailToDisplayUsername(inv.email).toLowerCase() === targetUsernameLower
        ) {
          await deleteDoc(doc(db, 'reviewer_invites', inv.id));
        }
      }

      const dirKey = usernameToDirectoryKey(row.username);
      if (dirKey && dirKey.length <= 128) {
        await setDoc(doc(db, 'username_directory', dirKey), {
          authAlias: '',
          status: 'deleted',
          updatedAt: serverTimestamp(),
        });
      }

      setConfirmDeleteKey(null);
      setDirectoryNotice(
        `Username "${row.username}" (${row.displayName}) dan kata sandinya telah dihapus. Username tersebut kini bebas untuk didaftarkan ulang.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${row.uid || row.inviteId}`);
    } finally {
      setBusyKey(null);
    }
  };

  const handleFreeOrDeleteUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setDirectoryNotice(null);
    setDirectoryError(null);

    const cleanTarget = orphanUsernameInput.trim();
    const targetLower = cleanTarget.toLowerCase();

    if (!isValidUsernameOrEmailInput(cleanTarget)) {
      setDirectoryError(`Masukkan username yang ingin dihapus (maksimal ${FIELD_LIMITS.usernameMax} karakter).`);
      return;
    }
    if (
      targetLower === BOOTSTRAPPED_ADMIN_USERNAME ||
      cleanTarget.toLowerCase() === LEGACY_BOOTSTRAPPED_ADMIN_EMAIL
    ) {
      setDirectoryError('Akun Admin utama sistem tidak dapat dihapus.');
      return;
    }
    if (targetLower === username.trim().toLowerCase()) {
      setDirectoryError('Tidak dapat menghapus username akun yang sedang Anda gunakan.');
      return;
    }

    setFreeingUsername(true);
    try {
      const uidsToRevoke = new Set<string>();
      const dirKey = usernameToDirectoryKey(cleanTarget);
      let aliasFromDir = '';

      if (dirKey && dirKey.length <= 128) {
        const dirSnap = await getDoc(doc(db, 'username_directory', dirKey));
        if (dirSnap.exists()) {
          const d = dirSnap.data() as { authAlias?: string };
          aliasFromDir = (d.authAlias || '').trim().toLowerCase();
        }
      }

      for (const emp of employees) {
        if (
          authEmailToDisplayUsername(emp.email).toLowerCase() === targetLower ||
          (aliasFromDir && emp.email.toLowerCase() === aliasFromDir)
        ) {
          uidsToRevoke.add(emp.uid);
          await deleteDoc(doc(db, 'users', emp.uid));
        }
      }

      for (const rev of reviewers) {
        if (
          authEmailToDisplayUsername(rev.email).toLowerCase() === targetLower ||
          (aliasFromDir && rev.email.toLowerCase() === aliasFromDir)
        ) {
          uidsToRevoke.add(rev.uid);
          await deleteDoc(doc(db, 'authorized_reviewers', rev.uid));
        }
      }

      if (aliasFromDir) {
        const extraUsers = await getDocs(
          query(collection(db, 'users'), where('email', '==', aliasFromDir))
        );
        for (const d of extraUsers.docs) {
          uidsToRevoke.add(d.id);
          await deleteDoc(d.ref);
        }
        const extraRevs = await getDocs(
          query(collection(db, 'authorized_reviewers'), where('email', '==', aliasFromDir))
        );
        for (const d of extraRevs.docs) {
          uidsToRevoke.add(d.id);
          await deleteDoc(d.ref);
        }
      }

      for (const inv of invites) {
        if (
          authEmailToDisplayUsername(inv.email).toLowerCase() === targetLower ||
          (aliasFromDir && inv.email.toLowerCase() === aliasFromDir)
        ) {
          await deleteDoc(doc(db, 'reviewer_invites', inv.id));
        }
      }

      for (const targetUid of uidsToRevoke) {
        if (targetUid !== user.uid) {
          await setDoc(doc(db, 'revoked_uids', targetUid), {
            uid: targetUid,
            revokedBy: user.uid,
            revokedAt: serverTimestamp(),
          });
        }
      }

      if (dirKey && dirKey.length <= 128) {
        await setDoc(doc(db, 'username_directory', dirKey), {
          authAlias: '',
          status: 'deleted',
          updatedAt: serverTimestamp(),
        });
      }

      setOrphanUsernameInput('');
      setDirectoryNotice(
        `Username "${cleanTarget}" beserta kata sandi lamanya telah dihapus. Username tersebut kini dapat didaftarkan ulang atau dibuatkan akun baru.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `username_directory/${cleanTarget}`);
    } finally {
      setFreeingUsername(false);
    }
  };

  const openPasswordModal = (row: UnifiedDirectoryRow) => {
    setPasswordModalRow(row);
    setReissueUsername(row.username);
    setReissuePassword(generateStrongPassword());
    setShowReissuePassword(true);
    setRemoveOldOnReissue(!row.isSystemOwner && !row.isSelf);
    setPasswordModalError(null);
    setPasswordModalSuccess(null);
    setReissuedCreds(null);
    setCopiedReissue(false);
  };

  const handleSendResetInModal = async () => {
    if (!passwordModalRow) return;
    setSavingPasswordModal(true);
    setPasswordModalError(null);
    setPasswordModalSuccess(null);
    try {
      await sendPasswordReset(passwordModalRow.email);
      setPasswordModalSuccess(
        `Tautan reset password telah dikirim ke email ${passwordModalRow.email}.`
      );
    } catch (err) {
      setPasswordModalError(
        err instanceof Error ? err.message : 'Gagal mengirim tautan reset password.'
      );
    } finally {
      setSavingPasswordModal(false);
    }
  };

  const handleReissueCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !passwordModalRow) return;
    setPasswordModalError(null);
    setPasswordModalSuccess(null);

    const cleanNewUsername = reissueUsername.trim();
    const cleanNewAuthEmail = usernameToAuthEmail(cleanNewUsername);

    if (!isValidUsernameOrEmailInput(cleanNewUsername)) {
      setPasswordModalError(
        `Username baru wajib diisi (maksimal ${FIELD_LIMITS.usernameMax} karakter).`
      );
      return;
    }
    if (
      cleanNewUsername.toLowerCase() === BOOTSTRAPPED_ADMIN_USERNAME &&
      !passwordModalRow.isSystemOwner
    ) {
      setPasswordModalError('Username "admin" hanya diperuntukkan bagi Admin utama sistem.');
      return;
    }
    if (reissuePassword.length === 0) {
      setPasswordModalError('Kata sandi baru wajib diisi.');
      return;
    }

    setSavingPasswordModal(true);
    try {
      const authRes = await createEmployeeAuthAccount({
        usernameOrEmail: cleanNewUsername,
        password: reissuePassword,
        displayName: passwordModalRow.displayName,
        forceFreshAlias: isInternalAuthEmail(cleanNewAuthEmail),
      });

      if (!authRes.created || !authRes.uid) {
        setPasswordModalError(
          authRes.note || 'Gagal membuat kredensial baru. Coba gunakan username atau sandi lain.'
        );
        return;
      }

      const effectiveAuthEmail = (authRes.authEmail || cleanNewAuthEmail).toLowerCase();

      await setDoc(doc(db, 'users', authRes.uid), {
        uid: authRes.uid,
        displayName: passwordModalRow.displayName,
        email: effectiveAuthEmail,
        unit: passwordModalRow.unit,
        ...(passwordModalRow.jabatan ? { jabatan: passwordModalRow.jabatan } : {}),
        nip: passwordModalRow.nip,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (passwordModalRow.role !== 'pegawai') {
        const elevated = passwordModalRow.role as ReviewerRole;
        await setDoc(doc(db, 'authorized_reviewers', authRes.uid), {
          uid: authRes.uid,
          email: effectiveAuthEmail,
          displayName: passwordModalRow.displayName,
          role: elevated,
          unitLabel: REVIEWER_ROLE_LABELS[elevated],
          inviteId: '',
          assignedBy: user.uid,
          assignedAt: serverTimestamp(),
        });
      }

      const newDirKey = usernameToDirectoryKey(cleanNewUsername);
      if (newDirKey && newDirKey.length <= 128) {
        await setDoc(doc(db, 'username_directory', newDirKey), {
          authAlias: effectiveAuthEmail,
          status: 'active',
          updatedAt: serverTimestamp(),
        });
      }

      if (removeOldOnReissue && !passwordModalRow.isSystemOwner && !passwordModalRow.isSelf) {
        if (passwordModalRow.uid && passwordModalRow.uid !== authRes.uid) {
          if (reviewers.some((r) => r.uid === passwordModalRow.uid)) {
            await deleteDoc(doc(db, 'authorized_reviewers', passwordModalRow.uid));
          }
          if (employees.some((emp) => emp.uid === passwordModalRow.uid)) {
            await deleteDoc(doc(db, 'users', passwordModalRow.uid));
          }
          await setDoc(doc(db, 'revoked_uids', passwordModalRow.uid), {
            uid: passwordModalRow.uid,
            revokedBy: user.uid,
            revokedAt: serverTimestamp(),
          });
        } else if (passwordModalRow.inviteId) {
          await deleteDoc(doc(db, 'reviewer_invites', passwordModalRow.inviteId));
        }

        if (cleanNewUsername.toLowerCase() !== passwordModalRow.username.toLowerCase()) {
          const oldDirKey = usernameToDirectoryKey(passwordModalRow.username);
          if (oldDirKey && oldDirKey.length <= 128) {
            await setDoc(doc(db, 'username_directory', oldDirKey), {
              authAlias: '',
              status: 'deleted',
              updatedAt: serverTimestamp(),
            });
          }
        }
      }

      const displayNewUsername = authEmailToDisplayUsername(effectiveAuthEmail);
      setReissuedCreds({ username: displayNewUsername, password: reissuePassword });
      setPasswordModalSuccess(
        `Password & akses baru siap digunakan! Username: ${displayNewUsername} · Password: ${reissuePassword}`
      );
      setDirectoryNotice(
        `Password untuk ${passwordModalRow.displayName} (${displayNewUsername}) telah diperbarui dan akses lama dicabut.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'users');
    } finally {
      setSavingPasswordModal(false);
    }
  };

  const openEditModal = (row: UnifiedDirectoryRow) => {
    setEditingRow(row);
    setEditName(row.displayName);
    setEditNip(row.nip);
    setEditUnit(row.unit);
    setEditJabatan(row.jabatan || 'Pelaksana');
    setEditRole(row.role);
    setEditError(null);
  };

  const handleSaveEditModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !editingRow) return;
    setEditError(null);

    const cleanName = editName.trim();
    const cleanNip = editNip.trim();
    if (
      cleanName.length < FIELD_LIMITS.displayNameMin ||
      cleanName.length > FIELD_LIMITS.displayNameMax
    ) {
      setEditError(
        `Nama lengkap harus antara ${FIELD_LIMITS.displayNameMin} hingga ${FIELD_LIMITS.displayNameMax} karakter.`
      );
      return;
    }
    if (cleanNip.length > FIELD_LIMITS.nipMax || !FIELD_LIMITS.nipPattern.test(cleanNip)) {
      setEditError('NIP hanya boleh berisi angka, spasi, atau tanda hubung (maksimal 30 karakter).');
      return;
    }

    setSavingEdit(true);
    try {
      if (editingRow.source === 'pending' && editingRow.inviteId) {
        await updateDoc(doc(db, 'reviewer_invites', editingRow.inviteId), {
          email: editingRow.email.toLowerCase(),
          displayName: cleanName,
          role: editRole,
          unit: editUnit,
          jabatan: editJabatan,
          nip: cleanNip,
        });
      } else if (editingRow.uid) {
        const hasEmp = employees.some((emp) => emp.uid === editingRow.uid);
        if (hasEmp) {
          await updateDoc(doc(db, 'users', editingRow.uid), {
            displayName: cleanName,
            unit: editUnit,
            jabatan: editJabatan,
            nip: cleanNip,
            updatedAt: serverTimestamp(),
          });
        }

        if (!editingRow.isSystemOwner) {
          const revRef = doc(db, 'authorized_reviewers', editingRow.uid);
          const alreadyRev = reviewers.find((r) => r.uid === editingRow.uid);
          if (editRole === 'pegawai') {
            if (alreadyRev) {
              await deleteDoc(revRef);
            }
          } else {
            const elevated = editRole as ReviewerRole;
            if (alreadyRev) {
              await updateDoc(revRef, {
                role: elevated,
                unitLabel: REVIEWER_ROLE_LABELS[elevated],
                displayName: cleanName,
                assignedBy: user.uid,
              });
            } else {
              await setDoc(revRef, {
                uid: editingRow.uid,
                email: editingRow.email.toLowerCase(),
                displayName: cleanName,
                role: elevated,
                unitLabel: REVIEWER_ROLE_LABELS[elevated],
                inviteId: '',
                assignedBy: user.uid,
                assignedAt: serverTimestamp(),
              });
            }
          }
        }

        if (editingRow.uid === user.uid) {
          await refreshAuthData();
        }
      }

      setDirectoryNotice(`Profil dan kewenangan ${cleanName} berhasil diperbarui.`);
      setEditingRow(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${editingRow.uid || editingRow.inviteId}`);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRoleShortcut = (role: AuthorityRole) => {
    setInviteRole(role);
    if (role !== 'pegawai' && role !== 'admin') {
      setInviteUnit(roleToUnit(role));
    }
    const nextJabatan = jabatanForReviewerRole(
      role,
      role === 'admin' ? inviteJabatan : 'Pelaksana'
    );
    if (nextJabatan) {
      setInviteJabatan(nextJabatan);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-medium text-[#0B2B5C] flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5" />
            <span>Menu Admin · Pengaturan User & Password</span>
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
            Pengaturan User, Kewenangan & Password
          </h1>
          <p className="text-sm text-slate-600 max-w-3xl">
            Kelola akun pengguna aplikasi, tambah user beserta password awal, ubah kewenangan peran,
            dan atur kata sandi akun.
          </p>
        </div>
      </div>

      {/* Sub-navigation Tabs inside Admin Menu */}
      <div className="flex flex-wrap w-full sm:w-fit gap-1 p-1 bg-slate-200/70 rounded-lg">
        <button
          type="button"
          onClick={() => setSectionTab('directory')}
          className={`inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 min-h-[40px] text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            sectionTab === 'directory'
              ? 'bg-white text-[#0B2B5C] shadow-sm font-semibold'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Daftar User & Hak Akses ({unifiedRows.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSectionTab('create')}
          className={`inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 min-h-[40px] text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            sectionTab === 'create'
              ? 'bg-white text-[#0B2B5C] shadow-sm font-semibold'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span>Tambah User & Password Baru</span>
        </button>
        <button
          type="button"
          onClick={() => setSectionTab('my_password')}
          className={`inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 min-h-[40px] text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            sectionTab === 'my_password'
              ? 'bg-white text-[#0B2B5C] shadow-sm font-semibold'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <KeyRound className="w-3.5 h-3.5" />
          <span>Ubah Password Akun Saya</span>
        </button>
      </div>

      {/* Role Authority Matrix Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {(
          [
            { roleKey: 'admin', subRoles: [] as AuthorityRole[], subLabel: '' },
            { roleKey: 'kepala_kanwil', subRoles: [] as AuthorityRole[], subLabel: '' },
            {
              roleKey: 'bagian_umum',
              subRoles: [
                'kasubbag_kepegawaian',
                'kasubbag_turt',
                'kasubbag_keuangan',
                'kasubbag_penilaian_kinerja',
              ] as AuthorityRole[],
              subLabel: 'Kasubbag',
            },
            {
              roleKey: 'bidang_ppa_1',
              subRoles: ['kasi_ppa_1a', 'kasi_ppa_1b', 'kasi_ppa_1c'] as AuthorityRole[],
              subLabel: 'Kasi',
            },
            {
              roleKey: 'bidang_ppa_2',
              subRoles: ['kasi_ppa_2a', 'kasi_ppa_2b', 'kasi_ppa_2c'] as AuthorityRole[],
              subLabel: 'Kasi',
            },
            {
              roleKey: 'bidang_papk',
              subRoles: ['kasi_asplk', 'kasi_psap', 'kasi_psapd'] as AuthorityRole[],
              subLabel: 'Kasi',
            },
            {
              roleKey: 'bidang_skki',
              subRoles: [
                'kasi_kepatuhan_internal',
                'kasi_spb',
                'kasi_sta',
              ] as AuthorityRole[],
              subLabel: 'Kasi',
            },
            { roleKey: 'pegawai', subRoles: [] as AuthorityRole[], subLabel: '' },
          ] as const
        ).map(({ roleKey, subRoles, subLabel }) => {
          const parentCount = countsByRole[roleKey];
          const subCount = subRoles.reduce((acc, sr) => acc + (countsByRole[sr] || 0), 0);
          const totalCount = parentCount + subCount;

          return (
            <div
              key={roleKey}
              className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 flex flex-col justify-between space-y-1.5"
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-display text-sm font-semibold text-slate-900">
                  {AUTHORITY_ROLE_LABELS[roleKey]}
                </span>
                <span className="font-mono text-lg font-semibold text-[#0B2B5C] tabular-nums">
                  {totalCount}
                </span>
              </div>
              {subRoles.length > 0 && subCount > 0 && (
                <div className="text-[11px] font-medium text-[#0B2B5C]">
                  Unit: {parentCount} · {subLabel}: {subCount}
                </div>
              )}
              <p className="text-[11px] text-slate-500 leading-relaxed">
                {AUTHORITY_ROLE_DESCRIPTIONS[roleKey]}
              </p>
            </div>
          );
        })}
      </div>

      {/* Section: Create User & Initial Password */}
      {sectionTab === 'create' && (
        <form
          onSubmit={handleAssignOrCreateUser}
          className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5 max-w-4xl"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-4">
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#0B2B5C]" />
              Tambah User Baru & Atur Password
            </h2>
            <span className="text-xs text-slate-500">Username & Kata Sandi</span>
          </div>

          <div className="space-y-2.5">
            <span className="block text-xs font-medium text-slate-700">
              Pilih Tingkat Kewenangan
            </span>
            <div className="flex flex-wrap gap-1.5 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  'pegawai',
                  'kepala_kanwil',
                  'admin',
                  ...PARENT_UNIT_REVIEWER_ROLES,
                ] as readonly AuthorityRole[]
              ).map((roleKey) => {
                const active = inviteRole === roleKey;
                return (
                  <button
                    key={roleKey}
                    type="button"
                    onClick={() => handleRoleShortcut(roleKey)}
                    className={`px-3 py-1.5 min-h-[38px] text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-white text-[#0B2B5C] shadow-sm font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {AUTHORITY_ROLE_LABELS[roleKey]}
                  </button>
                );
              })}
            </div>
            <div>
              <label htmlFor="gov-role-select" className="block text-[11px] font-medium text-slate-600 mb-1">
                Atau pilih kewenangan spesifik (termasuk Kasubbag &amp; Kasi)
              </label>
              <select
                id="gov-role-select"
                value={inviteRole}
                onChange={(e) => handleRoleShortcut(e.target.value as AuthorityRole)}
                className="w-full sm:max-w-md px-3 py-2 min-h-[42px] text-base sm:text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800 focus:border-[#0B2B5C] focus:outline-none"
              >
                {AUTHORITY_ROLE_GROUPS.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.roles.map((r) => (
                      <option key={r} value={r}>
                        {AUTHORITY_ROLE_LABELS[r]}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
            <p className="text-xs text-slate-500">{AUTHORITY_ROLE_DESCRIPTIONS[inviteRole]}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="gov-username" className="block text-xs font-medium text-slate-700 mb-1">
                Username Login
              </label>
              <input
                id="gov-username"
                type="text"
                required
                autoCapitalize="none"
                autoCorrect="off"
                maxLength={FIELD_LIMITS.emailMax}
                value={inviteUsername}
                onChange={(e) => setInviteUsername(e.target.value)}
                placeholder="Contoh: budi.santoso"
                className="w-full px-3 py-2 min-h-[44px] text-base sm:text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="gov-name" className="block text-xs font-medium text-slate-700 mb-1">
                Nama Lengkap
              </label>
              <input
                id="gov-name"
                type="text"
                required
                maxLength={FIELD_LIMITS.displayNameMax}
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                placeholder="Nama Pegawai / Pejabat"
                className="w-full px-3 py-2 min-h-[44px] text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="gov-unit" className="block text-xs font-medium text-slate-700 mb-1">
                Unit Kerja
              </label>
              <select
                id="gov-unit"
                value={inviteUnit}
                onChange={(e) => {
                  const nextUnit = e.target.value as KanwilUnit;
                  setInviteUnit(nextUnit);
                  if (inviteRole !== 'admin') {
                    const suggested = suggestedRoleForJabatanAndUnit(inviteJabatan, nextUnit);
                    if (suggested) setInviteRole(suggested);
                  }
                }}
                className="w-full px-3 py-2 min-h-[44px] text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
              >
                {KANWIL_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="gov-jabatan" className="block text-xs font-medium text-slate-700 mb-1">
                Jabatan
              </label>
              <select
                id="gov-jabatan"
                value={inviteJabatan}
                onChange={(e) => {
                  const nextJabatan = e.target.value as Jabatan;
                  setInviteJabatan(nextJabatan);
                  const matchedUnit = suggestedUnitForJabatan(nextJabatan);
                  const effectiveUnit = matchedUnit || inviteUnit;
                  if (matchedUnit) {
                    setInviteUnit(matchedUnit);
                  }
                  if (inviteRole !== 'admin') {
                    const suggested = suggestedRoleForJabatanAndUnit(nextJabatan, effectiveUnit);
                    setInviteRole(suggested || 'pegawai');
                  }
                }}
                className="w-full px-3 py-2 min-h-[44px] text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
              >
                {JABATAN_GROUPS.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.options.map((j) => (
                      <option key={j} value={j}>
                        {j}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="gov-nip" className="block text-xs font-medium text-slate-700 mb-1">
                NIP (Opsional)
              </label>
              <input
                id="gov-nip"
                type="text"
                inputMode="numeric"
                maxLength={FIELD_LIMITS.nipMax}
                value={inviteNip}
                onChange={(e) => setInviteNip(e.target.value)}
                placeholder="199001012015021001"
                className="w-full px-3 py-2 min-h-[44px] text-base sm:text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
              />
            </div>
          </div>

          {(() => {
            const cleanInput = inviteUsername.trim().toLowerCase();
            const existingMatch = cleanInput
              ? employees.find(
                  (emp) => authEmailToDisplayUsername(emp.email).toLowerCase() === cleanInput
                )
              : undefined;

            if (existingMatch) {
              return (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 leading-relaxed">
                  Username <strong>@{authEmailToDisplayUsername(existingMatch.email)}</strong> sudah
                  terdaftar atas nama <strong>{existingMatch.displayName}</strong>. Menyimpan form
                  ini akan memperbarui data & kewenangannya. Untuk mengganti sandi akun ini,
                  gunakan tombol <strong>Sandi</strong> pada tabel Daftar User.
                </div>
              );
            }

            return (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createLoginAccount}
                    onChange={(e) => setCreateLoginAccount(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0B2B5C] focus:ring-[#0B2B5C]"
                  />
                  <span className="space-y-0.5">
                    <span className="block font-medium text-slate-900 text-xs">
                      Buatkan langsung akun login aplikasi dengan kata sandi awal
                    </span>
                    <span className="block text-xs text-slate-500">
                      User langsung dapat login menggunakan username dan kata sandi ini.
                    </span>
                  </span>
                </label>

                {createLoginAccount && (
                  <div className="sm:pl-6 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 max-w-md">
                      <label
                        htmlFor="gov-init-pass"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Kata Sandi Awal User
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setInitialPassword(generateStrongPassword());
                          setShowInitialPassword(true);
                        }}
                        className="inline-flex items-center gap-1 py-1 text-xs font-medium text-[#0B2B5C] hover:underline cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Buat Sandi Acak
                      </button>
                    </div>

                    <div className="relative max-w-md">
                      <input
                        id="gov-init-pass"
                        type={showInitialPassword ? 'text' : 'password'}
                        value={initialPassword}
                        onChange={(e) => setInitialPassword(e.target.value)}
                        placeholder="Masukkan kata sandi bebas"
                        className="w-full pr-11 pl-3 py-2 min-h-[44px] text-base sm:text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowInitialPassword((v) => !v)}
                        aria-label={showInitialPassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showInitialPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {formError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {formError}
            </div>
          )}

          {formSuccess && (
            <div className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg space-y-2">
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0" />
                <span>{formSuccess}</span>
              </div>
              {createdCredentials && (
                <div className="p-2.5 bg-white border border-emerald-200 rounded-md flex flex-wrap items-center justify-between gap-3">
                  <div className="font-mono text-xs text-slate-800 break-all">
                    Username: <strong>{createdCredentials.username}</strong> · Password:{' '}
                    <strong>{createdCredentials.password}</strong>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyCredentials}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] text-xs font-medium text-[#0B2B5C] bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    {copiedCreds ? 'Tersalin' : 'Salin Akun'}
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingForm}
              className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-[#0B2B5C] rounded-lg hover:bg-[#092249] disabled:opacity-60 transition-colors sm:whitespace-nowrap shrink-0 cursor-pointer"
            >
              {savingForm
                ? 'Menyimpan...'
                : `Simpan User & Kewenangan ${AUTHORITY_ROLE_LABELS[inviteRole]}`}
            </button>
          </div>
        </form>
      )}

      {/* Section: Change Active Admin Password */}
      {sectionTab === 'my_password' && (
        <form
          onSubmit={handleAdminPasswordSubmit}
          className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4 max-w-lg"
        >
          <div className="space-y-1 border-b border-slate-200 pb-4">
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#0B2B5C]" />
              Ubah Password Akun Saya
            </h2>
            <p className="text-xs text-slate-500">
              Akun aktif: <span className="font-mono text-slate-800">@{username}</span>
            </p>
          </div>

          <div>
            <label htmlFor="adm-curr-pass" className="block text-xs font-medium text-slate-700 mb-1">
              Password Saat Ini
            </label>
            <input
              id="adm-curr-pass"
              type="password"
              required
              value={currPass}
              onChange={(e) => setCurrPass(e.target.value)}
              className="w-full px-3 py-2 min-h-[44px] text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="adm-new-pass" className="block text-xs font-medium text-slate-700 mb-1">
              Password Baru
            </label>
            <input
              id="adm-new-pass"
              type="password"
              required
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
              placeholder="Masukkan kata sandi baru (bebas)"
              className="w-full px-3 py-2 min-h-[44px] text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="adm-confirm-pass"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Ulangi Password Baru
            </label>
            <input
              id="adm-confirm-pass"
              type="password"
              required
              value={confirmPass}
              onChange={(e) => setConfirmPass(e.target.value)}
              placeholder="Ketik ulang password baru"
              className="w-full px-3 py-2 min-h-[44px] text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
            />
          </div>

          {adminPassError && (
            <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {adminPassError}
            </div>
          )}

          {adminPassSuccess && (
            <div className="p-2.5 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{adminPassSuccess}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={savingAdminPass}
            className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-[#0B2B5C] rounded-lg hover:bg-[#092249] disabled:opacity-60 transition-colors cursor-pointer"
          >
            {savingAdminPass ? 'Memperbarui...' : 'Perbarui Password Saya'}
          </button>
        </form>
      )}

      {/* Section: Directory & User Access + Password Actions */}
      {sectionTab === 'directory' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 sm:px-6 border-b border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Daftar User, Hak Akses & Pengaturan Password ({unifiedRows.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Ubah kewenangan peran, unit kerja, edit profil, atur ulang password, atau cabut
                  akses user.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama, username, NIP..."
                    className="w-full pl-9 pr-3.5 py-2 min-h-[44px] text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setSectionTab('create')}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[44px] text-xs font-semibold text-white bg-[#0B2B5C] rounded-lg hover:bg-[#092249] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Tambah User
                </button>
              </div>
            </div>

            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-full lg:w-fit max-w-full">
                {(
                  [
                    { id: 'semua', label: 'Semua User' },
                    { id: 'pimpinan_utama', label: 'Kakanwil & Admin' },
                    { id: 'bidang_bagian', label: 'Kabid & Kabag' },
                    { id: 'kasubbag_kasi', label: 'Kasubbag & Kasi' },
                    { id: 'pegawai', label: 'Pegawai' },
                    { id: 'pending', label: 'Menunggu Daftar' },
                  ] as const
                ).map((tab) => {
                  const active = filterTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFilterTab(tab.id)}
                      className={`px-3 py-1.5 min-h-[38px] text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-white text-[#0B2B5C] shadow-sm font-semibold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <select
                aria-label="Filter berdasarkan peran spesifik"
                value={
                  (ALL_AUTHORITY_ROLES as readonly string[]).includes(filterTab)
                    ? filterTab
                    : 'semua'
                }
                onChange={(e) => setFilterTab(e.target.value as FilterTab)}
                className="w-full lg:w-64 px-3 py-2 min-h-[40px] text-base sm:text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800 focus:border-[#0B2B5C] focus:outline-none"
              >
                <option value="semua">Filter Peran Spesifik (Semua)</option>
                {AUTHORITY_ROLE_GROUPS.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.roles.map((r) => (
                      <option key={r} value={r}>
                        {AUTHORITY_ROLE_LABELS[r]} ({countsByRole[r]})
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            {/* Orphan / Free-form Username & Password Deletion Bar */}
            <form
              onSubmit={handleFreeOrDeleteUsername}
              className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center gap-2.5"
            >
              <div className="flex-1 min-w-0">
                <label
                  htmlFor="orphan-delete-username"
                  className="block text-xs font-semibold text-slate-800 mb-0.5"
                >
                  Hapus / Bebaskan Username & Password
                </label>
                <p className="text-[11px] text-slate-500">
                  Ketik username apa pun (termasuk username lama seperti{' '}
                  <span className="font-mono text-slate-700">Purwadhi Adhiputranto</span> yang belum
                  tampil di daftar) untuk menghapus akses & membebaskan username agar bisa didaftarkan ulang.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0 w-full sm:w-auto">
                <input
                  id="orphan-delete-username"
                  type="text"
                  maxLength={FIELD_LIMITS.usernameMax}
                  value={orphanUsernameInput}
                  onChange={(e) => setOrphanUsernameInput(e.target.value)}
                  placeholder="Contoh: Purwadhi Adhiputranto"
                  className="w-full sm:w-56 px-3 py-2 min-h-[44px] text-base sm:text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={freeingUsername}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[44px] text-xs font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {freeingUsername ? 'Menghapus...' : 'Hapus Username'}
                </button>
              </div>
            </form>

            {pendingActivationRows.length > 0 && (
              <div className="p-3.5 bg-amber-50/80 border border-amber-200 rounded-lg space-y-2.5">
                <div className="text-xs font-semibold text-amber-950">
                  Pimpinan Unit / Bidang Menunggu Aktivasi Kewenangan ({pendingActivationRows.length})
                </div>
                <p className="text-[11px] text-amber-900 leading-relaxed">
                  Akun berikut terdaftar dengan jabatan pimpinan, namun kewenangan pembacaan aspirasi
                  unitnya masih berstatus Pegawai. Klik tombol aktivasi agar aspirasi yang ditujukan
                  kepada unit terkait langsung masuk ke Dashboard Aspirasi mereka.
                </p>
                <div className="flex flex-wrap gap-2">
                  {pendingActivationRows.map(({ row, suggestedRole }) => (
                    <button
                      key={row.key}
                      type="button"
                      disabled={busyKey === row.key}
                      onClick={() => handleInlineRoleChange(row, suggestedRole)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold text-white bg-[#0B2B5C] hover:bg-[#092249] disabled:opacity-60 rounded-lg cursor-pointer text-left"
                    >
                      <span>
                        Aktifkan {row.displayName} → {AUTHORITY_ROLE_LABELS[suggestedRole]}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {directoryError && (
              <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between gap-4">
                <span>{directoryError}</span>
                <button
                  type="button"
                  onClick={() => setDirectoryError(null)}
                  className="p-1 text-red-700 hover:text-red-900 cursor-pointer"
                  aria-label="Tutup pesan kesalahan"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {directoryNotice && (
              <div className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between gap-4">
                <span>{directoryNotice}</span>
                <button
                  type="button"
                  onClick={() => setDirectoryNotice(null)}
                  className="p-1 text-emerald-700 hover:text-emerald-900 cursor-pointer"
                  aria-label="Tutup pemberitahuan"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {loading ? (
            <div className="p-6 text-sm text-slate-500">Memuat daftar user dan kewenangan...</div>
          ) : filteredRows.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Tidak ada user pegawai atau pejabat yang sesuai dengan filter saat ini.
            </div>
          ) : (
            <>
              {/* Mobile Cards (< lg) */}
              <div className="lg:hidden divide-y divide-slate-200">
                {filteredRows.map((row) => {
                  const isBusy = busyKey === row.key;
                  const isConfirmingDelete = confirmDeleteKey === row.key;
                  const suggested =
                    row.role === 'pegawai'
                      ? suggestedRoleForJabatanAndUnit(row.jabatan, row.unit)
                      : null;

                  return (
                    <div key={row.key} className="p-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="font-semibold text-sm text-slate-900 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>{row.displayName}</span>
                            {row.source === 'pending' && (
                              <span className="text-[11px] font-medium text-amber-800">
                                · Menunggu Daftar
                              </span>
                            )}
                            {row.isSystemOwner && (
                              <span className="text-[11px] font-medium text-[#0B2B5C]">
                                · Admin Utama
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-xs text-slate-500 break-all">
                            {row.username}
                            {row.jabatan ? ` · ${row.jabatan}` : ''}
                          </div>
                        </div>
                        {row.nip && (
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                            NIP {row.nip}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 mb-1">
                            Unit Kerja
                          </label>
                          <select
                            aria-label={`Ubah unit kerja ${row.displayName}`}
                            disabled={isBusy}
                            value={row.unit}
                            onChange={(e) =>
                              handleInlineUnitChange(row, e.target.value as KanwilUnit)
                            }
                            className="w-full px-2.5 py-2 min-h-[42px] text-base sm:text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800 disabled:opacity-50"
                          >
                            {KANWIL_UNITS.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 mb-1">
                            Kewenangan
                          </label>
                          <div className="flex items-center gap-1.5">
                            <select
                              aria-label={`Ubah kewenangan ${row.displayName}`}
                              disabled={isBusy || row.isSystemOwner}
                              value={row.role}
                              onChange={(e) =>
                                handleInlineRoleChange(row, e.target.value as AuthorityRole)
                              }
                              className="w-full px-2.5 py-2 min-h-[42px] text-base sm:text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800 disabled:bg-slate-100 disabled:opacity-75"
                            >
                              {AUTHORITY_ROLE_GROUPS.map((group) => (
                                <optgroup key={group.label} label={group.label}>
                                  {group.roles.map((r) => (
                                    <option key={r} value={r}>
                                      {AUTHORITY_ROLE_LABELS[r]}
                                    </option>
                                  ))}
                                </optgroup>
                              ))}
                            </select>
                            {suggested && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleInlineRoleChange(row, suggested)}
                                className="px-2.5 py-2 min-h-[42px] text-xs font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                Aktifkan
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {isConfirmingDelete ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <span className="text-xs text-slate-600">Hapus user ini?</span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDeleteUserOrInvite(row)}
                              className="px-3 py-2 min-h-[40px] text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer"
                            >
                              Ya, Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(null)}
                              className="px-3 py-2 min-h-[40px] text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openEditModal(row)}
                            className="flex-1 min-w-[84px] inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Edit
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openPasswordModal(row)}
                            className="flex-1 min-w-[84px] inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium text-[#0B2B5C] hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            Sandi
                          </button>

                          {!row.isSystemOwner && !row.isSelf && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteKey(row.key)}
                              className="flex-1 min-w-[84px] inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium text-red-700 hover:bg-red-50 border border-red-200 rounded-lg transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Hapus
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table (lg+) */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Nama & Username</th>
                      <th className="py-3 px-4 whitespace-nowrap">NIP</th>
                      <th className="py-3 px-4 whitespace-nowrap">Unit Kerja</th>
                      <th className="py-3 px-4 whitespace-nowrap">Kewenangan</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">
                        Pengaturan User & Sandi
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {filteredRows.map((row) => {
                      const isBusy = busyKey === row.key;
                      const isConfirmingDelete = confirmDeleteKey === row.key;
                      return (
                        <tr key={row.key} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 min-w-[220px]">
                            <div className="font-medium text-slate-900 flex items-center gap-2">
                              <span>{row.displayName}</span>
                              {row.source === 'pending' && (
                                <span className="text-[11px] font-medium text-amber-800">
                                  · Menunggu Daftar
                                </span>
                              )}
                              {row.isSystemOwner && (
                                <span className="text-[11px] font-medium text-[#0B2B5C]">
                                  · Admin Utama
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-xs text-slate-500">
                              {row.username}
                              {row.jabatan ? ` · ${row.jabatan}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                            {row.nip || '—'}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <select
                              aria-label={`Ubah unit kerja ${row.displayName}`}
                              disabled={isBusy}
                              value={row.unit}
                              onChange={(e) =>
                                handleInlineUnitChange(row, e.target.value as KanwilUnit)
                              }
                              className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-800 disabled:opacity-50"
                            >
                              {KANWIL_UNITS.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <select
                                aria-label={`Ubah kewenangan ${row.displayName}`}
                                disabled={isBusy || row.isSystemOwner}
                                value={row.role}
                                onChange={(e) =>
                                  handleInlineRoleChange(row, e.target.value as AuthorityRole)
                                }
                                className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-800 disabled:bg-slate-100 disabled:opacity-75"
                              >
                                {AUTHORITY_ROLE_GROUPS.map((group) => (
                                  <optgroup key={group.label} label={group.label}>
                                    {group.roles.map((r) => (
                                      <option key={r} value={r}>
                                        {AUTHORITY_ROLE_LABELS[r]}
                                      </option>
                                    ))}
                                  </optgroup>
                                ))}
                              </select>
                              {(() => {
                                const suggested =
                                  row.role === 'pegawai'
                                    ? suggestedRoleForJabatanAndUnit(row.jabatan, row.unit)
                                    : null;
                                if (!suggested) return null;
                                return (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleInlineRoleChange(row, suggested)}
                                    className="px-2 py-1 text-[11px] font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-md cursor-pointer"
                                    title={`Aktifkan kewenangan ${AUTHORITY_ROLE_LABELS[suggested]}`}
                                  >
                                    Aktifkan
                                  </button>
                                );
                              })()}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap text-xs">
                            {isConfirmingDelete ? (
                              <div className="inline-flex items-center gap-2">
                                <span className="text-slate-600">Hapus user?</span>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleDeleteUserOrInvite(row)}
                                  className="px-2.5 py-1 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-md cursor-pointer"
                                >
                                  Ya, Hapus
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteKey(null)}
                                  className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => openEditModal(row)}
                                  title="Edit Data User"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                  Edit
                                </button>

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => openPasswordModal(row)}
                                  title="Pengaturan Password User"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#0B2B5C] hover:bg-slate-100 border border-slate-200 rounded-md transition-colors cursor-pointer"
                                >
                                  <KeyRound className="w-3 h-3" />
                                  Sandi
                                </button>

                                {!row.isSystemOwner && !row.isSelf && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => setConfirmDeleteKey(row.key)}
                                    title="Hapus User & Cabut Akses"
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 border border-red-200 rounded-md transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    Hapus
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Password Management Modal for Selected User */}
      {passwordModalRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/50">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#0B2B5C]" />
                Pengaturan Password User
              </h3>
              <button
                type="button"
                onClick={() => setPasswordModalRow(null)}
                className="p-2 -mr-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Tutup modal sandi"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1 text-xs">
              <div className="font-semibold text-slate-900">{passwordModalRow.displayName}</div>
              <div className="font-mono text-slate-600 break-all">
                Username: {passwordModalRow.username} · {AUTHORITY_ROLE_LABELS[passwordModalRow.role]}
              </div>
            </div>

            {passwordModalRow.isSelf ? (
              <div className="space-y-3 text-xs text-slate-600">
                <p>
                  Ini adalah akun yang sedang Anda gunakan saat ini. Silakan ubah password Anda
                  langsung pada tab <strong>Ubah Password Akun Saya</strong>.
                </p>
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPasswordModalRow(null)}
                    className="px-4 py-2 min-h-[42px] text-xs font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                  >
                    Tutup
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPasswordModalRow(null);
                      setSectionTab('my_password');
                    }}
                    className="px-4 py-2 min-h-[42px] text-xs font-semibold text-white bg-[#0B2B5C] rounded-lg cursor-pointer"
                  >
                    Buka Ubah Password Saya
                  </button>
                </div>
              </div>
            ) : !isInternalAuthEmail(passwordModalRow.email) ? (
              <div className="space-y-4">
                <p className="text-xs text-slate-600 leading-relaxed">
                  Akun ini terdaftar dengan email aktif ({passwordModalRow.email}). Anda dapat
                  mengirimkan tautan pengaturan ulang kata sandi langsung ke email pegawai tersebut.
                </p>
                {passwordModalError && (
                  <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
                    {passwordModalError}
                  </div>
                )}
                {passwordModalSuccess && (
                  <div className="p-2.5 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
                    {passwordModalSuccess}
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPasswordModalRow(null)}
                    className="px-4 py-2 min-h-[42px] text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
                  >
                    Tutup
                  </button>
                  <button
                    type="button"
                    disabled={savingPasswordModal}
                    onClick={handleSendResetInModal}
                    className="px-4 py-2 min-h-[42px] text-xs font-semibold text-white bg-[#0B2B5C] rounded-lg hover:bg-[#092249] disabled:opacity-60 cursor-pointer"
                  >
                    {savingPasswordModal ? 'Mengirim...' : 'Kirim Tautan Reset Sandi'}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleReissueCredentials} className="space-y-4">
                <p className="text-xs text-slate-600 leading-relaxed">
                  Tetapkan kata sandi baru untuk user ini dengan tetap memakai username yang sama
                  atau mengganti ke username baru (profil, unit, dan kewenangannya tetap sama).
                </p>

                <div>
                  <label
                    htmlFor="reissue-username"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Username Login
                  </label>
                  <input
                    id="reissue-username"
                    type="text"
                    required
                    value={reissueUsername}
                    onChange={(e) => setReissueUsername(e.target.value)}
                    className="w-full px-3 py-2 min-h-[44px] text-base sm:text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="reissue-password"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Password Baru
                    </label>
                    <button
                      type="button"
                      onClick={() => setReissuePassword(generateStrongPassword())}
                      className="inline-flex items-center gap-1 py-1 text-xs font-medium text-[#0B2B5C] hover:underline cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Buat Sandi Acak
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="reissue-password"
                      type={showReissuePassword ? 'text' : 'password'}
                      required
                      value={reissuePassword}
                      onChange={(e) => setReissuePassword(e.target.value)}
                      placeholder="Kata sandi bebas"
                      className="w-full pr-11 pl-3 py-2 min-h-[44px] text-base sm:text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowReissuePassword((v) => !v)}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label={showReissuePassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
                    >
                      {showReissuePassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {!passwordModalRow.isSystemOwner && (
                  <label className="flex items-start gap-2 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={removeOldOnReissue}
                      onChange={(e) => setRemoveOldOnReissue(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0B2B5C]"
                    />
                    <span>
                      Nonaktifkan & hapus kata sandi lama ({passwordModalRow.username}) setelah
                      password baru aktif.
                    </span>
                  </label>
                )}

                {passwordModalError && (
                  <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
                    {passwordModalError}
                  </div>
                )}
                {passwordModalSuccess && (
                  <div className="p-2.5 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg space-y-2">
                    <div className="font-mono break-all">{passwordModalSuccess}</div>
                    {reissuedCreds && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(
                              `Akun SIKAP Kanwil DJPb Riau\nUsername: ${reissuedCreds.username}\nPassword: ${reissuedCreds.password}`
                            );
                            setCopiedReissue(true);
                            setTimeout(() => setCopiedReissue(false), 2500);
                          } catch {
                            // Ignore clipboard failure
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] text-xs font-medium text-[#0B2B5C] bg-white border border-emerald-200 hover:bg-slate-50 rounded cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        {copiedReissue ? 'Tersalin' : 'Salin Username & Password'}
                      </button>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setPasswordModalRow(null)}
                    className="px-4 py-2 min-h-[42px] text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    Tutup
                  </button>
                  <button
                    type="submit"
                    disabled={savingPasswordModal}
                    className="px-4 py-2 min-h-[42px] text-xs font-semibold text-white bg-[#0B2B5C] rounded-lg hover:bg-[#092249] disabled:opacity-60 cursor-pointer"
                  >
                    {savingPasswordModal ? 'Memproses...' : 'Buat Akses & Password Baru'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editingRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/50">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-display text-base font-bold text-slate-900">
                Edit Data & Kewenangan User
              </h3>
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="p-2 -mr-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Tutup modal edit"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditModal} className="space-y-4">
              <div className="text-xs text-slate-500">
                Username:{' '}
                <span className="font-mono text-slate-800">{editingRow.username}</span>
              </div>

              <div>
                <label htmlFor="edit-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Lengkap
                </label>
                <input
                  id="edit-name"
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.displayNameMax}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 min-h-[44px] text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="edit-nip" className="block text-xs font-medium text-slate-700 mb-1">
                  NIP (Opsional)
                </label>
                <input
                  id="edit-nip"
                  type="text"
                  inputMode="numeric"
                  maxLength={FIELD_LIMITS.nipMax}
                  value={editNip}
                  onChange={(e) => setEditNip(e.target.value)}
                  className="w-full px-3 py-2 min-h-[44px] text-base sm:text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-unit" className="block text-xs font-medium text-slate-700 mb-1">
                    Unit Kerja
                  </label>
                  <select
                    id="edit-unit"
                    value={editUnit}
                    onChange={(e) => {
                      const nextUnit = e.target.value as KanwilUnit;
                      setEditUnit(nextUnit);
                      if (!editingRow.isSystemOwner && editRole !== 'admin') {
                        const suggested = suggestedRoleForJabatanAndUnit(editJabatan, nextUnit);
                        if (suggested) setEditRole(suggested);
                      }
                    }}
                    className="w-full px-3 py-2 min-h-[44px] text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
                  >
                    {KANWIL_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="edit-jabatan" className="block text-xs font-medium text-slate-700 mb-1">
                    Jabatan
                  </label>
                  <select
                    id="edit-jabatan"
                    value={editJabatan}
                    onChange={(e) => {
                      const nextJabatan = e.target.value as Jabatan;
                      setEditJabatan(nextJabatan);
                      const matchedUnit = suggestedUnitForJabatan(nextJabatan);
                      const effectiveUnit = matchedUnit || editUnit;
                      if (matchedUnit) {
                        setEditUnit(matchedUnit);
                      }
                      if (!editingRow.isSystemOwner && editRole !== 'admin') {
                        const suggested = suggestedRoleForJabatanAndUnit(nextJabatan, effectiveUnit);
                        setEditRole(suggested || 'pegawai');
                      }
                    }}
                    className="w-full px-3 py-2 min-h-[44px] text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
                  >
                    {JABATAN_GROUPS.map((group) => (
                      <optgroup key={group.label} label={group.label}>
                        {group.options.map((j) => (
                          <option key={j} value={j}>
                            {j}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="edit-role" className="block text-xs font-medium text-slate-700 mb-1">
                  Kewenangan Akses
                </label>
                <select
                  id="edit-role"
                  disabled={editingRow.isSystemOwner}
                  value={editRole}
                  onChange={(e) => {
                    const nextRole = e.target.value as AuthorityRole;
                    setEditRole(nextRole);
                    if (nextRole !== 'pegawai' && nextRole !== 'admin') {
                      setEditUnit(roleToUnit(nextRole));
                      const matchedJabatan = jabatanForReviewerRole(nextRole, editJabatan);
                      if (matchedJabatan) {
                        setEditJabatan(matchedJabatan);
                      }
                    } else if (nextRole === 'pegawai' && isUnitLeadershipJabatan(editJabatan)) {
                      setEditJabatan('Pelaksana');
                    }
                  }}
                  className="w-full px-3 py-2 min-h-[44px] text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 disabled:bg-slate-100"
                >
                  {AUTHORITY_ROLE_GROUPS.map((group) => (
                    <optgroup key={group.label} label={group.label}>
                      {group.roles.map((r) => (
                        <option key={r} value={r}>
                          {AUTHORITY_ROLE_LABELS[r]}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>

              {editError && (
                <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
                  {editError}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingRow(null)}
                  className="px-4 py-2 min-h-[42px] text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 min-h-[42px] text-xs font-semibold text-white bg-[#0B2B5C] rounded-lg hover:bg-[#092249] disabled:opacity-60 cursor-pointer"
                >
                  {savingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

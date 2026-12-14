import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  CheckCircle2,
  Clock,
  FilePlus2,
  History,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Shield,
  UserCircle2,
  X,
} from 'lucide-react';
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { ErrorBoundary } from '@/src/components/ErrorBoundary';
import { AuthProvider, useAuth } from '@/src/contexts/AuthContext';
import { db, handleFirestoreError, OperationType } from '@/src/lib/firebase';
import {
  RESPONSE_SLA_DAYS,
  formatIndonesianDateTime,
  getSubmissionExcerpt,
  getSubmissionSlaInfo,
  handledByRoleQueryValues,
  normalizeTargetLeadership,
  targetLeadershipQueryValues,
  type Submission,
} from '@/src/lib/schema';
import { SignInLanding } from '@/src/components/SignInLanding';
import { ProfileView } from '@/src/components/ProfileView';
import { SubmissionForm } from '@/src/components/SubmissionForm';
import { MySubmissionsView } from '@/src/components/MySubmissionsView';
import { LeadershipInboxView } from '@/src/components/LeadershipInboxView';
import { KepalaKanwilResponseView } from '@/src/components/KepalaKanwilResponseView';
import { AccessGovernanceView } from '@/src/components/AccessGovernanceView';

type ActiveTab =
  | 'submit'
  | 'mine'
  | 'inbox'
  | 'kakanwil_responses'
  | 'governance'
  | 'profile';

function WorkspaceShell() {
  const {
    authReady,
    loadingData,
    user,
    username,
    profile,
    isAuthorizedReviewer,
    hasLeadershipJabatanDashboard,
    isFullSubmissionReader,
    isUnitReviewer,
    isAdmin,
    reviewerUnitLabel,
    reviewerRoleLabel,
    idleWarningSeconds,
    resetIdleTimer,
    signOut,
  } = useAuth();
  const canAccessDashboardAspirasi = isAuthorizedReviewer || hasLeadershipJabatanDashboard;

  const [activeTab, setActiveTab] = useState<ActiveTab>('submit');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifSubmissions, setNotifSubmissions] = useState<Submission[]>([]);
  const [myNotifSubmissions, setMyNotifSubmissions] = useState<Submission[]>([]);
  const [focusedSubmissionId, setFocusedSubmissionId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const autoRoutedUidRef = useRef<string | null>(null);
  const notifContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!user) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [user]);

  useEffect(() => {
    if (!notifOpen) return;
    const handleOutsideClick = (event: MouseEvent | TouchEvent) => {
      if (
        notifContainerRef.current &&
        !notifContainerRef.current.contains(event.target as Node)
      ) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
    };
  }, [notifOpen]);

  useEffect(() => {
    if (!authReady || loadingData || !user || !isAuthorizedReviewer) {
      setNotifSubmissions([]);
      return;
    }

    if (isFullSubmissionReader) {
      const q = query(collection(db, 'submissions'), orderBy('createdAt', 'desc'), limit(100));
      return onSnapshot(
        q,
        (snap) => {
          setNotifSubmissions(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<Submission, 'id'>),
            }))
          );
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'submissions(notifications)');
        }
      );
    }

    if (isUnitReviewer && reviewerUnitLabel) {
      const targetValues = targetLeadershipQueryValues(reviewerUnitLabel);
      const handledValues = handledByRoleQueryValues(reviewerUnitLabel);
      const targetBuckets = new Map<string, Submission[]>();
      const handledBuckets = new Map<string, Submission[]>();

      const mergeAndSet = () => {
        const mergedMap = new Map<string, Submission>();
        for (const bucket of targetBuckets.values()) {
          for (const docItem of bucket) {
            mergedMap.set(docItem.id, docItem);
          }
        }
        for (const bucket of handledBuckets.values()) {
          for (const docItem of bucket) {
            mergedMap.set(docItem.id, docItem);
          }
        }
        setNotifSubmissions(Array.from(mergedMap.values()));
      };

      const targetUnsubs = targetValues.map((targetVal) => {
        const targetQ = query(
          collection(db, 'submissions'),
          where('targetLeadership', '==', targetVal),
          limit(100)
        );
        return onSnapshot(
          targetQ,
          (snap) => {
            targetBuckets.set(
              targetVal,
              snap.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<Submission, 'id'>),
              }))
            );
            mergeAndSet();
          },
          (err) => {
            handleFirestoreError(
              err,
              OperationType.LIST,
              `submissions(notifications-target:${targetVal})`
            );
          }
        );
      });

      const handledUnsubs = handledValues.map((handledVal) => {
        const handledQ = query(
          collection(db, 'submissions'),
          where('handledByRole', '==', handledVal),
          limit(100)
        );
        return onSnapshot(
          handledQ,
          (snap) => {
            handledBuckets.set(
              handledVal,
              snap.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<Submission, 'id'>),
              }))
            );
            mergeAndSet();
          },
          (err) => {
            handleFirestoreError(
              err,
              OperationType.LIST,
              `submissions(notifications-handled:${handledVal})`
            );
          }
        );
      });

      return () => {
        targetUnsubs.forEach((unsub) => unsub());
        handledUnsubs.forEach((unsub) => unsub());
      };
    }

    setNotifSubmissions([]);
  }, [
    authReady,
    isAuthorizedReviewer,
    isFullSubmissionReader,
    isUnitReviewer,
    loadingData,
    reviewerUnitLabel,
    user,
  ]);

  useEffect(() => {
    if (!authReady || loadingData || !user || isAuthorizedReviewer) {
      setMyNotifSubmissions([]);
      return;
    }

    const q = query(
      collection(db, 'submissions'),
      where('authorId', '==', user.uid),
      limit(50)
    );
    return onSnapshot(
      q,
      (snap) => {
        setMyNotifSubmissions(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Submission, 'id'>),
          }))
        );
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'submissions(my-notifications)');
      }
    );
  }, [authReady, isAuthorizedReviewer, loadingData, user]);

  const pendingSlaNotifications = useMemo(() => {
    return notifSubmissions
      .map((submission) => ({
        submission,
        sla: getSubmissionSlaInfo(submission, nowMs),
      }))
      .filter((entry) => entry.sla.needsFollowUp)
      .sort((a, b) => a.sla.remainingMs - b.sla.remainingMs);
  }, [notifSubmissions, nowMs]);

  const overdueSlaCount = useMemo(
    () => pendingSlaNotifications.filter((entry) => entry.sla.isOverdue).length,
    [pendingSlaNotifications]
  );

  const myResponseNotifications = useMemo(() => {
    return myNotifSubmissions
      .map((submission) => ({
        submission,
        sla: getSubmissionSlaInfo(submission, nowMs),
      }))
      .filter((entry) => entry.submission.hasOfficialResponse || entry.sla.needsFollowUp)
      .sort((a, b) => {
        if (a.submission.hasOfficialResponse !== b.submission.hasOfficialResponse) {
          return a.submission.hasOfficialResponse ? -1 : 1;
        }
        return a.sla.remainingMs - b.sla.remainingMs;
      });
  }, [myNotifSubmissions, nowMs]);

  const myRespondedCount = useMemo(
    () => myResponseNotifications.filter((entry) => entry.submission.hasOfficialResponse).length,
    [myResponseNotifications]
  );

  const myOverdueCount = useMemo(
    () =>
      myResponseNotifications.filter(
        (entry) => entry.sla.needsFollowUp && entry.sla.isOverdue
      ).length,
    [myResponseNotifications]
  );

  const myPendingSlaCount = useMemo(
    () => myResponseNotifications.filter((entry) => entry.sla.needsFollowUp).length,
    [myResponseNotifications]
  );

  const totalHeaderNotifCount = isAuthorizedReviewer
    ? pendingSlaNotifications.length
    : myResponseNotifications.length;

  const headerHasUrgentAlert = isAuthorizedReviewer
    ? overdueSlaCount > 0
    : myOverdueCount > 0;

  const headerHasPendingAlert = isAuthorizedReviewer
    ? pendingSlaNotifications.length > 0
    : myResponseNotifications.length > 0;

  const handleClearFocusedSubmission = useCallback(() => {
    setFocusedSubmissionId(null);
  }, []);

  // Automatically land on Dashboard for Kepala Kanwil, Admin, and Bidang/Bagian upon sign-in
  useEffect(() => {
    if (!user) {
      autoRoutedUidRef.current = null;
      setActiveTab('submit');
      return;
    }
    if (!loadingData && profile && autoRoutedUidRef.current !== user.uid) {
      autoRoutedUidRef.current = user.uid;
      if (canAccessDashboardAspirasi) {
        setActiveTab('inbox');
      } else {
        setActiveTab('submit');
      }
    }
  }, [canAccessDashboardAspirasi, loadingData, profile, user]);

  useEffect(() => {
    if (activeTab === 'inbox' && !canAccessDashboardAspirasi) {
      setActiveTab('submit');
    }
    if (activeTab === 'kakanwil_responses' && !isFullSubmissionReader) {
      setActiveTab(canAccessDashboardAspirasi ? 'inbox' : 'submit');
    }
    if (activeTab === 'governance' && !isAdmin) {
      setActiveTab(canAccessDashboardAspirasi ? 'inbox' : 'submit');
    }
    if ((activeTab === 'mine' || activeTab === 'submit') && isFullSubmissionReader) {
      setActiveTab('inbox');
    }
  }, [activeTab, canAccessDashboardAspirasi, isAdmin, isFullSubmissionReader]);

  if (!authReady || loadingData) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl px-8 py-6 text-center space-y-2">
          <div className="font-display text-base font-semibold text-[#0B2B5C]">
            SIKAP · Kanwil DJPb Riau
          </div>
          <p className="text-sm text-slate-500">Memuat sesi dan otorisasi pengguna...</p>
        </div>
      </div>
    );
  }

  // External Authentication Gate: only enter app after login
  if (!user) {
    return <SignInLanding />;
  }

  if (!profile) {
    return <ProfileView isOnboarding />;
  }

  const handleSelectTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const dashboardMenuLabel = 'Dashboard Aspirasi';

  const currentTabTitle =
    activeTab === 'inbox'
      ? dashboardMenuLabel
      : activeTab === 'kakanwil_responses'
        ? 'Tanggapan Resmi Kepala Kanwil'
        : activeTab === 'governance'
          ? 'Pengaturan User & Password'
          : activeTab === 'profile'
            ? 'Profil & Keamanan Akun'
            : activeTab === 'mine'
              ? 'Riwayat Saya'
              : 'Sampaikan Aspirasi';

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
        <span className="font-display text-base font-bold tracking-tight text-[#0B2B5C] whitespace-nowrap">
          SIKAP DJPb Riau
        </span>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
          aria-label="Tutup Menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
        {/* Leadership / Kepala Kanwil / Kepala Bidang / Kepala Bagian Dashboard Section */}
        {canAccessDashboardAspirasi && (
          <div className="space-y-1">
            <div className="px-3 pb-1.5 text-xs font-semibold text-slate-400">
              {isFullSubmissionReader ? 'Menu Kepala Kanwil' : 'Menu Pimpinan Unit'}
            </div>
            <button
              type="button"
              onClick={() => handleSelectTab('inbox')}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'inbox'
                  ? 'bg-[#0B2B5C] text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <BarChart3 className="w-4 h-4 shrink-0" />
              <span className="truncate">{dashboardMenuLabel}</span>
            </button>

            {isFullSubmissionReader && (
              <button
                type="button"
                onClick={() => handleSelectTab('kakanwil_responses')}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'kakanwil_responses'
                    ? 'bg-[#0B2B5C] text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span className="truncate">Tanggapan Resmi</span>
              </button>
            )}
          </div>
        )}

        {/* Admin Governance Section */}
        {isAdmin && (
          <div className="space-y-1 pt-4 border-t border-slate-200">
            <div className="px-3 pb-1.5 text-xs font-semibold text-slate-400">Menu Admin</div>
            <button
              type="button"
              onClick={() => handleSelectTab('governance')}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'governance'
                  ? 'bg-[#0B2B5C] text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Shield className="w-4 h-4 shrink-0" />
              <span className="truncate">Pengaturan User & Password</span>
            </button>
          </div>
        )}

        {/* Employee / Account Section */}
        <div
          className={`space-y-1 ${
            canAccessDashboardAspirasi || isAdmin ? 'pt-4 border-t border-slate-200' : ''
          }`}
        >
          <div className="px-3 pb-1.5 text-xs font-semibold text-slate-400">
            {isFullSubmissionReader ? 'Pengaturan Akun' : 'Layanan Pegawai'}
          </div>
          {!isFullSubmissionReader && (
            <>
              <button
                type="button"
                onClick={() => handleSelectTab('submit')}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'submit'
                    ? 'bg-[#0B2B5C] text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <FilePlus2 className="w-4 h-4 shrink-0" />
                <span>Sampaikan Aspirasi</span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectTab('mine')}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'mine'
                    ? 'bg-[#0B2B5C] text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <History className="w-4 h-4 shrink-0" />
                <span>Riwayat Saya</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => handleSelectTab('profile')}
            className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'profile'
                ? 'bg-[#0B2B5C] text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <UserCircle2 className="w-4 h-4 shrink-0" />
            <span>Profil & Sandi</span>
          </button>
        </div>

        {!isAuthorizedReviewer && (
          <div className="mx-2 p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>Kerahasiaan Terjaga</span>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Keluhan yang masuk dapat dibaca oleh Kepala Kanwil serta Kepala Bidang, Kepala Bagian,
              Kasubbag, atau Kasi sesuai pilihan pegawai.
            </p>
          </div>
        )}
      </div>

      {/* User Account Footer */}
      <div className="p-4 border-t border-slate-200 space-y-3">
        <div className="space-y-0.5">
          <div className="text-sm font-semibold text-slate-900 truncate">
            {profile.displayName}
          </div>
          <div className="font-mono text-[11px] text-slate-400 truncate">@{username}</div>
          <div className="text-xs text-slate-500 truncate">
            {profile.jabatan ? `${profile.jabatan} · ` : ''}
            {profile.unit}
            {isAuthorizedReviewer || isAdmin ? ` · ${reviewerRoleLabel}` : ''}
          </div>
        </div>
        <button
          type="button"
          onClick={signOut}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Logout (Keluar Aplikasi)
        </button>
      </div>
    </div>
  );

  const mobileBottomNavItems: Array<{
    id: ActiveTab;
    label: string;
    icon: typeof BarChart3;
  }> = isFullSubmissionReader
    ? isAdmin
      ? [
          { id: 'inbox', label: 'Dashboard', icon: BarChart3 },
          { id: 'kakanwil_responses', label: 'Tanggapan', icon: MessageSquare },
          { id: 'governance', label: 'Kelola User', icon: Shield },
          { id: 'profile', label: 'Profil', icon: UserCircle2 },
        ]
      : [
          { id: 'inbox', label: 'Dashboard', icon: BarChart3 },
          { id: 'kakanwil_responses', label: 'Tanggapan', icon: MessageSquare },
          { id: 'profile', label: 'Profil', icon: UserCircle2 },
        ]
    : canAccessDashboardAspirasi
      ? [
          { id: 'inbox', label: 'Dashboard', icon: BarChart3 },
          { id: 'submit', label: 'Sampaikan', icon: FilePlus2 },
          { id: 'mine', label: 'Riwayat', icon: History },
          { id: 'profile', label: 'Profil', icon: UserCircle2 },
        ]
      : [
          { id: 'submit', label: 'Sampaikan', icon: FilePlus2 },
          { id: 'mine', label: 'Riwayat', icon: History },
          { id: 'profile', label: 'Profil', icon: UserCircle2 },
        ];

  return (
    <div className="min-h-screen bg-slate-50 flex overflow-x-hidden">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 sm:h-16 bg-white border-b border-slate-200 px-3 sm:px-8 flex items-center justify-between gap-2 sm:gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden min-h-[44px] min-w-[44px] -ml-1.5 flex items-center justify-center text-slate-600 hover:text-slate-900 cursor-pointer"
              aria-label="Buka Menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">
                Kanwil DJPb Riau
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-display font-semibold text-slate-900 truncate">
                {currentTabTitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <div className="relative" ref={notifContainerRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 sm:gap-2 min-h-[40px] px-2.5 sm:px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                  headerHasUrgentAlert
                    ? 'bg-red-50 text-red-800 border-red-200 hover:bg-red-100'
                    : headerHasPendingAlert
                      ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
                aria-expanded={notifOpen}
                aria-label={
                  isAuthorizedReviewer
                    ? `Notifikasi Batas Tindak Lanjut ${RESPONSE_SLA_DAYS} Hari`
                    : `Notifikasi Tanggapan & Batas ${RESPONSE_SLA_DAYS} Hari`
                }
              >
                <Bell className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Notifikasi</span>
                <span
                  className={`px-1.5 py-0.5 text-[11px] font-bold rounded tabular-nums ${
                    headerHasUrgentAlert
                      ? 'bg-red-700 text-white'
                      : headerHasPendingAlert
                        ? 'bg-amber-700 text-white'
                        : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {totalHeaderNotifCount}
                </span>
              </button>

              {notifOpen && (
                <div className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-96 bg-white border border-slate-200 rounded-xl shadow-lg z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900">
                        {isAuthorizedReviewer
                          ? `Notifikasi Tindak Lanjut (Maks. ${RESPONSE_SLA_DAYS} Hari)`
                          : `Notifikasi Tanggapan (Batas ${RESPONSE_SLA_DAYS} Hari)`}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {isAuthorizedReviewer
                          ? pendingSlaNotifications.length === 0
                            ? 'Semua aspirasi telah ditindaklanjuti.'
                            : `${pendingSlaNotifications.length} menunggu tanggapan paling lambat ${RESPONSE_SLA_DAYS} hari${
                                overdueSlaCount > 0 ? ` · ${overdueSlaCount} melewati batas` : ''
                              }`
                          : myResponseNotifications.length === 0
                            ? 'Belum ada notifikasi tanggapan atau antrean laporan.'
                            : `${myRespondedCount} ditanggapi resmi · ${myPendingSlaCount} menunggu tindak lanjut`}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
                      aria-label="Tutup Notifikasi"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {isAuthorizedReviewer ? (
                    pendingSlaNotifications.length === 0 ? (
                      <div className="px-4 py-6 text-center text-xs text-slate-500">
                        Tidak ada aspirasi yang mendekati atau melewati batas waktu{' '}
                        {RESPONSE_SLA_DAYS} hari.
                      </div>
                    ) : (
                      <div className="max-h-[60vh] sm:max-h-80 overflow-y-auto divide-y divide-slate-100">
                        {pendingSlaNotifications.slice(0, 12).map(({ submission, sla }) => (
                          <button
                            key={submission.id}
                            type="button"
                            onClick={() => {
                              setFocusedSubmissionId(submission.id);
                              setNotifOpen(false);
                              setActiveTab(
                                activeTab === 'kakanwil_responses' && isFullSubmissionReader
                                  ? 'kakanwil_responses'
                                  : 'inbox'
                              );
                            }}
                            className="w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer space-y-1"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span className="font-mono text-[11px] text-slate-500 truncate max-w-full">
                                {submission.ticketCode} ·{' '}
                                {normalizeTargetLeadership(submission.targetLeadership)}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap ${
                                  sla.isOverdue ? 'text-red-700' : 'text-amber-700'
                                }`}
                              >
                                {sla.isOverdue ? (
                                  <AlertTriangle className="w-3 h-3 shrink-0" />
                                ) : (
                                  <Clock className="w-3 h-3 shrink-0" />
                                )}
                                {sla.shortLabel}
                              </span>
                            </div>
                            <div className="text-xs font-semibold text-slate-900 line-clamp-1">
                              {getSubmissionExcerpt(submission, 80)}
                            </div>
                            <div className="text-[11px] text-slate-500 line-clamp-1">
                              {sla.statusLabel}
                              {sla.deadlineDate
                                ? ` · Batas: ${formatIndonesianDateTime(sla.deadlineDate)}`
                                : ''}
                            </div>
                          </button>
                        ))}
                      </div>
                    )
                  ) : myResponseNotifications.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-slate-500">
                      Aspirasi yang Anda sampaikan akan mendapat notifikasi tindak lanjut paling
                      lambat {RESPONSE_SLA_DAYS} hari.
                    </div>
                  ) : (
                    <div className="max-h-[60vh] sm:max-h-80 overflow-y-auto divide-y divide-slate-100">
                      {myResponseNotifications.slice(0, 12).map(({ submission, sla }) => (
                        <button
                          key={submission.id}
                          type="button"
                          onClick={() => {
                            setFocusedSubmissionId(submission.id);
                            setNotifOpen(false);
                            setActiveTab('mine');
                          }}
                          className="w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer space-y-1"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="font-mono text-[11px] text-slate-500 truncate max-w-full">
                              {submission.ticketCode} ·{' '}
                              {normalizeTargetLeadership(submission.targetLeadership)}
                            </span>
                            {submission.hasOfficialResponse ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 whitespace-nowrap">
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                Ada Tanggapan Resmi
                              </span>
                            ) : (
                              <span
                                className={`inline-flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap ${
                                  sla.isOverdue ? 'text-red-700' : 'text-amber-700'
                                }`}
                              >
                                {sla.isOverdue ? (
                                  <AlertTriangle className="w-3 h-3 shrink-0" />
                                ) : (
                                  <Clock className="w-3 h-3 shrink-0" />
                                )}
                                {sla.shortLabel}
                              </span>
                            )}
                          </div>
                          <div className="text-xs font-semibold text-slate-900 line-clamp-1">
                            {getSubmissionExcerpt(submission, 80)}
                          </div>
                          <div className="text-[11px] text-slate-500 line-clamp-1">
                            {submission.hasOfficialResponse
                              ? `Tanggapan resmi dari ${
                                  submission.handledByRole === 'Belum Ditentukan'
                                    ? normalizeTargetLeadership(submission.targetLeadership)
                                    : submission.handledByRole
                                } telah tersedia`
                              : `${sla.statusLabel}${
                                  sla.deadlineDate
                                    ? ` · Batas: ${formatIndonesianDateTime(sla.deadlineDate)}`
                                    : ''
                                }`}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {activeTab !== 'submit' && !isFullSubmissionReader && (
              <button
                type="button"
                onClick={() => setActiveTab('submit')}
                className="hidden sm:inline-flex items-center px-3.5 py-2 text-xs font-semibold text-white bg-[#0B2B5C] rounded-lg hover:bg-[#092249] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sampaikan Aspirasi
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 pt-4 pb-24 sm:p-8 lg:pb-8 max-w-7xl w-full mx-auto">
          {idleWarningSeconds !== null && (
            <div
              role="alert"
              className="mb-5 sm:mb-6 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-950"
            >
              <div className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Aplikasi Tidak Aktif: </span>
                  <span>
                    Demi keamanan akun, aplikasi akan terlogout otomatis dalam{' '}
                    <strong className="font-mono tabular-nums">{idleWarningSeconds} detik</strong>.
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={resetIdleTimer}
                className="w-full sm:w-auto min-h-[40px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 text-xs font-semibold text-white bg-[#0B2B5C] hover:bg-[#092249] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                Tetap Masuk
              </button>
            </div>
          )}

          {isAuthorizedReviewer &&
            pendingSlaNotifications.length > 0 &&
            activeTab !== 'inbox' &&
            activeTab !== 'kakanwil_responses' && (
              <div
                className={`mb-5 sm:mb-6 rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                  overdueSlaCount > 0
                    ? 'bg-red-50/90 border-red-200 text-red-900'
                    : 'bg-amber-50/90 border-amber-200 text-amber-950'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {overdueSlaCount > 0 ? (
                    <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                  ) : (
                    <Bell className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <span className="font-semibold">
                      Notifikasi Tindak Lanjut Tanggapan (Paling Lambat {RESPONSE_SLA_DAYS} Hari):{' '}
                    </span>
                    <span>
                      {pendingSlaNotifications.length} aspirasi menunggu tanggapan resmi
                      {overdueSlaCount > 0 ? ` (${overdueSlaCount} melewati batas ${RESPONSE_SLA_DAYS} hari)` : ''}.
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFocusedSubmissionId(pendingSlaNotifications[0].submission.id);
                    setActiveTab('inbox');
                  }}
                  className="w-full sm:w-auto min-h-[40px] sm:min-h-0 px-3 py-2 sm:py-1.5 text-xs font-semibold text-white bg-[#0B2B5C] hover:bg-[#092249] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Buka & Tanggapi Sekarang
                </button>
              </div>
            )}

          {activeTab === 'submit' && !isFullSubmissionReader && (
            <SubmissionForm onSuccessNavigate={() => setActiveTab('mine')} />
          )}
          {activeTab === 'mine' && !isFullSubmissionReader && (
            <MySubmissionsView
              onCreateNew={() => setActiveTab('submit')}
              focusedSubmissionId={focusedSubmissionId}
              onClearFocusedSubmission={handleClearFocusedSubmission}
            />
          )}
          {activeTab === 'inbox' && canAccessDashboardAspirasi && (
            <LeadershipInboxView
              onOpenKepalaKanwilResponses={() => handleSelectTab('kakanwil_responses')}
              focusedSubmissionId={focusedSubmissionId}
              onClearFocusedSubmission={handleClearFocusedSubmission}
            />
          )}
          {activeTab === 'kakanwil_responses' && isFullSubmissionReader && (
            <KepalaKanwilResponseView
              focusedSubmissionId={focusedSubmissionId}
              onClearFocusedSubmission={handleClearFocusedSubmission}
            />
          )}
          {activeTab === 'governance' && isAdmin && <AccessGovernanceView />}
          {activeTab === 'profile' && <ProfileView />}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (Thumb-Zone Ergonomics) */}
      <nav
        aria-label="Navigasi Cepat Seluler"
        className="fixed bottom-0 inset-x-0 z-30 lg:hidden bg-white/95 backdrop-blur-md border-t border-slate-200 pb-[env(safe-area-inset-bottom)]"
      >
        <div
          className={`grid h-14 ${
            mobileBottomNavItems.length === 4 ? 'grid-cols-4' : 'grid-cols-3'
          }`}
        >
          {mobileBottomNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                  isActive ? 'text-[#0B2B5C] font-semibold' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="truncate max-w-[90%]">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <WorkspaceShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}

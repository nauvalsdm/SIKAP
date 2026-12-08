import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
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
import { ErrorBoundary } from '@/src/components/ErrorBoundary';
import { AuthProvider, useAuth } from '@/src/contexts/AuthContext';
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
    isFullSubmissionReader,
    isAdmin,
    reviewerUnitLabel,
    reviewerRoleLabel,
    signOut,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<ActiveTab>('submit');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const autoRoutedUidRef = useRef<string | null>(null);

  // Automatically land on Dashboard for Kepala Kanwil, Admin, and Bidang/Bagian upon sign-in
  useEffect(() => {
    if (!user) {
      autoRoutedUidRef.current = null;
      setActiveTab('submit');
      return;
    }
    if (!loadingData && profile && autoRoutedUidRef.current !== user.uid) {
      autoRoutedUidRef.current = user.uid;
      if (isAuthorizedReviewer) {
        setActiveTab('inbox');
      } else {
        setActiveTab('submit');
      }
    }
  }, [isAuthorizedReviewer, loadingData, profile, user]);

  useEffect(() => {
    if (activeTab === 'inbox' && !isAuthorizedReviewer) {
      setActiveTab('submit');
    }
    if (activeTab === 'kakanwil_responses' && !isFullSubmissionReader) {
      setActiveTab(isAuthorizedReviewer ? 'inbox' : 'submit');
    }
    if (activeTab === 'governance' && !isAdmin) {
      setActiveTab(isAuthorizedReviewer ? 'inbox' : 'submit');
    }
    if ((activeTab === 'mine' || activeTab === 'submit') && isFullSubmissionReader) {
      setActiveTab('inbox');
    }
  }, [activeTab, isAdmin, isAuthorizedReviewer, isFullSubmissionReader]);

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

  const dashboardMenuLabel = isFullSubmissionReader
    ? 'Dashboard Aspirasi'
    : `Dashboard ${reviewerUnitLabel || 'Bidang'}`;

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
        {/* Leadership / Kepala Kanwil / Unit Dashboard Section */}
        {isAuthorizedReviewer && (
          <div className="space-y-1">
            <div className="px-3 pb-1.5 text-xs font-semibold text-slate-400">
              {isFullSubmissionReader ? 'Menu Kepala Kanwil' : 'Dashboard Unit'}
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
            isAuthorizedReviewer || isAdmin ? 'pt-4 border-t border-slate-200' : ''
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
              Keluhan yang masuk dapat dibaca oleh Kepala Kanwil dan Kepala Bidang / Bagian sesuai
              pilihan pegawai.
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

  return (
    <div className="min-h-screen bg-slate-50 flex">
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
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 cursor-pointer"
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

          {activeTab !== 'submit' && !isFullSubmissionReader && (
            <div className="flex items-center shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('submit')}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0B2B5C] rounded-lg hover:bg-[#092249] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sampaikan Aspirasi
              </button>
            </div>
          )}
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
          {activeTab === 'submit' && !isFullSubmissionReader && (
            <SubmissionForm onSuccessNavigate={() => setActiveTab('mine')} />
          )}
          {activeTab === 'mine' && !isFullSubmissionReader && (
            <MySubmissionsView onCreateNew={() => setActiveTab('submit')} />
          )}
          {activeTab === 'inbox' && isAuthorizedReviewer && (
            <LeadershipInboxView
              onOpenKepalaKanwilResponses={() => handleSelectTab('kakanwil_responses')}
            />
          )}
          {activeTab === 'kakanwil_responses' && isFullSubmissionReader && (
            <KepalaKanwilResponseView />
          )}
          {activeTab === 'governance' && isAdmin && <AccessGovernanceView />}
          {activeTab === 'profile' && <ProfileView />}
        </main>
      </div>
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

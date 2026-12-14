import React, { useState } from 'react';
import { Check, Clock, KeyRound, UserCheck } from 'lucide-react';
import { useAuth } from '@/src/contexts/AuthContext';
import {
  FIELD_LIMITS,
  JABATAN_GROUPS,
  KANWIL_UNITS,
  jabatanForReviewerRole,
  roleToUnit,
  suggestedUnitForJabatan,
  type Jabatan,
  type KanwilUnit,
} from '@/src/lib/schema';

export function ProfileView({ isOnboarding = false }: { isOnboarding?: boolean }) {
  const {
    user,
    username,
    profile,
    reviewerRecord,
    isBootstrappedAdmin,
    isFullSubmissionReader,
    isUnitReviewer,
    hasLeadershipJabatanDashboard,
    idleWarningSeconds,
    resetIdleTimer,
    saveProfile,
    changeOwnPassword,
    signOut,
  } = useAuth();

  const [displayName, setDisplayName] = useState(
    profile?.displayName || user?.displayName || ''
  );
  const [unit, setUnit] = useState<KanwilUnit>(
    profile?.unit || (reviewerRecord ? roleToUnit(reviewerRecord.role) : 'Bagian Umum')
  );
  const [jabatan, setJabatan] = useState<Jabatan>(
    profile?.jabatan ||
      (reviewerRecord
        ? jabatanForReviewerRole(reviewerRecord.role, 'Pelaksana') || 'Pelaksana'
        : 'Pelaksana')
  );
  const [nip, setNip] = useState(profile?.nip || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  // Change own password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedNotice(false);

    const trimmedName = displayName.trim();
    const trimmedNip = nip.trim();

    if (
      trimmedName.length < FIELD_LIMITS.displayNameMin ||
      trimmedName.length > FIELD_LIMITS.displayNameMax
    ) {
      setError(
        `Nama lengkap harus antara ${FIELD_LIMITS.displayNameMin} hingga ${FIELD_LIMITS.displayNameMax} karakter.`
      );
      return;
    }

    if (trimmedNip.length > FIELD_LIMITS.nipMax || !FIELD_LIMITS.nipPattern.test(trimmedNip)) {
      setError('NIP hanya boleh berisi angka, spasi, atau tanda hubung (maksimal 30 karakter).');
      return;
    }

    setSaving(true);
    try {
      await saveProfile({ displayName: trimmedName, unit, jabatan, nip: trimmedNip });
      setSavedNotice(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan profil pegawai.');
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(false);

    if (newPassword.length === 0) {
      setPasswordError('Kata sandi baru wajib diisi.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }

    setSavingPassword(true);
    try {
      await changeOwnPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordSuccess(true);
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Gagal memperbarui kata sandi.');
    } finally {
      setSavingPassword(false);
    }
  };

  const authoritySummary =
    isBootstrappedAdmin || reviewerRecord?.role === 'admin'
      ? 'Admin (Dashboard Semua Keluhan & Pengaturan User)'
      : isFullSubmissionReader && reviewerRecord
        ? `${reviewerRecord.unitLabel} (Dashboard Semua Keluhan & Pengaturan User)`
        : isUnitReviewer && reviewerRecord
          ? `${reviewerRecord.unitLabel} (Dashboard Aspirasi Unit / Seksi Sesuai Pilihan & Disposisi)`
          : hasLeadershipJabatanDashboard && profile
            ? `${profile.jabatan} · ${profile.unit} (Dashboard Aspirasi · Menunggu Aktivasi Kewenangan)`
            : 'Pegawai (Laporan Sendiri)';

  return (
    <div
      className={
        isOnboarding ? 'min-h-screen bg-slate-50 flex items-center justify-center p-6' : 'max-w-2xl space-y-6'
      }
    >
      <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
        {isOnboarding && idleWarningSeconds !== null && (
          <div
            role="alert"
            className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-950"
          >
            <div className="flex items-start gap-2.5">
              <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                Aplikasi tidak aktif. Akan terlogout otomatis dalam{' '}
                <strong className="font-mono tabular-nums">{idleWarningSeconds} detik</strong>.
              </span>
            </div>
            <button
              type="button"
              onClick={resetIdleTimer}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0B2B5C] hover:bg-[#092249] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              Tetap Masuk
            </button>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <UserCheck className="w-4 h-4 text-[#0B2B5C]" />
            <span>
              {isOnboarding
                ? 'Aktivasi Akun Pegawai · Kanwil DJPb Provinsi Riau'
                : 'Pengaturan Identitas Pegawai'}
            </span>
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {isOnboarding ? 'Lengkapi Profil Pegawai' : 'Profil & Keamanan Akun'}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            {isOnboarding
              ? 'Sebelum menyampaikan keluhan atau saran & masukan, lengkapi nama dan unit kerja Anda di lingkungan Kanwil DJPb Provinsi Riau.'
              : 'Informasi ini digunakan sebagai identitas pelapor kecuali Anda memilih mode anonim saat mengirim aspirasi.'}
          </p>
        </div>

        <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4">
            <span className="text-slate-500">Username Login</span>
            <span className="font-mono text-slate-800 truncate">{username || user?.email}</span>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4">
            <span className="text-slate-500">Kewenangan Sistem</span>
            <span className="font-medium text-slate-800 sm:text-right">{authoritySummary}</span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="profile-name" className="block text-sm font-medium text-slate-800 mb-1.5">
              Nama Lengkap
            </label>
            <input
              id="profile-name"
              type="text"
              required
              maxLength={FIELD_LIMITS.displayNameMax}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Contoh: Budi Santoso"
              className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="profile-unit" className="block text-sm font-medium text-slate-800 mb-1.5">
                Unit Kerja / Bidang
              </label>
              <select
                id="profile-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value as KanwilUnit)}
                className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
              >
                {KANWIL_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="profile-jabatan" className="block text-sm font-medium text-slate-800 mb-1.5">
                Jabatan
              </label>
              <select
                id="profile-jabatan"
                value={jabatan}
                onChange={(e) => {
                  const nextJabatan = e.target.value as Jabatan;
                  setJabatan(nextJabatan);
                  const matchedUnit = suggestedUnitForJabatan(nextJabatan);
                  if (matchedUnit) {
                    setUnit(matchedUnit);
                  }
                }}
                className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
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
            <label htmlFor="profile-nip" className="block text-sm font-medium text-slate-800 mb-1.5">
              NIP (Opsional)
            </label>
            <input
              id="profile-nip"
              type="text"
              inputMode="numeric"
              maxLength={FIELD_LIMITS.nipMax}
              value={nip}
              onChange={(e) => setNip(e.target.value)}
              placeholder="199001012015021001"
              className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
            />
            <p className="text-xs text-slate-500 mt-1">
              Data NIP hanya terlihat oleh Anda dan pejabat penelaah berwenang.
            </p>
          </div>

          {error && (
            <div className="p-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}

          {savedNotice && !isOnboarding && (
            <div className="p-3 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>Profil pegawai berhasil diperbarui.</span>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-2">
            {isOnboarding ? (
              <button
                type="button"
                onClick={signOut}
                className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Logout
              </button>
            ) : (
              <span className="hidden sm:inline" />
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#0B2B5C] rounded-lg hover:bg-[#092249] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {saving
                ? 'Menyimpan...'
                : isOnboarding
                  ? 'Simpan & Lanjutkan'
                  : 'Simpan Perubahan'}
            </button>
          </div>
        </form>
      </div>

      {!isOnboarding && (
        <form
          onSubmit={handleChangePassword}
          className="w-full max-w-xl bg-white border border-slate-200 rounded-xl p-5 sm:p-8 space-y-5"
        >
          <div className="space-y-1 border-b border-slate-200 pb-4">
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#0B2B5C]" />
              Ubah Kata Sandi Akun Saya
            </h2>
            <p className="text-xs text-slate-500">
              Perbarui kata sandi akun Anda secara berkala untuk menjaga kerahasiaan akses.
            </p>
          </div>

          <div>
            <label htmlFor="prof-curr-pass" className="block text-xs font-medium text-slate-700 mb-1">
              Kata Sandi Saat Ini
            </label>
            <input
              id="prof-curr-pass"
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prof-new-pass" className="block text-xs font-medium text-slate-700 mb-1">
                Kata Sandi Baru
              </label>
              <input
                id="prof-new-pass"
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Masukkan kata sandi baru (bebas)"
                className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="prof-confirm-pass"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Ulangi Kata Sandi Baru
              </label>
              <input
                id="prof-confirm-pass"
                type="password"
                required
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Ketik ulang kata sandi baru"
                className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
              />
            </div>
          </div>

          {passwordError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {passwordError}
            </div>
          )}

          {passwordSuccess && (
            <div className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>Kata sandi akun berhasil diperbarui.</span>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingPassword}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0B2B5C] rounded-lg hover:bg-[#092249] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {savingPassword ? 'Memperbarui...' : 'Simpan Kata Sandi Baru'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

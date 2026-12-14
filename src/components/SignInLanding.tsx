import React, { useRef, useState } from 'react';
import { Building2, Lock, LogIn, ShieldCheck, UserPlus } from 'lucide-react';
import { SESSION_IDLE_TIMEOUT_MINUTES, useAuth } from '@/src/contexts/AuthContext';
import {
  FIELD_LIMITS,
  JABATAN_GROUPS,
  KANWIL_UNITS,
  REVIEWER_ROLE_LABELS,
  UNIT_REVIEWER_ROLES,
  isValidUsernameOrEmailInput,
  suggestedRoleForJabatanAndUnit,
  suggestedUnitForJabatan,
  type Jabatan,
  type KanwilUnit,
} from '@/src/lib/schema';

type LoginMode = 'login' | 'register';

export function SignInLanding() {
  const { signInWithUsername, registerWithUsername, authError } = useAuth();

  const [imageFailed, setImageFailed] = useState(false);
  const [mode, setMode] = useState<LoginMode>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [unit, setUnit] = useState<KanwilUnit>('Bagian Umum');
  const [jabatan, setJabatan] = useState<Jabatan>('Pelaksana');
  const [nip, setNip] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const usernameInputRef = useRef<HTMLInputElement>(null);

  const switchMode = (targetMode: LoginMode) => {
    setMode(targetMode);
    setLocalError(null);
    setTimeout(() => {
      if (targetMode === 'register') {
        nameInputRef.current?.focus();
      } else {
        usernameInputRef.current?.focus();
      }
    }, 80);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    const cleanUsername = username.trim();
    if (!isValidUsernameOrEmailInput(cleanUsername)) {
      setLocalError(
        `Masukkan username (maksimal ${FIELD_LIMITS.usernameMax} karakter).`
      );
      return;
    }

    if (password.length === 0) {
      setLocalError('Kata sandi wajib diisi.');
      return;
    }

    if (mode === 'register') {
      const cleanName = displayName.trim();
      const cleanNip = nip.trim();

      if (cleanName.length < FIELD_LIMITS.displayNameMin) {
        setLocalError('Masukkan nama lengkap minimal 2 karakter.');
        return;
      }
      if (cleanNip.length > FIELD_LIMITS.nipMax || !FIELD_LIMITS.nipPattern.test(cleanNip)) {
        setLocalError('NIP hanya boleh berisi angka, spasi, atau tanda hubung.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Konfirmasi kata sandi tidak cocok.');
        return;
      }

      setSubmitting(true);
      try {
        await registerWithUsername({
          username: cleanUsername,
          password,
          displayName: cleanName,
          unit,
          jabatan,
          nip: cleanNip,
        });
      } catch (err) {
        setLocalError(err instanceof Error ? err.message : 'Gagal mendaftarkan akun.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      await signInWithUsername(cleanUsername, password);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Gagal masuk ke aplikasi.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayedError = localError || authError;

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex flex-col">
      {/* External Gate Header: Strictly outside the application */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-8">
          <span className="font-display text-base sm:text-lg font-bold tracking-tight text-[#0B2B5C] whitespace-nowrap shrink-0">
            SIKAP DJPb Riau
          </span>

          <nav className="hidden sm:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'login' ? 'text-[#0B2B5C] font-semibold' : 'hover:text-[#0B2B5C]'
              }`}
            >
              Login Aplikasi
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'register' ? 'text-[#0B2B5C] font-semibold' : 'hover:text-[#0B2B5C]'
              }`}
            >
              Daftar Akun Baru
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => switchMode(mode === 'register' ? 'login' : 'register')}
              className="min-h-[40px] px-3.5 sm:px-4 py-2 text-xs font-semibold text-[#0B2B5C] bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {mode === 'register' ? 'Ke Menu Login' : 'Daftar Akun'}
            </button>
          </div>
        </div>
      </header>

      {/* Centered External Authentication Gate */}
      <main className="flex-1 flex items-center justify-center p-3 sm:p-6">
        <div className="w-full max-w-5xl bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
          {/* Left Panel: Institutional Identity */}
          <div className="lg:col-span-5 relative min-h-[176px] sm:min-h-[220px] lg:min-h-[540px] bg-[#0B2B5C] text-white flex flex-col justify-between overflow-hidden">
            {!imageFailed ? (
              <img
                src="/src/assets/images/kanwil_djpb_riau_building_1796610835194.jpg"
                alt="Gedung Kanwil DJPb Provinsi Riau"
                referrerPolicy="no-referrer"
                onError={() => setImageFailed(true)}
                className="absolute inset-0 w-full h-full object-cover"
              />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center opacity-20">
                <Building2 className="w-24 h-24" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#071C3D] via-[#0B2B5C]/80 to-[#0B2B5C]/70" />

            <div className="relative z-10 p-5 sm:p-8 space-y-1.5 sm:space-y-2">
              <div className="text-[11px] sm:text-xs font-medium text-slate-200">
                Kementerian Keuangan RI · Kanwil DJPb Provinsi Riau
              </div>
              <h1 className="font-display text-lg sm:text-2xl font-bold leading-snug text-white">
                Portal Keluhan, Saran & Masukan Pegawai
              </h1>
            </div>

            <div className="relative z-10 p-4 sm:p-8 space-y-2 sm:space-y-3 border-t border-white/15 bg-slate-950/35">
              <div className="flex items-start gap-2.5 text-xs text-slate-100 leading-relaxed">
                <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
                <span>
                  Masuk menggunakan <strong>Username & Kata Sandi</strong> aplikasi (tanpa akun
                  Google). Aplikasi otomatis terlogout jika tidak digunakan selama{' '}
                  <strong>{SESSION_IDLE_TIMEOUT_MINUTES} menit</strong> atau saat browser ditutup.
                </span>
              </div>
              <div className="hidden sm:flex items-start gap-2.5 text-xs text-slate-200 leading-relaxed">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-300" />
                <span>
                  Keluhan yang masuk dapat dibaca oleh <strong>Kepala Kanwil</strong> dan{' '}
                  <strong>Kepala Bidang / Bagian / Kasubbag / Kasi</strong> sesuai pilihan pegawai.
                </span>
              </div>
            </div>
          </div>

          {/* Right Panel: Username + Password Login / Register Form */}
          <div className="lg:col-span-7 p-5 sm:p-10 flex flex-col justify-between space-y-6">
            <div className="space-y-5">
              <div className="space-y-1">
                <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900">
                  {mode === 'login' ? 'Login Masuk Aplikasi' : 'Daftar Akun Pegawai Baru'}
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {mode === 'login'
                    ? 'Masukkan username dan kata sandi akun SIKAP Anda untuk masuk ke ruang kerja aplikasi.'
                    : 'Buat username dan kata sandi langsung di aplikasi tanpa menggunakan akun Google.'}
                </p>
              </div>

              {/* Segmented Tabs */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`min-h-[40px] py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'login'
                      ? 'bg-white text-[#0B2B5C] shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className={`min-h-[40px] py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'register'
                      ? 'bg-white text-[#0B2B5C] shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Daftar Akun
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'register' && (
                  <>
                    <div>
                      <label
                        htmlFor="auth-name"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Nama Lengkap Pegawai
                      </label>
                      <input
                        ref={nameInputRef}
                        id="auth-name"
                        type="text"
                        required
                        maxLength={FIELD_LIMITS.displayNameMax}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Contoh: Budi Santoso"
                        className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label
                          htmlFor="auth-unit"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Unit Kerja
                        </label>
                        <select
                          id="auth-unit"
                          value={unit}
                          onChange={(e) => setUnit(e.target.value as KanwilUnit)}
                          className="w-full min-h-[44px] px-3 py-2.5 text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
                        >
                          {KANWIL_UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="auth-jabatan"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Jabatan
                        </label>
                        <select
                          id="auth-jabatan"
                          value={jabatan}
                          onChange={(e) => {
                            const nextJabatan = e.target.value as Jabatan;
                            setJabatan(nextJabatan);
                            const matchedUnit = suggestedUnitForJabatan(nextJabatan);
                            if (matchedUnit) {
                              setUnit(matchedUnit);
                            } else if (
                              (nextJabatan === 'Kepala Bidang' || nextJabatan === 'Kepala Seksi') &&
                              (unit === 'Kepala Kanwil' || unit === 'Jabatan Fungsional')
                            ) {
                              setUnit('Bidang PPA I');
                            }
                          }}
                          className="w-full min-h-[44px] px-3 py-2.5 text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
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

                    {(() => {
                      const autoRole = suggestedRoleForJabatanAndUnit(jabatan, unit);
                      if (autoRole && UNIT_REVIEWER_ROLES.includes(autoRole)) {
                        return (
                          <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900 leading-relaxed">
                            Akses <strong>Dashboard Aspirasi ({REVIEWER_ROLE_LABELS[autoRole]})</strong>{' '}
                            akan langsung aktif otomatis setelah pendaftaran selesai tanpa perlu
                            persetujuan Admin.
                          </div>
                        );
                      }
                      if (jabatan === 'Kepala Kanwil') {
                        return (
                          <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 leading-relaxed">
                            Akun <strong>Kepala Kanwil</strong> memerlukan aktivasi kewenangan oleh
                            Admin setelah mendaftar.
                          </div>
                        );
                      }
                      if (jabatan === 'Kepala Bidang' || jabatan === 'Kepala Seksi') {
                        return (
                          <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 leading-relaxed">
                            Pilih Unit Kerja Bidang (<strong>PPA I</strong>, <strong>PPA II</strong>,{' '}
                            <strong>PAPK</strong>, atau <strong>SKKI</strong>) agar Dashboard
                            Aspirasi aktif otomatis.
                          </div>
                        );
                      }
                      return null;
                    })()}

                    <div>
                      <label
                        htmlFor="auth-nip"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        NIP (Opsional)
                      </label>
                      <input
                        id="auth-nip"
                        type="text"
                        inputMode="numeric"
                        maxLength={FIELD_LIMITS.nipMax}
                        value={nip}
                        onChange={(e) => setNip(e.target.value)}
                        placeholder="19900101..."
                        className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label
                    htmlFor="auth-username"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Username
                  </label>
                  <input
                    ref={usernameInputRef}
                    id="auth-username"
                    type="text"
                    required
                    autoCapitalize="none"
                    autoCorrect="off"
                    maxLength={FIELD_LIMITS.emailMax}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Contoh: admin atau Budi Santoso"
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
                  />
                  {mode === 'register' && (
                    <p className="mt-1 text-[11px] text-slate-500">
                      Pemilihan username dan kata sandi bebas sesuai kebutuhan Anda.
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Kata Sandi
                  </label>
                  <input
                    id="auth-password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
                  />
                </div>

                {mode === 'register' && (
                  <div>
                    <label
                      htmlFor="auth-confirm-password"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Ulangi Kata Sandi
                    </label>
                    <input
                      id="auth-confirm-password"
                      type="password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Ketik ulang kata sandi"
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
                    />
                  </div>
                )}

                {displayedError && (
                  <div
                    className={`p-3 text-xs rounded-lg leading-relaxed space-y-2 border ${
                      displayedError.includes('terlogout otomatis')
                        ? 'text-amber-900 bg-amber-50 border-amber-200'
                        : 'text-red-800 bg-red-50 border-red-200'
                    }`}
                  >
                    <p>{displayedError}</p>
                    {mode === 'register' &&
                      (displayedError.includes('tab Login') ||
                        displayedError.includes('sudah terdaftar')) && (
                        <button
                          type="button"
                          onClick={() => switchMode('login')}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B2B5C] bg-white border border-red-200 rounded-md hover:bg-slate-50 cursor-pointer"
                        >
                          <LogIn className="w-3.5 h-3.5" />
                          Pindah ke Tab Login
                        </button>
                      )}
                    {mode === 'login' && displayedError.includes('tab Daftar Akun') && (
                      <button
                        type="button"
                        onClick={() => switchMode('register')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B2B5C] bg-white border border-red-200 rounded-md hover:bg-slate-50 cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        Pindah ke Tab Daftar Akun
                      </button>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-[#0B2B5C] rounded-lg hover:bg-[#092249] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {mode === 'login' ? (
                    <LogIn className="w-4 h-4" />
                  ) : (
                    <UserPlus className="w-4 h-4" />
                  )}
                  <span>
                    {submitting
                      ? 'Memproses...'
                      : mode === 'login'
                        ? 'Login & Masuk ke Aplikasi'
                        : 'Daftar & Masuk Aplikasi'}
                  </span>
                </button>
              </form>
            </div>

            <div className="pt-4 border-t border-slate-200 space-y-2.5">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 leading-relaxed">
                {mode === 'register' ? (
                  <span>
                    <strong>Inisialisasi Admin Pertama:</strong> Daftarkan username{' '}
                    <code className="font-mono font-semibold text-[#0B2B5C]">admin</code> untuk
                    membuka <strong>Dashboard Kepala Kanwil / Admin</strong> serta menu{' '}
                    <strong>Pengaturan User & Password</strong>.
                  </span>
                ) : (
                  <span>
                    Gunakan username <code className="font-mono font-semibold text-[#0B2B5C]">admin</code>{' '}
                    (atau akun Kepala Kanwil/Admin) untuk masuk ke Dashboard & Pengaturan User.
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400">
                Akses aplikasi hanya terbuka setelah proses login berhasil.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

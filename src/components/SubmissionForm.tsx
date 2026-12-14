import React, { useState } from 'react';
import { CheckCircle2, Clock, EyeOff, Lock, Send, UserCheck } from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { useAuth } from '@/src/contexts/AuthContext';
import { db, handleFirestoreError, OperationType } from '@/src/lib/firebase';
import {
  FIELD_LIMITS,
  PRIORITY_LEVELS,
  RESPONSE_SLA_DAYS,
  RESPONSE_SLA_MS,
  SUBMISSION_CATEGORIES,
  SUBMISSION_TYPES,
  SUBMISSION_TYPE_LABELS,
  TARGET_LEADERSHIP_GROUPS,
  formatIndonesianDateTime,
  generateSafeId,
  generateTicketCode,
  targetLeadershipToParentUnit,
  type PriorityLevel,
  type SubmissionCategory,
  type SubmissionType,
  type TargetLeadership,
} from '@/src/lib/schema';

interface SubmissionFormProps {
  onSuccessNavigate: () => void;
}

export function SubmissionForm({ onSuccessNavigate }: SubmissionFormProps) {
  const { user, profile } = useAuth();

  const [type, setType] = useState<SubmissionType>('keluhan');
  const [category, setCategory] = useState<SubmissionCategory>('Sarana & Prasarana');
  const [targetLeadership, setTargetLeadership] = useState<TargetLeadership>('Kepala Kanwil');
  const [priority, setPriority] = useState<PriorityLevel>('Normal');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdTicket, setCreatedTicket] = useState<string | null>(null);
  const [submittedDeadline, setSubmittedDeadline] = useState<Date | null>(null);
  const [lastTarget, setLastTarget] = useState<TargetLeadership>('Kepala Kanwil');
  const [lastIsAnonymous, setLastIsAnonymous] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile) return;

    setError(null);
    const trimmedTitle = title.trim();
    const trimmedDescription = description.trim();

    if (trimmedTitle.length < FIELD_LIMITS.titleMin || trimmedTitle.length > FIELD_LIMITS.titleMax) {
      setError(
        `Judul ringkas harus diisi antara ${FIELD_LIMITS.titleMin} hingga ${FIELD_LIMITS.titleMax} karakter.`
      );
      return;
    }

    if (
      trimmedDescription.length < FIELD_LIMITS.descriptionMin ||
      trimmedDescription.length > FIELD_LIMITS.descriptionMax
    ) {
      setError(
        `Uraian lengkap harus diisi minimal ${FIELD_LIMITS.descriptionMin} karakter dan maksimal ${FIELD_LIMITS.descriptionMax} karakter.`
      );
      return;
    }

    const docId = generateSafeId('sub');
    const ticketCode = generateTicketCode();
    const senderDisplayName = isAnonymous
      ? 'Pegawai Anonim'
      : profile.displayName.slice(0, FIELD_LIMITS.displayNameMax);
    const senderUnit = isAnonymous ? 'Dirahasiakan' : profile.unit;

    setSubmitting(true);
    try {
      await setDoc(doc(db, 'submissions', docId), {
        ticketCode,
        authorId: user.uid,
        isAnonymous,
        senderDisplayName,
        senderUnit,
        type,
        category,
        targetLeadership,
        priority,
        title: trimmedTitle,
        description: trimmedDescription,
        status: 'Menunggu Telaah',
        handledByRole: 'Belum Ditentukan',
        handledByName: '',
        hasOfficialResponse: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setLastTarget(targetLeadership);
      setLastIsAnonymous(isAnonymous);
      setSubmittedDeadline(new Date(Date.now() + RESPONSE_SLA_MS));
      setCreatedTicket(ticketCode);
      setTitle('');
      setDescription('');
      setIsAnonymous(false);
      setPriority('Normal');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `submissions/${docId}`);
    } finally {
      setSubmitting(false);
    }
  };

  if (createdTicket) {
    return (
      <div className="max-w-2xl bg-white border border-slate-200 rounded-xl p-8 space-y-6">
        <div className="flex items-start gap-4">
          <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-700 shrink-0">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h2 className="font-display text-xl font-bold text-slate-900">
              Penyampaian Berhasil Dikirim
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Aspirasi Anda untuk{' '}
              <strong className="font-semibold text-slate-900">{lastTarget}</strong> telah
              terkirim dan masuk ke{' '}
              <strong className="font-semibold text-slate-900">Dashboard Aspirasi</strong>{' '}
              {lastTarget === 'Kepala Kanwil' ? (
                <>
                  <strong className="font-semibold text-slate-900">Kepala Kanwil</strong>. Bidang
                  atau Bagian lain tidak dapat membaca laporan ini.
                </>
              ) : (
                <>
                  milik{' '}
                  <strong className="font-semibold text-slate-900">
                    {targetLeadershipToParentUnit(lastTarget)}
                  </strong>{' '}
                  (serta dapat dipantau oleh{' '}
                  <strong className="font-semibold text-slate-900">Kepala Kanwil</strong>). Bidang
                  atau Bagian lain tidak dapat membaca laporan ini.
                </>
              )}
            </p>
          </div>
        </div>

        <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
          <div className="flex items-center justify-between gap-4">
            <span className="text-xs font-medium text-slate-500">Nomor Tiket Pelacakan</span>
            <span className="font-mono text-base font-semibold text-[#0B2B5C] tabular-nums">
              {createdTicket}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4 pt-2 border-t border-slate-200 text-xs">
            <span className="text-slate-500">Ditujukan Kepada (Pimpinan / Bidang)</span>
            <span className="font-semibold text-[#0B2B5C]">
              {lastTarget} · Terkirim
            </span>
          </div>
          <div className="flex items-center justify-between gap-4 pt-2 border-t border-slate-200 text-xs">
            <span className="text-slate-500">Mode Identitas Pelapor</span>
            <span className="font-medium text-slate-800">
              {lastIsAnonymous
                ? 'Secara Anonim (Pegawai Anonim · Dirahasiakan)'
                : `Pegawai yang Bersangkutan (${profile?.displayName})`}
            </span>
          </div>
          <div className="flex items-start gap-2 pt-2 border-t border-slate-200 text-xs text-amber-900">
            <Clock className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-700" />
            <span>
              Notifikasi batas waktu telah diaktifkan: tanggapan ditindaklanjuti paling lambat{' '}
              <strong>{RESPONSE_SLA_DAYS} hari</strong>
              {submittedDeadline ? ` (batas: ${formatIndonesianDateTime(submittedDeadline)})` : ''}.
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            onClick={onSuccessNavigate}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-[#0B2B5C] rounded-lg hover:bg-[#092249] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Lihat Riwayat Saya
          </button>
          <button
            type="button"
            onClick={() => setCreatedTicket(null)}
            className="px-5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Kirim Aspirasi Lainnya
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Sampaikan Keluhan, Saran, atau Masukan
        </h1>
        <p className="text-sm text-slate-600">
          Keluhan yang masuk dapat dibaca oleh Kepala Kanwil dan Kepala Bidang / Bagian sesuai
          pilihan pegawai.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6"
      >
        {/* Segmented Type Control */}
        <div className="space-y-2">
          <span className="block text-sm font-medium text-slate-800">Jenis Penyampaian</span>
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-lg">
            {SUBMISSION_TYPES.map((item) => {
              const active = type === item;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => setType(item)}
                  className={`py-2 px-3 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white text-[#0B2B5C] shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {SUBMISSION_TYPE_LABELS[item]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Category & Target Leadership */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label htmlFor="sub-category" className="block text-sm font-medium text-slate-800 mb-1.5">
              Kategori Substansi
            </label>
            <select
              id="sub-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as SubmissionCategory)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
            >
              {SUBMISSION_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="sub-target" className="block text-sm font-medium text-slate-800 mb-1.5">
              Ditujukan Kepada (Pimpinan / Bidang)
            </label>
            <select
              id="sub-target"
              value={targetLeadership}
              onChange={(e) => setTargetLeadership(e.target.value as TargetLeadership)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
            >
              {TARGET_LEADERSHIP_GROUPS.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-500">
              {targetLeadership === 'Kepala Kanwil'
                ? 'Masuk ke Dashboard Aspirasi Kepala Kanwil. Bidang / Bagian lain tidak dapat membaca laporan ini.'
                : `Masuk ke Dashboard Aspirasi ${targetLeadershipToParentUnit(targetLeadership)} untuk ${targetLeadership} (serta dapat dipantau Kepala Kanwil). Bidang / Bagian lain tidak dapat membaca laporan ini.`}
            </p>
          </div>
        </div>

        {/* Priority */}
        <div className="space-y-2">
          <span className="block text-sm font-medium text-slate-800">Tingkat Urgensi</span>
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-lg max-w-md">
            {PRIORITY_LEVELS.map((lvl) => {
              const active = priority === lvl;
              return (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setPriority(lvl)}
                  className={`py-1.5 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lvl}
                </button>
              );
            })}
          </div>
        </div>

        {/* Title */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="sub-title" className="text-sm font-medium text-slate-800">
              Judul Ringkas
            </label>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {title.length}/{FIELD_LIMITS.titleMax}
            </span>
          </div>
          <input
            id="sub-title"
            type="text"
            required
            maxLength={FIELD_LIMITS.titleMax}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Contoh: Usulan peningkatan kapasitas jaringan Wi-Fi ruang rapat lantai 2"
            className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
          />
        </div>

        {/* Description */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="sub-desc" className="text-sm font-medium text-slate-800">
              Uraian Lengkap
            </label>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {description.length}/{FIELD_LIMITS.descriptionMax}
            </span>
          </div>
          <textarea
            id="sub-desc"
            required
            rows={6}
            maxLength={FIELD_LIMITS.descriptionMax}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Jelaskan kronologi keluhan, konteks permasalahan, serta saran atau harapan perbaikan secara jelas dan konstruktif..."
            className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 leading-relaxed focus:border-[#0B2B5C] focus:outline-none"
          />
        </div>

        {/* Pilihan Identitas Penyampaian: Pegawai yang Bersangkutan vs Secara Anonim */}
        <div className="space-y-2.5">
          <span className="block text-sm font-medium text-slate-800">
            Pilihan Identitas Penyampaian
          </span>
          <div
            role="radiogroup"
            aria-label="Pilihan Identitas Penyampaian"
            className="grid grid-cols-1 sm:grid-cols-2 gap-3"
          >
            <button
              type="button"
              role="radio"
              aria-checked={!isAnonymous}
              onClick={() => setIsAnonymous(false)}
              className={`text-left p-4 rounded-lg border transition-colors cursor-pointer space-y-1.5 ${
                !isAnonymous
                  ? 'border-[#0B2B5C] bg-slate-50 ring-1 ring-[#0B2B5C]'
                  : 'border-slate-200 bg-white hover:bg-slate-50/70'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <UserCheck
                    className={`w-4 h-4 shrink-0 ${
                      !isAnonymous ? 'text-[#0B2B5C]' : 'text-slate-400'
                    }`}
                  />
                  Pegawai yang Bersangkutan
                </span>
                <span
                  className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                    !isAnonymous ? 'border-[#0B2B5C]' : 'border-slate-300'
                  }`}
                >
                  {!isAnonymous && <span className="w-2 h-2 rounded-full bg-[#0B2B5C]" />}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Menampilkan nama <strong>{profile?.displayName}</strong> ({profile?.unit}) kepada
                pimpinan / unit tujuan.
              </p>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={isAnonymous}
              onClick={() => setIsAnonymous(true)}
              className={`text-left p-4 rounded-lg border transition-colors cursor-pointer space-y-1.5 ${
                isAnonymous
                  ? 'border-[#0B2B5C] bg-slate-50 ring-1 ring-[#0B2B5C]'
                  : 'border-slate-200 bg-white hover:bg-slate-50/70'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <EyeOff
                    className={`w-4 h-4 shrink-0 ${
                      isAnonymous ? 'text-[#0B2B5C]' : 'text-slate-400'
                    }`}
                  />
                  Secara Anonim
                </span>
                <span
                  className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                    isAnonymous ? 'border-[#0B2B5C]' : 'border-slate-300'
                  }`}
                >
                  {isAnonymous && <span className="w-2 h-2 rounded-full bg-[#0B2B5C]" />}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Identitas disamarkan sebagai <strong>Pegawai Anonim</strong>. Anda tetap dapat
                memantau tindak lanjut pada Riwayat Saya.
              </p>
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
            {error}
          </div>
        )}

        <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-lg flex items-start gap-2.5 text-xs text-amber-950">
          <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            <strong>Notifikasi Batas Waktu Tindak Lanjut:</strong> Setiap laporan yang masuk akan
            memicu notifikasi pengingat kepada pimpinan/bidang tujuan agar tanggapan ditindaklanjuti
            dalam waktu <strong>paling lambat {RESPONSE_SLA_DAYS} hari</strong>.
          </span>
        </div>

        <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-slate-200">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>
              Akan terkirim langsung kepada{' '}
              <strong className="font-medium text-slate-700">{targetLeadership}</strong> (dan dapat
              dibaca Kepala Kanwil)
            </span>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-[#0B2B5C] rounded-lg hover:bg-[#092249] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            {submitting ? 'Mengirim...' : 'Kirim Penyampaian'}
          </button>
        </div>
      </form>
    </div>
  );
}

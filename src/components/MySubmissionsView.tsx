import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Bell, CheckCircle2, Clock, EyeOff, FileText, Plus, Search, User } from 'lucide-react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { useAuth } from '@/src/contexts/AuthContext';
import { db, handleFirestoreError, OperationType } from '@/src/lib/firebase';
import {
  RESPONSE_SLA_DAYS,
  SUBMISSION_STATUSES,
  formatIndonesianDateTime,
  formatShortDate,
  getSubmissionExcerpt,
  getSubmissionSlaInfo,
  normalizeTargetLeadership,
  type Submission,
  type SubmissionStatus,
} from '@/src/lib/schema';
import { PriorityText, StatusLabel, TypeText } from '@/src/components/StatusText';
import { SubmissionDetailPanel } from '@/src/components/SubmissionDetailPanel';

interface MySubmissionsViewProps {
  onCreateNew: () => void;
  focusedSubmissionId?: string | null;
  onClearFocusedSubmission?: () => void;
}

export function MySubmissionsView({
  onCreateNew,
  focusedSubmissionId,
  onClearFocusedSubmission,
}: MySubmissionsViewProps) {
  const { authReady, user } = useAuth();
  const [items, setItems] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'Semua' | SubmissionStatus>('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const uid = user?.uid;

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (focusedSubmissionId) {
      setSelectedId(focusedSubmissionId);
      onClearFocusedSubmission?.();
    }
  }, [focusedSubmissionId, onClearFocusedSubmission]);

  useEffect(() => {
    if (!authReady || !uid) return;
    setLoading(true);
    const q = query(
      collection(db, 'submissions'),
      where('authorId', '==', uid),
      limit(50)
    );

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const loaded: Submission[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Submission, 'id'>),
        }));
        loaded.sort((a, b) => {
          const ta = a.createdAt?.toMillis?.() ?? 0;
          const tb = b.createdAt?.toMillis?.() ?? 0;
          return tb - ta;
        });
        setItems(loaded);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'submissions');
      }
    );

    return unsubscribe;
  }, [authReady, uid]);

  const filteredItems = useMemo(() => {
    const qLower = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== 'Semua' && item.status !== statusFilter) return false;
      if (qLower) {
        const normalizedTarget = normalizeTargetLeadership(item.targetLeadership);
        const hay = `${item.ticketCode} ${item.title ?? ''} ${item.description} ${item.category} ${normalizedTarget} ${item.handledByRole}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });
  }, [items, searchQuery, statusFilter]);

  const selectedSubmission = useMemo(
    () => items.find((i) => i.id === selectedId) || null,
    [items, selectedId]
  );

  const notificationSummary = useMemo(() => {
    const pending: Array<{ item: Submission; sla: ReturnType<typeof getSubmissionSlaInfo> }> = [];
    const responded: Submission[] = [];
    let overdueCount = 0;

    for (const item of items) {
      if (item.hasOfficialResponse) {
        responded.push(item);
      }
      const sla = getSubmissionSlaInfo(item, nowMs);
      if (sla.needsFollowUp) {
        pending.push({ item, sla });
        if (sla.isOverdue) overdueCount += 1;
      }
    }

    pending.sort((a, b) => a.sla.remainingMs - b.sla.remainingMs);
    return { pending, responded, overdueCount };
  }, [items, nowMs]);

  if (selectedSubmission) {
    return (
      <SubmissionDetailPanel
        submission={selectedSubmission}
        mode="employee"
        onBack={() => setSelectedId(null)}
        onUpdated={() => {}}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
            Riwayat Penyampaian Saya
          </h1>
          <p className="text-sm text-slate-600">
            Daftar keluhan maupun saran &amp; masukan yang Anda kirimkan. Laporan pegawai lain tidak
            ditampilkan demi menjaga kerahasiaan.
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateNew}
          className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0B2B5C] rounded-lg hover:bg-[#092249] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Sampaikan Baru
        </button>
      </div>

      {!loading && (notificationSummary.pending.length > 0 || notificationSummary.responded.length > 0) && (
        <div
          className={`rounded-xl border p-4 space-y-3 ${
            notificationSummary.overdueCount > 0
              ? 'bg-red-50/80 border-red-200'
              : notificationSummary.pending.length > 0
                ? 'bg-amber-50/80 border-amber-200'
                : 'bg-emerald-50/80 border-emerald-200'
          }`}
        >
          <div className="flex items-start gap-3">
            <div
              className={`p-2 rounded-lg shrink-0 ${
                notificationSummary.overdueCount > 0
                  ? 'bg-red-100 text-red-700'
                  : notificationSummary.pending.length > 0
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              {notificationSummary.overdueCount > 0 ? (
                <AlertTriangle className="w-4 h-4" />
              ) : notificationSummary.pending.length > 0 ? (
                <Bell className="w-4 h-4" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
            </div>
            <div className="space-y-1 text-xs">
              <div className="font-semibold text-slate-900">
                Notifikasi Tanggapan & Batas Tindak Lanjut (Paling Lambat {RESPONSE_SLA_DAYS} Hari)
              </div>
              <p className="text-slate-700 leading-relaxed">
                {notificationSummary.responded.length > 0 && (
                  <>
                    <strong>{notificationSummary.responded.length} laporan</strong> telah menerima
                    tanggapan resmi pimpinan.{' '}
                  </>
                )}
                {notificationSummary.pending.length > 0 && (
                  <>
                    <strong>{notificationSummary.pending.length} laporan</strong> sedang menunggu
                    tindak lanjut pimpinan/bidang tujuan dengan batas waktu{' '}
                    <strong>paling lambat {RESPONSE_SLA_DAYS} hari</strong>
                    {notificationSummary.overdueCount > 0
                      ? ` (${notificationSummary.overdueCount} melewati batas ${RESPONSE_SLA_DAYS} hari)`
                      : ''}
                    .
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {notificationSummary.responded.slice(0, 2).map((item) => (
              <button
                key={`resp-${item.id}`}
                type="button"
                onClick={() => setSelectedId(item.id)}
                className="w-full sm:w-auto min-h-[40px] inline-flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 text-xs bg-white border border-emerald-200 hover:border-[#0B2B5C] rounded-lg text-left transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span className="font-mono font-semibold text-[#0B2B5C]">{item.ticketCode}</span>
                <span className="text-slate-700 truncate max-w-[200px] sm:max-w-[180px]">
                  {getSubmissionExcerpt(item, 60)}
                </span>
                <span className="font-medium text-emerald-700 shrink-0">· Ada Tanggapan</span>
              </button>
            ))}
            {notificationSummary.pending.slice(0, 3).map(({ item, sla }) => (
              <button
                key={`sla-${item.id}`}
                type="button"
                onClick={() => setSelectedId(item.id)}
                className="w-full sm:w-auto min-h-[40px] inline-flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 text-xs bg-white border border-slate-200 hover:border-[#0B2B5C] rounded-lg text-left transition-colors cursor-pointer"
              >
                <span className="font-mono font-semibold text-[#0B2B5C]">{item.ticketCode}</span>
                <span className="text-slate-700 truncate max-w-[200px] sm:max-w-[180px]">
                  {getSubmissionExcerpt(item, 60)}
                </span>
                <span
                  className={`font-medium shrink-0 ${
                    sla.isOverdue
                      ? 'text-red-700'
                      : sla.isDueSoon
                        ? 'text-amber-800'
                        : 'text-slate-600'
                  }`}
                >
                  · {sla.shortLabel}
                  {sla.deadlineDate ? ` (${formatIndonesianDateTime(sla.deadlineDate)})` : ''}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Filters Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(['Semua', ...SUBMISSION_STATUSES] as const).map((st) => {
            const active = statusFilter === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white text-[#0B2B5C] shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st}
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nomor tiket atau uraian..."
            className="w-full min-h-[44px] pl-9 pr-3.5 py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
          />
        </div>
      </div>

      {/* List / Table */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="p-5 animate-pulse flex items-center justify-between gap-4">
              <div className="space-y-2 w-2/3">
                <div className="h-3 bg-slate-200 rounded w-1/3" />
                <div className="h-4 bg-slate-200 rounded w-3/4" />
              </div>
              <div className="h-4 bg-slate-200 rounded w-24" />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-4">
          <div className="w-11 h-11 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <FileText className="w-5 h-5" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Belum Ada Penyampaian Tersimpan
            </h2>
            <p className="text-sm text-slate-600">
              Anda belum pernah mengirimkan keluhan maupun saran &amp; masukan kepada pimpinan Kanwil
              DJPb Riau.
            </p>
          </div>
          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0B2B5C] rounded-lg hover:bg-[#092249] transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Buat Penyampaian Pertama
          </button>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
          Tidak ditemukan laporan yang sesuai dengan filter atau pencarian Anda.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Mobile Card List (Handphone) */}
          <div className="md:hidden divide-y divide-slate-200">
            {filteredItems.map((item) => {
              const sla = getSubmissionSlaInfo(item, nowMs);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className="w-full p-4 text-left hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-semibold text-[#0B2B5C] tabular-nums">
                      {item.ticketCode}
                    </span>
                    <span className="font-mono text-slate-500 tabular-nums">
                      {formatShortDate(item.createdAt)}
                    </span>
                  </div>

                  <div className="font-medium text-sm text-slate-900 line-clamp-2 leading-snug">
                    {getSubmissionExcerpt(item, 140)}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                    <TypeText type={item.type} />
                    <span aria-hidden="true">·</span>
                    <span>{item.category}</span>
                    <span aria-hidden="true">·</span>
                    <PriorityText priority={item.priority} />
                  </div>

                  <div className="text-xs text-slate-700">
                    <span className="text-slate-500">Tujuan: </span>
                    <span className="font-medium text-slate-900">
                      {normalizeTargetLeadership(item.targetLeadership)}
                    </span>
                    {item.handledByRole !== 'Belum Ditentukan' && (
                      <span className="text-slate-500"> · Penangan: {item.handledByRole}</span>
                    )}
                  </div>

                  <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                    <StatusLabel status={item.status} />
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      {item.hasOfficialResponse && (
                        <span className="font-semibold text-[#0B2B5C]">Ada Tanggapan Resmi</span>
                      )}
                      {sla.needsFollowUp && (
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            sla.isOverdue
                              ? 'text-red-700'
                              : sla.isDueSoon
                                ? 'text-amber-800'
                                : 'text-slate-500'
                          }`}
                        >
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>{sla.shortLabel}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Desktop Table (PC) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">Tiket &amp; Tanggal</th>
                  <th className="py-3 px-4">Uraian &amp; Kategori</th>
                  <th className="py-3 px-4 whitespace-nowrap">Ditujukan Kepada</th>
                  <th className="py-3 px-4 whitespace-nowrap">Urgensi</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredItems.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => setSelectedId(item.id)}
                    className="hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 px-4 align-top whitespace-nowrap">
                      <div className="font-mono text-xs font-semibold text-[#0B2B5C] tabular-nums">
                        {item.ticketCode}
                      </div>
                      <div className="font-mono text-xs text-slate-500 tabular-nums mt-0.5">
                        {formatShortDate(item.createdAt)}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top min-w-[260px]">
                      <div className="font-medium text-slate-900 line-clamp-2 leading-snug">
                        {getSubmissionExcerpt(item, 140)}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2">
                        <TypeText type={item.type} />
                        <span aria-hidden="true">·</span>
                        <span>{item.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-slate-600">
                          {item.isAnonymous ? (
                            <>
                              <EyeOff className="w-3 h-3 text-slate-400" />
                              Anonim
                            </>
                          ) : (
                            <>
                              <User className="w-3 h-3 text-slate-400" />
                              {item.senderDisplayName}
                            </>
                          )}
                        </span>
                        {item.hasOfficialResponse && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-[#0B2B5C]">Ada Tanggapan Resmi</span>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top whitespace-nowrap text-xs text-slate-700">
                      <div className="font-medium text-slate-900">
                        {normalizeTargetLeadership(item.targetLeadership)}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {item.handledByRole === 'Belum Ditentukan'
                          ? 'Terkirim ke tujuan · Menunggu telaah'
                          : `Penangan: ${item.handledByRole}`}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top whitespace-nowrap">
                      <PriorityText priority={item.priority} />
                    </td>
                    <td className="py-3.5 px-4 align-top whitespace-nowrap">
                      <StatusLabel status={item.status} />
                      {(() => {
                        const sla = getSubmissionSlaInfo(item, nowMs);
                        if (!sla.needsFollowUp) return null;
                        return (
                          <div
                            className={`mt-1 inline-flex items-center gap-1 text-[11px] font-medium ${
                              sla.isOverdue
                                ? 'text-red-700'
                                : sla.isDueSoon
                                  ? 'text-amber-800'
                                  : 'text-slate-500'
                            }`}
                          >
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>{sla.shortLabel}</span>
                          </div>
                        );
                      })()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

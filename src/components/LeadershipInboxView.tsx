import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  ChevronRight,
  EyeOff,
  Inbox,
  Lock,
  MessageSquarePlus,
  Search,
} from 'lucide-react';
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { useAuth } from '@/src/contexts/AuthContext';
import { db, handleFirestoreError, OperationType } from '@/src/lib/firebase';
import {
  PRIORITY_LEVELS,
  SUBMISSION_STATUSES,
  SUBMISSION_TYPES,
  SUBMISSION_TYPE_LABELS,
  TARGET_LEADERSHIP_OPTIONS,
  formatShortDate,
  type PriorityLevel,
  type Submission,
  type SubmissionStatus,
  type SubmissionType,
  type TargetLeadership,
} from '@/src/lib/schema';
import { PriorityText, StatusLabel, TypeText } from '@/src/components/StatusText';
import { SubmissionDetailPanel } from '@/src/components/SubmissionDetailPanel';

interface LeadershipInboxViewProps {
  onOpenKepalaKanwilResponses?: () => void;
}

export function LeadershipInboxView({
  onOpenKepalaKanwilResponses,
}: LeadershipInboxViewProps) {
  const {
    authReady,
    user,
    isAuthorizedReviewer,
    isFullSubmissionReader,
    isUnitReviewer,
    reviewerUnitLabel,
    reviewerRoleLabel,
  } = useAuth();
  const [items, setItems] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);

  const [typeFilter, setTypeFilter] = useState<'semua' | SubmissionType>('semua');
  const [statusFilter, setStatusFilter] = useState<'Semua' | SubmissionStatus>('Semua');
  const [priorityFilter, setPriorityFilter] = useState<'Semua' | PriorityLevel>('Semua');
  const [unitFilter, setUnitFilter] = useState<'Semua' | TargetLeadership>('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady || !user || !isAuthorizedReviewer) return;
    setLoading(true);

    // Kepala Kanwil & Admin read ALL submissions
    if (isFullSubmissionReader) {
      const q = query(collection(db, 'submissions'), orderBy('createdAt', 'desc'), limit(100));
      const unsubscribe = onSnapshot(
        q,
        (snap) => {
          const loaded: Submission[] = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Submission, 'id'>),
          }));
          setItems(loaded);
          setLoading(false);
        },
        (err) => {
          setLoading(false);
          handleFirestoreError(err, OperationType.LIST, 'submissions');
        }
      );
      return unsubscribe;
    }

    // Bidang / Bagian ONLY read submissions targeted or dispositioned to their unit
    if (isUnitReviewer && reviewerUnitLabel) {
      let targetDocs: Submission[] = [];
      let handledDocs: Submission[] = [];
      let targetReady = false;
      let handledReady = false;

      const mergeAndSet = () => {
        const mergedMap = new Map<string, Submission>();
        for (const docItem of targetDocs) {
          mergedMap.set(docItem.id, docItem);
        }
        for (const docItem of handledDocs) {
          mergedMap.set(docItem.id, docItem);
        }
        const sorted = Array.from(mergedMap.values()).sort((a, b) => {
          const ta = a.createdAt?.toMillis?.() ?? 0;
          const tb = b.createdAt?.toMillis?.() ?? 0;
          return tb - ta;
        });
        setItems(sorted);
        if (targetReady && handledReady) {
          setLoading(false);
        }
      };

      const targetQ = query(
        collection(db, 'submissions'),
        where('targetLeadership', '==', reviewerUnitLabel),
        limit(50)
      );
      const handledQ = query(
        collection(db, 'submissions'),
        where('handledByRole', '==', reviewerUnitLabel),
        limit(50)
      );

      const unsubTarget = onSnapshot(
        targetQ,
        (snap) => {
          targetDocs = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Submission, 'id'>),
          }));
          targetReady = true;
          mergeAndSet();
        },
        (err) => {
          setLoading(false);
          handleFirestoreError(err, OperationType.LIST, 'submissions(targetLeadership)');
        }
      );

      const unsubHandled = onSnapshot(
        handledQ,
        (snap) => {
          handledDocs = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Submission, 'id'>),
          }));
          handledReady = true;
          mergeAndSet();
        },
        (err) => {
          setLoading(false);
          handleFirestoreError(err, OperationType.LIST, 'submissions(handledByRole)');
        }
      );

      return () => {
        unsubTarget();
        unsubHandled();
      };
    }

    setItems([]);
    setLoading(false);
  }, [
    authReady,
    isAuthorizedReviewer,
    isFullSubmissionReader,
    isUnitReviewer,
    reviewerUnitLabel,
    user,
  ]);

  const analytics = useMemo(() => {
    let waiting = 0;
    let inProgress = 0;
    let done = 0;
    let urgentWaiting = 0;

    const byType: Record<SubmissionType, number> = {
      keluhan: 0,
      saran: 0,
      masukan: 0,
    };

    const byTarget: Record<TargetLeadership, number> = {
      'Kepala Kanwil': 0,
      'Bidang SKKI': 0,
      'Bagian Umum': 0,
      'Bidang PPA I': 0,
      'Bidang PPA II': 0,
      'Bidang PAPK': 0,
    };

    const recentByType: Record<SubmissionType, Submission[]> = {
      keluhan: [],
      saran: [],
      masukan: [],
    };

    for (const item of items) {
      byType[item.type] = (byType[item.type] || 0) + 1;
      if (recentByType[item.type].length < 3) {
        recentByType[item.type].push(item);
      }
      if (item.targetLeadership in byTarget) {
        byTarget[item.targetLeadership] += 1;
      }
      if (item.status === 'Menunggu Telaah') {
        waiting += 1;
        if (item.priority === 'Mendesak') urgentWaiting += 1;
      } else if (item.status === 'Selesai') {
        done += 1;
      } else {
        inProgress += 1;
      }
    }

    const completionRate = items.length > 0 ? Math.round((done / items.length) * 100) : 0;

    return {
      total: items.length,
      waiting,
      inProgress,
      done,
      urgentWaiting,
      completionRate,
      byType,
      byTarget,
      recentByType,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    const qLower = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (typeFilter !== 'semua' && item.type !== typeFilter) return false;
      if (statusFilter !== 'Semua' && item.status !== statusFilter) return false;
      if (priorityFilter !== 'Semua' && item.priority !== priorityFilter) return false;
      if (isFullSubmissionReader && unitFilter !== 'Semua') {
        const matchesHandled = item.handledByRole === unitFilter;
        const matchesTarget = item.targetLeadership === unitFilter;
        if (!matchesHandled && !matchesTarget) return false;
      }
      if (qLower) {
        const hay = `${item.ticketCode} ${item.title} ${item.description} ${item.senderDisplayName} ${item.senderUnit} ${item.category}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });
  }, [
    isFullSubmissionReader,
    items,
    priorityFilter,
    searchQuery,
    statusFilter,
    typeFilter,
    unitFilter,
  ]);

  const selectedSubmission = useMemo(
    () => items.find((i) => i.id === selectedId) || null,
    [items, selectedId]
  );

  if (!isAuthorizedReviewer) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-xl mx-auto space-y-3">
        <Lock className="w-8 h-8 text-slate-400 mx-auto" />
        <h2 className="font-display text-lg font-semibold text-slate-900">Akses Dibatasi</h2>
        <p className="text-sm text-slate-600">
          Dashboard penelaahan hanya dapat dibuka oleh Kepala Kanwil, Admin, serta Bidang atau
          Bagian terkait sesuai tujuan laporan pegawai.
        </p>
      </div>
    );
  }

  if (selectedSubmission) {
    return (
      <SubmissionDetailPanel
        submission={selectedSubmission}
        mode="leadership"
        onBack={() => setSelectedId(null)}
        onUpdated={() => {}}
      />
    );
  }

  const hasActiveFilter =
    typeFilter !== 'semua' ||
    statusFilter !== 'Semua' ||
    priorityFilter !== 'Semua' ||
    unitFilter !== 'Semua' ||
    searchQuery.trim().length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="text-xs font-medium text-[#0B2B5C] flex items-center gap-1.5">
            <BarChart3 className="w-3.5 h-3.5" />
            <span>
              {isFullSubmissionReader
                ? `Dashboard Pimpinan & Admin · Peran Aktif: ${reviewerRoleLabel}`
                : `Dashboard Unit (${reviewerUnitLabel}) · Hanya Laporan Sesuai Pilihan Pegawai`}
            </span>
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {isFullSubmissionReader
              ? 'Dashboard Keluhan, Saran & Masukan'
              : `Dashboard Aspirasi ${reviewerUnitLabel}`}
          </h1>
          <p className="text-sm text-slate-600">
            {isFullSubmissionReader
              ? 'Kepala Kanwil dan Admin dapat memantau seluruh keluhan, saran, dan masukan pegawai, melakukan disposisi unit, serta mengirim tanggapan resmi.'
              : `Menampilkan khusus keluhan, saran, dan masukan yang ditujukan atau didisposisikan pegawai kepada ${reviewerUnitLabel}.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isFullSubmissionReader && onOpenKepalaKanwilResponses && (
            <button
              type="button"
              onClick={onOpenKepalaKanwilResponses}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B2B5C] rounded-lg hover:bg-[#092249] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              Tanggapan Resmi Kepala Kanwil
            </button>
          )}
          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setTypeFilter('semua');
                setStatusFilter('Semua');
                setPriorityFilter('Semua');
                setUnitFilter('Semua');
                setSearchQuery('');
              }}
              className="px-3.5 py-2 text-xs font-medium text-[#0B2B5C] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Reset Filter Dashboard
            </button>
          )}
        </div>
      </div>

      {/* 4-Column Executive KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <div className="text-xs font-medium text-slate-500">Total Aspirasi Masuk</div>
          <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {analytics.total}
          </div>
          <div className="text-[11px] text-slate-400">
            Keluhan: {analytics.byType.keluhan} · Saran: {analytics.byType.saran} · Masukan:{' '}
            {analytics.byType.masukan}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <div className="text-xs font-medium text-slate-500">Menunggu Telaah</div>
          <div className="font-mono text-2xl font-semibold text-amber-800 tabular-nums">
            {analytics.waiting}
          </div>
          <div className="text-[11px] text-slate-400">
            {analytics.urgentWaiting > 0
              ? `${analytics.urgentWaiting} berstatus Mendesak`
              : 'Belum ada urgensi Mendesak menunggu'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <div className="text-xs font-medium text-slate-500">Proses & Tindak Lanjut</div>
          <div className="font-mono text-2xl font-semibold text-[#0B2B5C] tabular-nums">
            {analytics.inProgress}
          </div>
          <div className="text-[11px] text-slate-400">Sedang ditangani unit terkait</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <div className="text-xs font-medium text-slate-500">Selesai Ditangani</div>
          <div className="font-mono text-2xl font-semibold text-emerald-800 tabular-nums">
            {analytics.done}
          </div>
          <div className="text-[11px] text-slate-400 font-mono tabular-nums">
            Tingkat penyelesaian {analytics.completionRate}%
          </div>
        </div>
      </div>

      {/* Interactive 3-Column Stream Preview: Keluhan, Saran & Masukan */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {SUBMISSION_TYPES.map((t) => {
          const list = analytics.recentByType[t];
          const count = analytics.byType[t];
          const isSelectedType = typeFilter === t;
          const accentBar =
            t === 'keluhan'
              ? 'bg-red-700'
              : t === 'saran'
                ? 'bg-[#0B2B5C]'
                : 'bg-emerald-700';

          return (
            <div
              key={t}
              className={`bg-white border rounded-xl p-5 flex flex-col justify-between space-y-3 transition-colors ${
                isSelectedType ? 'border-[#0B2B5C]' : 'border-slate-200'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${accentBar}`} />
                    <h2 className="font-display text-sm font-semibold text-slate-900">
                      {SUBMISSION_TYPE_LABELS[t]} Terbaru
                    </h2>
                  </div>
                  <span className="font-mono text-sm font-semibold text-slate-700 tabular-nums">
                    {count}
                  </span>
                </div>

                {loading ? (
                  <div className="py-4 text-xs text-slate-400">Memuat data...</div>
                ) : list.length === 0 ? (
                  <div className="py-4 text-xs text-slate-400 flex items-center gap-2">
                    <MessageSquarePlus className="w-3.5 h-3.5" />
                    <span>Belum ada {SUBMISSION_TYPE_LABELS[t].toLowerCase()} masuk.</span>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {list.map((entry) => (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => setSelectedId(entry.id)}
                        className="w-full py-2.5 first:pt-0 last:pb-0 text-left hover:bg-slate-50/70 rounded transition-colors cursor-pointer group"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-slate-900 line-clamp-1 group-hover:text-[#0B2B5C]">
                            {entry.title}
                          </span>
                          <ChevronRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-[#0B2B5C] shrink-0" />
                        </div>
                        <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span className="truncate">
                            {entry.senderDisplayName} · {entry.targetLeadership}
                          </span>
                          <span className="font-mono tabular-nums shrink-0">
                            {formatShortDate(entry.createdAt)}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setTypeFilter(isSelectedType ? 'semua' : t)}
                className="pt-2 border-t border-slate-100 text-left text-xs font-medium text-[#0B2B5C] hover:underline cursor-pointer"
              >
                {isSelectedType
                  ? `Tampilkan Semua Jenis`
                  : `Lihat Semua ${SUBMISSION_TYPE_LABELS[t]} (${count})`}
              </button>
            </div>
          );
        })}
      </div>

      {/* Distribution by Target Unit (Visible for Kepala Kanwil & Admin) */}
      {isFullSubmissionReader && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Sebaran Keluhan, Saran & Masukan per Tujuan Unit
            </h2>
            <span className="text-[11px] text-slate-400">Klik unit untuk menyaring tabel</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {TARGET_LEADERSHIP_OPTIONS.map((unitName) => {
              const count = analytics.byTarget[unitName];
              const isActive = unitFilter === unitName;
              return (
                <button
                  key={unitName}
                  type="button"
                  onClick={() => setUnitFilter(isActive ? 'Semua' : unitName)}
                  className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                    isActive
                      ? 'border-[#0B2B5C] bg-slate-50'
                      : 'border-slate-200 hover:bg-slate-50/70'
                  }`}
                >
                  <div className="text-xs font-medium text-slate-700 truncate">{unitName}</div>
                  <div className="font-mono text-lg font-semibold text-[#0B2B5C] tabular-nums mt-1">
                    {count}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Filter Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['semua', ...SUBMISSION_TYPES] as const).map((t) => {
                const active = typeFilter === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTypeFilter(t)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-white text-[#0B2B5C] shadow-sm font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t === 'semua'
                      ? `Semua (${analytics.total})`
                      : `${SUBMISSION_TYPE_LABELS[t]} (${analytics.byType[t]})`}
                  </button>
                );
              })}
            </div>

            <select
              aria-label="Filter Status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'Semua' | SubmissionStatus)}
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800"
            >
              <option value="Semua">Semua Status</option>
              {SUBMISSION_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter Urgensi"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'Semua' | PriorityLevel)}
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800"
            >
              <option value="Semua">Semua Urgensi</option>
              {PRIORITY_LEVELS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            {isFullSubmissionReader && (
              <select
                aria-label="Filter Unit Tujuan"
                value={unitFilter}
                onChange={(e) => setUnitFilter(e.target.value as 'Semua' | TargetLeadership)}
                className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800"
              >
                <option value="Semua">Semua Tujuan / Bidang</option>
                {TARGET_LEADERSHIP_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari tiket, judul, isi, pelapor..."
              className="w-full pl-9 pr-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {[1, 2, 3, 4].map((idx) => (
            <div key={idx} className="p-5 animate-pulse flex items-center justify-between gap-4">
              <div className="space-y-2 w-2/3">
                <div className="h-3 bg-slate-200 rounded w-1/4" />
                <div className="h-4 bg-slate-200 rounded w-3/4" />
              </div>
              <div className="h-4 bg-slate-200 rounded w-24" />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
          <div className="w-11 h-11 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <Inbox className="w-5 h-5" />
          </div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            {isFullSubmissionReader
              ? 'Belum Ada Keluhan, Saran, atau Masukan'
              : `Belum Ada Laporan untuk ${reviewerUnitLabel}`}
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            {isFullSubmissionReader
              ? 'Saat pegawai mengirim keluhan, saran, atau masukan, seluruh data akan tampil langsung di dashboard ini.'
              : `Belum ada keluhan atau masukan pegawai yang ditujukan kepada ${reviewerUnitLabel}.`}
          </p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
          Tidak ada data yang cocok dengan filter yang dipilih.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">Tiket & Tanggal</th>
                  <th className="py-3 px-4">Keluhan / Saran / Masukan</th>
                  <th className="py-3 px-4 whitespace-nowrap">Tujuan & Disposisi</th>
                  <th className="py-3 px-4 whitespace-nowrap">Urgensi</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Aksi</th>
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
                    <td className="py-3.5 px-4 align-top min-w-[280px]">
                      <div className="font-medium text-slate-900 line-clamp-1">{item.title}</div>
                      <p className="text-xs text-slate-500 line-clamp-1 mt-0.5">
                        {item.description}
                      </p>
                      <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-2">
                        <TypeText type={item.type} />
                        <span aria-hidden="true">·</span>
                        <span>{item.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-slate-700">
                          {item.isAnonymous && <EyeOff className="w-3 h-3 text-slate-400" />}
                          {item.senderDisplayName} ({item.senderUnit})
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top whitespace-nowrap text-xs text-slate-700">
                      <div className="font-medium text-slate-800">{item.targetLeadership}</div>
                      <div className="text-slate-400 mt-0.5 truncate max-w-[180px]">
                        Penangan: {item.handledByRole}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top whitespace-nowrap">
                      <PriorityText priority={item.priority} />
                    </td>
                    <td className="py-3.5 px-4 align-top whitespace-nowrap">
                      <StatusLabel status={item.status} />
                      <div
                        className={`text-[11px] mt-1 font-medium ${
                          item.hasOfficialResponse ? 'text-emerald-700' : 'text-amber-800'
                        }`}
                      >
                        {item.hasOfficialResponse ? 'Sudah Ditanggapi Resmi' : 'Belum Ditanggapi'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedId(item.id);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0B2B5C] bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                      >
                        Tanggapi Resmi
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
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

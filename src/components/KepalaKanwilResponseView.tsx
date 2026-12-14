import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  CheckCircle2,
  Clock,
  EyeOff,
  Inbox,
  Lock,
  MessageSquare,
  Pencil,
  Search,
  Send,
  User,
} from 'lucide-react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  doc,
  writeBatch,
} from 'firebase/firestore';
import { useAuth } from '@/src/contexts/AuthContext';
import { db, handleFirestoreError, OperationType } from '@/src/lib/firebase';
import {
  FIELD_LIMITS,
  HANDLED_BY_ROLE_GROUPS,
  RESPONSE_SLA_DAYS,
  SUBMISSION_STATUSES,
  SUBMISSION_TYPES,
  SUBMISSION_TYPE_LABELS,
  UNCERTAIN_TARGET_LEADERSHIP,
  formatIndonesianDate,
  formatIndonesianDateTime,
  formatShortDate,
  generateSafeId,
  getSubmissionExcerpt,
  getSubmissionSlaInfo,
  normalizeSubmissionType,
  normalizeTargetLeadership,
  targetLeadershipToHandledByRole,
  type HandledByRole,
  type ResponseVisibility,
  type Submission,
  type SubmissionResponse,
  type SubmissionStatus,
  type SubmissionType,
} from '@/src/lib/schema';
import { PriorityText, StatusLabel, TypeText } from '@/src/components/StatusText';

type ResponseFilter = 'semua' | 'belum' | 'sudah';

interface KepalaKanwilResponseViewProps {
  focusedSubmissionId?: string | null;
  onClearFocusedSubmission?: () => void;
}

export function KepalaKanwilResponseView({
  focusedSubmissionId,
  onClearFocusedSubmission,
}: KepalaKanwilResponseViewProps = {}) {
  const {
    authReady,
    user,
    profile,
    isAuthorizedReviewer,
    isFullSubmissionReader,
    reviewerRoleLabel,
  } = useAuth();

  const [allSubmissions, setAllSubmissions] = useState<Submission[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  const [targetScope, setTargetScope] = useState<'kakanwil' | 'semua'>('kakanwil');
  const [responseFilter, setResponseFilter] = useState<ResponseFilter>('semua');
  const [typeFilter, setTypeFilter] = useState<'semua' | SubmissionType>('semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (focusedSubmissionId) {
      setTargetScope('semua');
      setResponseFilter('semua');
      setTypeFilter('semua');
      setSearchQuery('');
      setSelectedId(focusedSubmissionId);
      setMobileShowDetail(true);
      onClearFocusedSubmission?.();
    }
  }, [focusedSubmissionId, onClearFocusedSubmission]);

  // Thread & compose state for selected submission
  const [responses, setResponses] = useState<SubmissionResponse[]>([]);
  const [loadingResponses, setLoadingResponses] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyVisibility, setReplyVisibility] = useState<ResponseVisibility>('author');
  const [nextStatus, setNextStatus] = useState<SubmissionStatus>('Dalam Proses');
  const [nextHandler, setNextHandler] = useState<HandledByRole>('Kepala Kanwil');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sendSuccess, setSendSuccess] = useState<string | null>(null);

  // Edit response state
  const [editingRespId, setEditingRespId] = useState<string | null>(null);
  const [editRespText, setEditRespText] = useState('');
  const [editRespVisibility, setEditRespVisibility] = useState<ResponseVisibility>('author');
  const [savingEditResp, setSavingEditResp] = useState(false);
  const [editRespError, setEditRespError] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady || !user || !isFullSubmissionReader) return;
    setLoadingList(true);

    const q = query(collection(db, 'submissions'), orderBy('createdAt', 'desc'), limit(150));
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const loaded: Submission[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Submission, 'id'>),
        }));
        setAllSubmissions(loaded);
        setLoadingList(false);
      },
      (err) => {
        setLoadingList(false);
        handleFirestoreError(err, OperationType.LIST, 'submissions');
      }
    );

    return unsubscribe;
  }, [authReady, isFullSubmissionReader, user]);

  // Filter aspirations addressed to Kepala Kanwil / Tidak yakin (default) or all units
  const kepalaKanwilOnlyCount = useMemo(
    () =>
      allSubmissions.filter(
        (item) =>
          item.targetLeadership === 'Kepala Kanwil' ||
          item.targetLeadership === UNCERTAIN_TARGET_LEADERSHIP ||
          item.handledByRole === 'Kepala Kanwil'
      ).length,
    [allSubmissions]
  );

  const scopedItems = useMemo(() => {
    if (targetScope === 'semua') return allSubmissions;
    return allSubmissions.filter(
      (item) =>
        item.targetLeadership === 'Kepala Kanwil' ||
        item.targetLeadership === UNCERTAIN_TARGET_LEADERSHIP ||
        item.handledByRole === 'Kepala Kanwil'
    );
  }, [allSubmissions, targetScope]);

  const stats = useMemo(() => {
    let pendingResponse = 0;
    let responded = 0;
    let keluhan = 0;
    let saranMasukan = 0;

    for (const item of scopedItems) {
      if (item.hasOfficialResponse) {
        responded += 1;
      } else {
        pendingResponse += 1;
      }
      if (normalizeSubmissionType(item.type) === 'keluhan') {
        keluhan += 1;
      } else {
        saranMasukan += 1;
      }
    }

    return {
      total: scopedItems.length,
      pendingResponse,
      responded,
      keluhan,
      saranMasukan,
    };
  }, [scopedItems]);

  const slaAlerts = useMemo(() => {
    const pending: Array<{ item: Submission; sla: ReturnType<typeof getSubmissionSlaInfo> }> = [];
    let overdueCount = 0;
    let dueSoonCount = 0;

    for (const item of scopedItems) {
      const sla = getSubmissionSlaInfo(item, nowMs);
      if (sla.needsFollowUp) {
        pending.push({ item, sla });
        if (sla.isOverdue) overdueCount += 1;
        else if (sla.isDueSoon) dueSoonCount += 1;
      }
    }
    pending.sort((a, b) => a.sla.remainingMs - b.sla.remainingMs);
    return { pending, overdueCount, dueSoonCount };
  }, [nowMs, scopedItems]);

  const filteredItems = useMemo(() => {
    const qLower = searchQuery.trim().toLowerCase();
    return scopedItems.filter((item) => {
      if (responseFilter === 'belum' && item.hasOfficialResponse) return false;
      if (responseFilter === 'sudah' && !item.hasOfficialResponse) return false;
      if (typeFilter !== 'semua' && normalizeSubmissionType(item.type) !== typeFilter) return false;
      if (qLower) {
        const normalizedTarget = normalizeTargetLeadership(item.targetLeadership);
        const hay = `${item.ticketCode} ${item.title ?? ''} ${item.description} ${item.senderDisplayName} ${item.senderUnit} ${item.category} ${normalizedTarget} ${item.handledByRole}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });
  }, [scopedItems, responseFilter, searchQuery, typeFilter]);

  // Auto-select first matching item if none selected or current selection left the list
  useEffect(() => {
    if (filteredItems.length === 0) {
      if (selectedId !== null) setSelectedId(null);
      return;
    }
    if (!selectedId || !filteredItems.some((item) => item.id === selectedId)) {
      setSelectedId(filteredItems[0].id);
    }
  }, [filteredItems, selectedId]);

  const selectedSubmission = useMemo(
    () => filteredItems.find((item) => item.id === selectedId) || null,
    [filteredItems, selectedId]
  );

  // Clear feedback only when switching to a different submission
  useEffect(() => {
    setSendError(null);
    setSendSuccess(null);
    setReplyText('');
    setEditingRespId(null);
    setEditRespText('');
    setEditRespError(null);
  }, [selectedSubmission?.id]);

  // Sync compose defaults when selected submission status/handler changes
  useEffect(() => {
    if (!selectedSubmission) return;
    setNextStatus(
      selectedSubmission.status === 'Menunggu Telaah'
        ? 'Dalam Proses'
        : selectedSubmission.status
    );
    setNextHandler(
      selectedSubmission.handledByRole === 'Belum Ditentukan'
        ? targetLeadershipToHandledByRole(selectedSubmission.targetLeadership)
        : selectedSubmission.handledByRole
    );
  }, [
    selectedSubmission?.id,
    selectedSubmission?.status,
    selectedSubmission?.handledByRole,
    selectedSubmission?.targetLeadership,
  ]);

  // Load responses for selected submission
  useEffect(() => {
    if (!user || !selectedSubmission) {
      setResponses([]);
      return;
    }

    setLoadingResponses(true);
    const path = `submissions/${selectedSubmission.id}/responses`;
    const q = query(collection(db, 'submissions', selectedSubmission.id, 'responses'), limit(50));

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const loaded: SubmissionResponse[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SubmissionResponse, 'id'>),
        }));
        loaded.sort((a, b) => {
          const ta = a.createdAt?.toMillis?.() ?? 0;
          const tb = b.createdAt?.toMillis?.() ?? 0;
          return ta - tb;
        });
        setResponses(loaded);
        setLoadingResponses(false);
      },
      (err) => {
        setLoadingResponses(false);
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );

    return unsubscribe;
  }, [selectedSubmission?.id, user]);

  if (!isFullSubmissionReader) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-xl mx-auto space-y-3">
        <Lock className="w-8 h-8 text-slate-400 mx-auto" />
        <h2 className="font-display text-lg font-semibold text-slate-900">Akses Dibatasi</h2>
        <p className="text-sm text-slate-600">
          Menu tanggapan resmi Kepala Kanwil hanya dapat diakses oleh Kepala Kanwil dan Admin.
        </p>
      </div>
    );
  }

  const handleSendOfficialResponse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedSubmission) return;
    if (!isFullSubmissionReader || !isAuthorizedReviewer || reviewerRoleLabel === 'Pegawai Pelapor') {
      setSendError('Kewenangan Kepala Kanwil / Admin tidak aktif untuk akun ini.');
      return;
    }

    const trimmed = replyText.trim();
    if (trimmed.length < FIELD_LIMITS.messageMin || trimmed.length > FIELD_LIMITS.messageMax) {
      setSendError(
        `Tanggapan harus antara ${FIELD_LIMITS.messageMin} hingga ${FIELD_LIMITS.messageMax} karakter.`
      );
      return;
    }

    setSending(true);
    setSendError(null);
    setSendSuccess(null);

    const respId = generateSafeId('resp');
    const batch = writeBatch(db);
    const respRef = doc(db, 'submissions', selectedSubmission.id, 'responses', respId);
    const subRef = doc(db, 'submissions', selectedSubmission.id);

    const rawName = (profile?.displayName || user.displayName || reviewerRoleLabel).trim();
    const senderName = (rawName.length >= 2 ? rawName : reviewerRoleLabel).slice(
      0,
      FIELD_LIMITS.displayNameMax
    );

    batch.set(respRef, {
      submissionId: selectedSubmission.id,
      authorId: user.uid,
      senderName,
      senderRoleLabel: reviewerRoleLabel,
      visibility: replyVisibility,
      message: trimmed,
      createdAt: serverTimestamp(),
    });

    batch.update(subRef, {
      status: nextStatus,
      handledByRole: nextHandler,
      handledByName: senderName,
      hasOfficialResponse:
        replyVisibility === 'author' ? true : selectedSubmission.hasOfficialResponse,
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      setReplyText('');
      setSendSuccess(
        replyVisibility === 'author'
          ? 'Tanggapan resmi berhasil dikirim dan langsung dapat dibaca oleh pegawai pelapor.'
          : 'Catatan internal pimpinan berhasil disimpan.'
      );
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `submissions/${selectedSubmission.id}/responses/${respId}`
      );
    } finally {
      setSending(false);
    }
  };

  const canEditResponse = (resp: SubmissionResponse): boolean => {
    return Boolean(
      user &&
        isFullSubmissionReader &&
        isAuthorizedReviewer &&
        reviewerRoleLabel !== 'Pegawai Pelapor' &&
        resp.senderRoleLabel !== 'Pegawai Pelapor'
    );
  };

  const startEditingResponse = (resp: SubmissionResponse) => {
    setEditingRespId(resp.id);
    setEditRespText(resp.message);
    setEditRespVisibility(resp.visibility);
    setEditRespError(null);
    setSendError(null);
    setSendSuccess(null);
  };

  const handleSaveEditedResponse = async (
    e: React.FormEvent,
    resp: SubmissionResponse
  ) => {
    e.preventDefault();
    if (!user || !selectedSubmission || !canEditResponse(resp)) {
      setEditRespError('Anda tidak memiliki kewenangan untuk mengubah tanggapan ini.');
      return;
    }

    const trimmed = editRespText.trim();
    if (trimmed.length < FIELD_LIMITS.messageMin || trimmed.length > FIELD_LIMITS.messageMax) {
      setEditRespError(
        `Tanggapan harus antara ${FIELD_LIMITS.messageMin} hingga ${FIELD_LIMITS.messageMax} karakter.`
      );
      return;
    }

    setSavingEditResp(true);
    setEditRespError(null);
    setSendSuccess(null);

    const batch = writeBatch(db);
    const respRef = doc(db, 'submissions', selectedSubmission.id, 'responses', resp.id);
    const subRef = doc(db, 'submissions', selectedSubmission.id);

    batch.update(respRef, {
      message: trimmed,
      visibility: editRespVisibility,
      updatedAt: serverTimestamp(),
    });

    const nextHasOfficialResponse = responses.some((item) => {
      if (item.senderRoleLabel === 'Pegawai Pelapor') return false;
      const effectiveVisibility = item.id === resp.id ? editRespVisibility : item.visibility;
      return effectiveVisibility === 'author';
    });

    batch.update(subRef, {
      hasOfficialResponse: nextHasOfficialResponse,
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      setEditingRespId(null);
      setEditRespText('');
      setSendSuccess('Tanggapan resmi berhasil diperbarui.');
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `submissions/${selectedSubmission.id}/responses/${resp.id}`
      );
    } finally {
      setSavingEditResp(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-1">
        <div className="text-xs font-medium text-[#0B2B5C] flex items-center gap-1.5">
          <MessageSquare className="w-3.5 h-3.5" />
          <span>Menu Kepala Kanwil · Tanggapan Resmi · Peran: {reviewerRoleLabel}</span>
        </div>
        <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
          Aspirasi & Tanggapan Resmi Kepala Kanwil
        </h1>
        <p className="text-sm text-slate-600">
          Menampilkan keluhan maupun saran &amp; masukan dari pegawai yang ditujukan kepada Kepala
          Kanwil atau memerlukan arahan disposisi untuk ditindaklanjuti paling lambat{' '}
          {RESPONSE_SLA_DAYS} hari.
        </p>
      </div>

      {/* 2-Day SLA Notification Banner */}
      {slaAlerts.pending.length > 0 && (
        <div
          className={`rounded-xl border p-4 space-y-2.5 ${
            slaAlerts.overdueCount > 0
              ? 'bg-red-50/80 border-red-200'
              : 'bg-amber-50/80 border-amber-200'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2.5 text-xs">
              {slaAlerts.overdueCount > 0 ? (
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              ) : (
                <Bell className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              )}
              <div>
                <div
                  className={`font-semibold ${
                    slaAlerts.overdueCount > 0 ? 'text-red-900' : 'text-amber-950'
                  }`}
                >
                  Notifikasi Tindak Lanjut Tanggapan (Maks. {RESPONSE_SLA_DAYS} Hari)
                </div>
                <p className={slaAlerts.overdueCount > 0 ? 'text-red-800' : 'text-amber-900'}>
                  {slaAlerts.pending.length} laporan perlu tanggapan resmi & tindak lanjut paling
                  lambat {RESPONSE_SLA_DAYS} hari
                  {slaAlerts.overdueCount > 0
                    ? ` (${slaAlerts.overdueCount} sudah melewati batas ${RESPONSE_SLA_DAYS} hari)`
                    : ''}
                  .
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setResponseFilter('belum')}
              className="w-full sm:w-auto px-3 py-2 min-h-[40px] text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Fokus Belum Ditanggapi ({stats.pendingResponse})
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {slaAlerts.pending.slice(0, 4).map(({ item, sla }) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSelectedId(item.id);
                  setMobileShowDetail(true);
                }}
                className="w-full sm:w-auto inline-flex flex-wrap items-center justify-between sm:justify-start gap-x-2 gap-y-1 px-3 py-1.5 min-h-[40px] text-xs text-left bg-white border border-slate-200 hover:border-[#0B2B5C] rounded-lg transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <span className="font-mono font-semibold text-[#0B2B5C] shrink-0">
                    {item.ticketCode}
                  </span>
                  <span className="text-slate-700 truncate max-w-[160px] sm:max-w-[180px]">
                    {getSubmissionExcerpt(item, 60)}
                  </span>
                </span>
                <span
                  className={`font-medium shrink-0 ${
                    sla.isOverdue ? 'text-red-700' : 'text-amber-800'
                  }`}
                >
                  · {sla.shortLabel}
                  {sla.deadlineDate ? ` · Batas ${formatIndonesianDateTime(sla.deadlineDate)}` : ''}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 3-Column Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <div className="text-xs font-medium text-slate-500">Total untuk Kepala Kanwil</div>
          <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {stats.total}
          </div>
          <div className="text-[11px] text-slate-400">
            Keluhan: {stats.keluhan} · Saran &amp; Masukan: {stats.saranMasukan}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <div className="text-xs font-medium text-slate-500">Menunggu Tanggapan Resmi</div>
          <div className="font-mono text-2xl font-semibold text-amber-800 tabular-nums">
            {stats.pendingResponse}
          </div>
          <div className="text-[11px] text-slate-400">Belum mendapat balasan resmi ke pelapor</div>
        </div>

        <div className="col-span-2 sm:col-span-1 bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <div className="text-xs font-medium text-slate-500">Sudah Ditanggapi Resmi</div>
          <div className="font-mono text-2xl font-semibold text-emerald-800 tabular-nums">
            {stats.responded}
          </div>
          <div className="text-[11px] text-slate-400">Tanggapan resmi telah dikirim ke pegawai</div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg max-w-full">
            <button
              type="button"
              onClick={() => setTargetScope('kakanwil')}
              className={`px-3 py-1.5 min-h-[38px] text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                targetScope === 'kakanwil'
                  ? 'bg-white text-[#0B2B5C] shadow-sm font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Untuk Kepala Kanwil ({kepalaKanwilOnlyCount})
            </button>
            <button
              type="button"
              onClick={() => setTargetScope('semua')}
              className={`px-3 py-1.5 min-h-[38px] text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                targetScope === 'semua'
                  ? 'bg-white text-[#0B2B5C] shadow-sm font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua Tujuan ({allSubmissions.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg max-w-full">
            {(
              [
                { id: 'semua', label: `Semua (${stats.total})` },
                { id: 'belum', label: `Belum Ditanggapi (${stats.pendingResponse})` },
                { id: 'sudah', label: `Sudah Ditanggapi (${stats.responded})` },
              ] as const
            ).map((tab) => {
              const active = responseFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setResponseFilter(tab.id)}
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

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg max-w-full">
            {(['semua', ...SUBMISSION_TYPES] as const).map((t) => {
              const active = typeFilter === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`px-3 py-1.5 min-h-[38px] text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white text-[#0B2B5C] shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t === 'semua' ? 'Semua Jenis' : SUBMISSION_TYPE_LABELS[t]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari tiket, uraian, pelapor..."
            className="w-full pl-9 pr-3.5 py-2 min-h-[44px] text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
          />
        </div>
      </div>

      {/* Master-Detail Workspace */}
      {loadingList ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          Memuat keluhan maupun saran &amp; masukan untuk Kepala Kanwil...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
          <div className="w-11 h-11 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <Inbox className="w-5 h-5" />
          </div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Tidak Ada Aspirasi untuk Kepala Kanwil
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            {scopedItems.length === 0
              ? 'Belum ada keluhan maupun saran & masukan yang ditujukan kepada Kepala Kanwil.'
              : 'Tidak ada data yang sesuai dengan filter tanggapan atau pencarian saat ini.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Queue */}
          <div
            className={`${
              mobileShowDetail && selectedSubmission ? 'hidden lg:block' : 'block'
            } lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-200`}
          >
            {filteredItems.map((item) => {
              const isSelected = selectedSubmission?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(item.id);
                    setMobileShowDetail(true);
                  }}
                  className={`w-full p-4 text-left transition-colors cursor-pointer space-y-1.5 ${
                    isSelected ? 'bg-slate-50 border-l-4 border-l-[#0B2B5C]' : 'hover:bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono font-semibold text-[#0B2B5C] tabular-nums">
                        {item.ticketCode}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <TypeText type={item.type} />
                    </div>
                    <span className="font-mono text-slate-400 tabular-nums shrink-0">
                      {formatShortDate(item.createdAt)}
                    </span>
                  </div>

                  {item.title?.trim() ? (
                    <>
                      <div className="font-semibold text-sm text-slate-900 line-clamp-1">
                        {item.title}
                      </div>
                      <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">
                        {item.description}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm font-medium text-slate-900 line-clamp-2 leading-relaxed">
                      {item.description}
                    </p>
                  )}

                  <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1 text-slate-600 truncate">
                      {item.isAnonymous ? (
                        <EyeOff className="w-3 h-3 text-slate-400 shrink-0" />
                      ) : (
                        <User className="w-3 h-3 text-slate-400 shrink-0" />
                      )}
                      <span className="truncate">
                        {item.senderDisplayName} · {normalizeTargetLeadership(item.targetLeadership)}
                      </span>
                    </span>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.hasOfficialResponse ? (
                        <span className="text-emerald-700 font-medium">Sudah Ditanggapi</span>
                      ) : (
                        (() => {
                          const sla = getSubmissionSlaInfo(item, nowMs);
                          return (
                            <span
                              className={`inline-flex items-center gap-1 font-medium ${
                                sla.isOverdue ? 'text-red-700' : 'text-amber-800'
                              }`}
                            >
                              <Clock className="w-3 h-3 shrink-0" />
                              {sla.shortLabel}
                            </span>
                          );
                        })()
                      )}
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <StatusLabel status={item.status} />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Official Response Workspace */}
          {selectedSubmission && (
            <div
              className={`${
                mobileShowDetail ? 'block' : 'hidden lg:block'
              } lg:col-span-7 space-y-5`}
            >
              <button
                type="button"
                onClick={() => setMobileShowDetail(false)}
                className="lg:hidden inline-flex items-center gap-2 px-3 py-2 min-h-[44px] text-sm font-semibold text-[#0B2B5C] bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Kembali ke Daftar Antrean
              </button>

              {/* Submission Content Card */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-[#0B2B5C] tabular-nums">
                      {selectedSubmission.ticketCode}
                    </span>
                    <span aria-hidden="true">·</span>
                    <TypeText type={selectedSubmission.type} />
                    <span aria-hidden="true">·</span>
                    <span>{selectedSubmission.category}</span>
                    <span aria-hidden="true">·</span>
                    <PriorityText priority={selectedSubmission.priority} />
                  </div>
                  <StatusLabel status={selectedSubmission.status} />
                </div>

                {selectedSubmission.title?.trim() && (
                  <h2 className="font-display text-lg font-bold text-slate-900 leading-snug">
                    {selectedSubmission.title}
                  </h2>
                )}

                <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedSubmission.isAnonymous ? (
                      <EyeOff className="w-4 h-4 text-slate-400" />
                    ) : (
                      <User className="w-4 h-4 text-slate-400" />
                    )}
                    <span>
                      <strong className="font-medium text-slate-800">
                        {selectedSubmission.senderDisplayName}
                      </strong>{' '}
                      · {selectedSubmission.senderUnit}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span className="font-medium text-[#0B2B5C]">
                      Ditujukan ke: {normalizeTargetLeadership(selectedSubmission.targetLeadership)}
                    </span>
                  </div>
                  <span className="font-mono tabular-nums text-slate-500">
                    {formatIndonesianDate(selectedSubmission.createdAt)}
                  </span>
                </div>

                <div className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap pt-1">
                  {selectedSubmission.description}
                </div>
              </div>

              {/* Official Response History & Composer */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-5">
                <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3.5">
                  <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-[#0B2B5C]" />
                    Tanggapan Resmi Kepala Kanwil
                  </h3>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {responses.length} pesan
                  </span>
                </div>

                {loadingResponses ? (
                  <div className="py-3 text-xs text-slate-500">Memuat riwayat tanggapan...</div>
                ) : responses.length === 0 ? (
                  <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-lg text-xs text-amber-900">
                    Belum ada tanggapan resmi pada laporan ini. Kirim tanggapan resmi melalui form di
                    bawah agar pegawai pelapor segera menerima tindak lanjut.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {responses.map((resp) => {
                      const editable = canEditResponse(resp);
                      const isEditingThis = editingRespId === resp.id;
                      return (
                        <div key={resp.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-slate-900">{resp.senderName}</span>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <span className="font-medium text-[#0B2B5C]">
                                {resp.senderRoleLabel}
                              </span>
                              {resp.visibility === 'internal' && (
                                <>
                                  <span aria-hidden="true" className="text-slate-300">
                                    ·
                                  </span>
                                  <span className="inline-flex items-center gap-1 font-medium text-amber-800">
                                    <Lock className="w-3 h-3" />
                                    Catatan Internal
                                  </span>
                                </>
                              )}
                            </div>
                            <div className="flex items-center gap-2.5">
                              <span className="font-mono text-slate-400 tabular-nums">
                                {formatIndonesianDate(resp.createdAt)}
                                {resp.updatedAt ? ` (Diedit ${formatIndonesianDate(resp.updatedAt)})` : ''}
                              </span>
                              {editable && !isEditingThis && (
                                <button
                                  type="button"
                                  onClick={() => startEditingResponse(resp)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#0B2B5C] bg-slate-100 hover:bg-slate-200 rounded transition-colors cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                  Ubah
                                </button>
                              )}
                            </div>
                          </div>

                          {isEditingThis ? (
                            <form
                              onSubmit={(e) => handleSaveEditedResponse(e, resp)}
                              className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-3"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-medium text-slate-600">
                                  Jenis Pesan:
                                </span>
                                <div className="flex flex-wrap sm:inline-flex gap-1 p-1 bg-slate-200/70 rounded-lg w-full sm:w-auto">
                                  <button
                                    type="button"
                                    onClick={() => setEditRespVisibility('author')}
                                    className={`px-2.5 py-1.5 min-h-[38px] text-xs font-medium rounded-md transition-colors cursor-pointer ${
                                      editRespVisibility === 'author'
                                        ? 'bg-white text-[#0B2B5C] shadow-sm font-semibold'
                                        : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                  >
                                    Tanggapan Resmi (Ke Pelapor)
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditRespVisibility('internal')}
                                    className={`px-2.5 py-1.5 min-h-[38px] text-xs font-medium rounded-md transition-colors cursor-pointer ${
                                      editRespVisibility === 'internal'
                                        ? 'bg-white text-amber-800 shadow-sm font-semibold'
                                        : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                  >
                                    Catatan Internal Pimpinan
                                  </button>
                                </div>
                              </div>

                              <textarea
                                rows={3}
                                maxLength={FIELD_LIMITS.messageMax}
                                value={editRespText}
                                onChange={(e) => setEditRespText(e.target.value)}
                                className="w-full px-3 py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
                              />

                              {editRespError && (
                                <p className="text-xs text-red-700">{editRespError}</p>
                              )}

                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <span className="font-mono text-xs text-slate-400 tabular-nums">
                                  {editRespText.length}/{FIELD_LIMITS.messageMax}
                                </span>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={savingEditResp}
                                    onClick={() => {
                                      setEditingRespId(null);
                                      setEditRespError(null);
                                    }}
                                    className="px-3 py-2 min-h-[40px] text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                                  >
                                    Batal
                                  </button>
                                  <button
                                    type="submit"
                                    disabled={
                                      savingEditResp ||
                                      editRespText.trim().length < FIELD_LIMITS.messageMin
                                    }
                                    className="px-3.5 py-2 min-h-[40px] text-xs font-semibold text-white bg-[#0B2B5C] rounded-lg hover:bg-[#092249] disabled:opacity-50 cursor-pointer"
                                  >
                                    {savingEditResp ? 'Menyimpan...' : 'Simpan Perubahan'}
                                  </button>
                                </div>
                              </div>
                            </form>
                          ) : (
                            <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                              {resp.message}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <form
                  onSubmit={handleSendOfficialResponse}
                  className="pt-4 border-t border-slate-200 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700">Jenis Pesan:</span>
                    <div className="flex flex-wrap sm:inline-flex gap-1 p-1 bg-slate-100 rounded-lg w-full sm:w-auto">
                      <button
                        type="button"
                        onClick={() => setReplyVisibility('author')}
                        className={`px-3 py-1.5 min-h-[38px] text-xs font-medium rounded-md transition-colors cursor-pointer ${
                          replyVisibility === 'author'
                            ? 'bg-white text-[#0B2B5C] shadow-sm font-semibold'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Tanggapan Resmi (Ke Pelapor)
                      </button>
                      <button
                        type="button"
                        onClick={() => setReplyVisibility('internal')}
                        className={`px-3 py-1.5 min-h-[38px] text-xs font-medium rounded-md transition-colors cursor-pointer ${
                          replyVisibility === 'internal'
                            ? 'bg-white text-amber-800 shadow-sm font-semibold'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Catatan Internal Pimpinan
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="kakanwil-status"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Status Tindak Lanjut
                      </label>
                      <select
                        id="kakanwil-status"
                        value={nextStatus}
                        onChange={(e) => setNextStatus(e.target.value as SubmissionStatus)}
                        className="w-full px-3 py-2 min-h-[44px] text-base sm:text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
                      >
                        {SUBMISSION_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="kakanwil-handler"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Disposisi / Unit Penangan
                      </label>
                      <select
                        id="kakanwil-handler"
                        value={nextHandler}
                        onChange={(e) => setNextHandler(e.target.value as HandledByRole)}
                        className="w-full px-3 py-2 min-h-[44px] text-base sm:text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
                      >
                        {HANDLED_BY_ROLE_GROUPS.map((group) => (
                          <optgroup key={group.label} label={group.label}>
                            {group.options.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="kakanwil-reply-text"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      {replyVisibility === 'author'
                        ? 'Isi Tanggapan Resmi Kepala Kanwil'
                        : 'Isi Catatan Internal'}
                    </label>
                    <textarea
                      id="kakanwil-reply-text"
                      rows={4}
                      maxLength={FIELD_LIMITS.messageMax}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={
                        replyVisibility === 'author'
                          ? 'Tulis arahan, keputusan, atau tanggapan resmi Kepala Kanwil untuk pegawai pelapor...'
                          : 'Tulis catatan koordinasi internal untuk Bidang/Bagian atau Admin...'
                      }
                      className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
                    />
                  </div>

                  {sendError && (
                    <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
                      {sendError}
                    </div>
                  )}

                  {sendSuccess && (
                    <div className="p-2.5 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{sendSuccess}</span>
                    </div>
                  )}

                  <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
                    <span className="font-mono text-xs text-slate-400 tabular-nums">
                      {replyText.length}/{FIELD_LIMITS.messageMax}
                    </span>
                    <button
                      type="submit"
                      disabled={sending || replyText.trim().length < FIELD_LIMITS.messageMin}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-[#0B2B5C] rounded-lg hover:bg-[#092249] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                      {sending
                        ? 'Mengirim...'
                        : replyVisibility === 'internal'
                          ? 'Simpan Catatan Internal'
                          : 'Kirim Tanggapan Resmi'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

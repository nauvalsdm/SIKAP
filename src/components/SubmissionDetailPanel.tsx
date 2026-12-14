import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  EyeOff,
  Lock,
  MessageSquare,
  Pencil,
  Send,
  Trash2,
  User,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { useAuth } from '@/src/contexts/AuthContext';
import { db, handleFirestoreError, OperationType } from '@/src/lib/firebase';
import {
  FIELD_LIMITS,
  HANDLED_BY_ROLES,
  HANDLED_BY_ROLE_GROUPS,
  PRIORITY_LEVELS,
  RESPONSE_SLA_DAYS,
  SUBMISSION_STATUSES,
  TARGET_LEADERSHIP_GROUPS,
  formatIndonesianDate,
  formatIndonesianDateTime,
  generateSafeId,
  getSubmissionSlaInfo,
  matchesUnitLeadershipTarget,
  normalizeTargetLeadership,
  type HandledByRole,
  type PriorityLevel,
  type ResponseVisibility,
  type Submission,
  type SubmissionResponse,
  type SubmissionStatus,
  type TargetLeadership,
} from '@/src/lib/schema';
import { PriorityText, StatusLabel, TypeText } from '@/src/components/StatusText';

interface SubmissionDetailPanelProps {
  submission: Submission;
  mode: 'employee' | 'leadership';
  onBack: () => void;
  onUpdated: () => void;
}

export function SubmissionDetailPanel({
  submission,
  mode,
  onBack,
  onUpdated,
}: SubmissionDetailPanelProps) {
  const {
    user,
    profile,
    isAdmin,
    isAuthorizedReviewer,
    isFullSubmissionReader,
    isUnitReviewer,
    reviewerUnitLabel,
    reviewerRoleLabel,
  } = useAuth();

  const [responses, setResponses] = useState<SubmissionResponse[]>([]);
  const [loadingResponses, setLoadingResponses] = useState(true);

  // Leadership triage state
  const [status, setStatus] = useState<SubmissionStatus>(submission.status);
  const [handledByRole, setHandledByRole] = useState<HandledByRole>(submission.handledByRole);
  const [priority, setPriority] = useState<PriorityLevel>(submission.priority);
  const [savingTriage, setSavingTriage] = useState(false);
  const [triageMessage, setTriageMessage] = useState<string | null>(null);

  // Response compose state
  const [replyText, setReplyText] = useState('');
  const [replyVisibility, setReplyVisibility] = useState<ResponseVisibility>('author');
  const [sendingReply, setSendingReply] = useState(false);
  const [replySuccess, setReplySuccess] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Response edit state
  const [editingRespId, setEditingRespId] = useState<string | null>(null);
  const [editRespText, setEditRespText] = useState('');
  const [editRespVisibility, setEditRespVisibility] = useState<ResponseVisibility>('author');
  const [savingEditResp, setSavingEditResp] = useState(false);
  const [editRespError, setEditRespError] = useState<string | null>(null);

  // Employee target update state (allowed while status is Menunggu Telaah)
  const [employeeTarget, setEmployeeTarget] = useState<TargetLeadership>(
    normalizeTargetLeadership(submission.targetLeadership)
  );
  const [savingTarget, setSavingTarget] = useState(false);
  const [targetFeedback, setTargetFeedback] = useState<string | null>(null);

  useEffect(() => {
    setTriageMessage(null);
    setReplySuccess(null);
    setActionError(null);
    setEditingRespId(null);
    setEditRespText('');
    setEditRespError(null);
    setTargetFeedback(null);
  }, [submission.id]);

  useEffect(() => {
    setStatus(submission.status);
    setHandledByRole(submission.handledByRole);
    setPriority(submission.priority);
    setEmployeeTarget(normalizeTargetLeadership(submission.targetLeadership));
  }, [
    submission.status,
    submission.handledByRole,
    submission.priority,
    submission.targetLeadership,
  ]);

  useEffect(() => {
    if (!user) return;
    setLoadingResponses(true);

    const path = `submissions/${submission.id}/responses`;
    const responsesRef = collection(db, 'submissions', submission.id, 'responses');
    // Pillar 8: Non-reviewers MUST scope query to visibility == 'author' to match firestore.rules allow list
    const q =
      mode === 'leadership'
        ? query(responsesRef, limit(50))
        : query(responsesRef, where('visibility', '==', 'author'), limit(50));

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const items: SubmissionResponse[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SubmissionResponse, 'id'>),
        }));
        items.sort((a, b) => {
          const ta = a.createdAt?.toMillis?.() ?? 0;
          const tb = b.createdAt?.toMillis?.() ?? 0;
          return ta - tb;
        });
        setResponses(items);
        setLoadingResponses(false);
      },
      (err) => {
        setLoadingResponses(false);
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );

    return unsubscribe;
  }, [mode, submission.id, user]);

  const hasValidLeadershipRole =
    mode !== 'leadership' ||
    (isAuthorizedReviewer &&
      reviewerRoleLabel !== 'Pegawai Pelapor' &&
      (isFullSubmissionReader ||
        (isUnitReviewer &&
          matchesUnitLeadershipTarget(
            submission.targetLeadership,
            submission.handledByRole,
            reviewerUnitLabel
          ))));

  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const slaInfo = getSubmissionSlaInfo(submission, nowMs);

  const canModifyTriage =
    mode === 'leadership' &&
    hasValidLeadershipRole &&
    (submission.status !== 'Selesai' || isAdmin);

  const canReply =
    mode === 'employee'
      ? submission.status !== 'Selesai'
      : canModifyTriage;

  const handleSaveTriage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!canModifyTriage) {
      setActionError(
        'Disposisi tidak dapat disimpan karena laporan berstatus Selesai atau kewenangan penelaah telah berubah.'
      );
      return;
    }
    setSavingTriage(true);
    setTriageMessage(null);
    setActionError(null);

    const subRef = doc(db, 'submissions', submission.id);
    const effectiveHandlerName =
      profile?.displayName || user.displayName || reviewerRoleLabel;

    try {
      await updateDoc(subRef, {
        status,
        handledByRole,
        handledByName: effectiveHandlerName.slice(0, FIELD_LIMITS.displayNameMax),
        priority,
        updatedAt: serverTimestamp(),
      });
      setTriageMessage('Status dan disposisi berhasil diperbarui.');
      onUpdated();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `submissions/${submission.id}`);
    } finally {
      setSavingTriage(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!canReply) {
      setActionError(
        mode === 'leadership'
          ? 'Laporan telah berstatus Selesai (dikunci untuk unit) atau kewenangan penelaah Anda tidak aktif.'
          : 'Laporan telah berstatus Selesai dan tidak dapat menerima klarifikasi baru.'
      );
      return;
    }
    const trimmed = replyText.trim();
    if (trimmed.length < FIELD_LIMITS.messageMin || trimmed.length > FIELD_LIMITS.messageMax) {
      setActionError(
        `Pesan harus antara ${FIELD_LIMITS.messageMin} hingga ${FIELD_LIMITS.messageMax} karakter.`
      );
      return;
    }

    setSendingReply(true);
    setActionError(null);
    setReplySuccess(null);

    const respId = generateSafeId('resp');
    const batch = writeBatch(db);
    const respRef = doc(db, 'submissions', submission.id, 'responses', respId);
    const subRef = doc(db, 'submissions', submission.id);

    const rawDisplay = (profile?.displayName || user.displayName || 'Pegawai').trim();
    const safeDisplay = rawDisplay.length >= 2 ? rawDisplay : 'Pegawai';
    const senderName =
      mode === 'employee' && submission.isAnonymous
        ? 'Pegawai Anonim'
        : safeDisplay.slice(0, FIELD_LIMITS.displayNameMax);

    const senderRoleLabel = mode === 'leadership' ? reviewerRoleLabel : 'Pegawai Pelapor';
    const visibility: ResponseVisibility = mode === 'leadership' ? replyVisibility : 'author';

    batch.set(respRef, {
      submissionId: submission.id,
      authorId: user.uid,
      senderName,
      senderRoleLabel,
      visibility,
      message: trimmed,
      createdAt: serverTimestamp(),
    });

    if (mode === 'leadership') {
      const nextStatus: SubmissionStatus =
        submission.status === 'Menunggu Telaah' ? 'Dalam Proses' : status;
      const assignableRoles: readonly string[] = HANDLED_BY_ROLES.filter(
        (r) => r !== 'Belum Ditentukan'
      );
      const nextHandlerRole: HandledByRole =
        handledByRole === 'Belum Ditentukan' && assignableRoles.includes(reviewerRoleLabel)
          ? (reviewerRoleLabel as HandledByRole)
          : handledByRole;

      batch.update(subRef, {
        status: nextStatus,
        handledByRole: nextHandlerRole,
        handledByName: safeDisplay.slice(0, FIELD_LIMITS.displayNameMax),
        hasOfficialResponse:
          visibility === 'author' ? true : submission.hasOfficialResponse,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(subRef, {
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
      setReplyText('');
      setReplySuccess(
        mode === 'leadership'
          ? visibility === 'author'
            ? 'Tanggapan resmi berhasil dikirim kepada pegawai pelapor.'
            : 'Catatan internal pimpinan berhasil disimpan.'
          : 'Klarifikasi tambahan berhasil dikirim.'
      );
      onUpdated();
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `submissions/${submission.id}/responses/${respId}`
      );
    } finally {
      setSendingReply(false);
    }
  };

  const canEditResponse = (resp: SubmissionResponse): boolean => {
    if (mode !== 'leadership' || !user || !canModifyTriage) return false;
    if (resp.senderRoleLabel === 'Pegawai Pelapor') return false;
    if (isFullSubmissionReader) return true;
    return (
      isUnitReviewer &&
      (resp.authorId === user.uid ||
        (reviewerUnitLabel !== null && resp.senderRoleLabel === reviewerUnitLabel))
    );
  };

  const startEditingResponse = (resp: SubmissionResponse) => {
    setEditingRespId(resp.id);
    setEditRespText(resp.message);
    setEditRespVisibility(resp.visibility);
    setEditRespError(null);
    setActionError(null);
    setReplySuccess(null);
  };

  const handleSaveEditedResponse = async (
    e: React.FormEvent,
    resp: SubmissionResponse
  ) => {
    e.preventDefault();
    if (!user || !canEditResponse(resp)) {
      setEditRespError('Anda tidak memiliki kewenangan untuk mengubah tanggapan ini.');
      return;
    }

    const trimmed = editRespText.trim();
    if (trimmed.length < FIELD_LIMITS.messageMin || trimmed.length > FIELD_LIMITS.messageMax) {
      setEditRespError(
        `Pesan harus antara ${FIELD_LIMITS.messageMin} hingga ${FIELD_LIMITS.messageMax} karakter.`
      );
      return;
    }

    setSavingEditResp(true);
    setEditRespError(null);
    setReplySuccess(null);

    const batch = writeBatch(db);
    const respRef = doc(db, 'submissions', submission.id, 'responses', resp.id);
    const subRef = doc(db, 'submissions', submission.id);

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
      setReplySuccess('Tanggapan berhasil diperbarui.');
      onUpdated();
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `submissions/${submission.id}/responses/${resp.id}`
      );
    } finally {
      setSavingEditResp(false);
    }
  };

  const canEditEmployeeTarget =
    mode === 'employee' &&
    user !== null &&
    submission.authorId === user.uid &&
    submission.status === 'Menunggu Telaah';

  const handleSaveEmployeeTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditEmployeeTarget) return;
    const currentNormalized = normalizeTargetLeadership(submission.targetLeadership);
    if (employeeTarget === currentNormalized) return;

    setSavingTarget(true);
    setTargetFeedback(null);
    setActionError(null);
    try {
      await updateDoc(doc(db, 'submissions', submission.id), {
        targetLeadership: employeeTarget,
        updatedAt: serverTimestamp(),
      });
      setTargetFeedback(`Tujuan penyampaian diperbarui dan dikirim ke ${employeeTarget}.`);
      onUpdated();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `submissions/${submission.id}`);
    } finally {
      setSavingTarget(false);
    }
  };

  const canDelete =
    (mode === 'employee' && submission.status === 'Menunggu Telaah') ||
    (mode === 'leadership' && isAdmin);

  const handleDelete = async () => {
    if (!canDelete) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'submissions', submission.id));
      onUpdated();
      onBack();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `submissions/${submission.id}`);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 py-2 min-h-[44px] text-sm font-medium text-slate-600 hover:text-[#0B2B5C] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Daftar
        </button>

        {canDelete && !confirmDelete && (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium text-red-700 hover:bg-red-50 border border-red-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {mode === 'employee' ? 'Batalkan Laporan' : 'Hapus Laporan'}
          </button>
        )}

        {confirmDelete && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-600">Yakin menghapus?</span>
            <button
              type="button"
              disabled={deleting}
              onClick={handleDelete}
              className="px-3 py-2 min-h-[40px] text-xs font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 cursor-pointer"
            >
              {deleting ? 'Menghapus...' : 'Ya, Hapus'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="px-3 py-2 min-h-[40px] text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Batal
            </button>
          </div>
        )}
      </div>

      {slaInfo.needsFollowUp && (
        <div
          className={`rounded-xl border p-4 flex items-start gap-3 text-xs leading-relaxed ${
            slaInfo.isOverdue
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-amber-50/80 border-amber-200 text-amber-950'
          }`}
        >
          {slaInfo.isOverdue ? (
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          ) : (
            <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          )}
          <div className="space-y-0.5">
            <div className="font-semibold">
              {slaInfo.isOverdue
                ? `Melewati Batas Tindak Lanjut (${RESPONSE_SLA_DAYS} Hari)`
                : `Notifikasi Batas Tindak Lanjut (Maks. ${RESPONSE_SLA_DAYS} Hari)`}
            </div>
            <p>
              {mode === 'leadership'
                ? slaInfo.isOverdue
                  ? `${slaInfo.statusLabel}. Segera kirim tanggapan resmi dan perbarui status tindak lanjut.`
                  : `Harap menindaklanjuti dan memberikan tanggapan resmi paling lambat ${RESPONSE_SLA_DAYS} hari sejak laporan diterima${
                      slaInfo.deadlineDate
                        ? ` (batas: ${formatIndonesianDateTime(slaInfo.deadlineDate)})`
                        : ''
                    } · ${slaInfo.shortLabel}.`
                : `${slaInfo.statusLabel}${
                    slaInfo.deadlineDate
                      ? ` (batas target: ${formatIndonesianDateTime(slaInfo.deadlineDate)})`
                      : ''
                  }.`}
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Detail & Thread */}
        <div className="lg:col-span-8 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-8 space-y-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500">
              <span className="font-mono font-semibold text-[#0B2B5C] tabular-nums">
                {submission.ticketCode}
              </span>
              <span aria-hidden="true">·</span>
              <TypeText type={submission.type} />
              <span aria-hidden="true">·</span>
              <span>{submission.category}</span>
              <span aria-hidden="true">·</span>
              <PriorityText priority={submission.priority} />
            </div>

            {submission.title?.trim() && (
              <h1 className="font-display text-lg sm:text-2xl font-bold text-slate-900 leading-snug">
                {submission.title}
              </h1>
            )}

            <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
              <div className="flex items-center gap-2">
                {submission.isAnonymous ? (
                  <EyeOff className="w-4 h-4 text-slate-400" />
                ) : (
                  <User className="w-4 h-4 text-slate-400" />
                )}
                <span>
                  <strong className="font-medium text-slate-800">
                    {submission.senderDisplayName}
                  </strong>{' '}
                  · {submission.senderUnit}
                  {submission.isAnonymous && mode === 'employee'
                    ? ' (Dikirim secara anonim)'
                    : ''}
                </span>
              </div>
              <span className="font-mono tabular-nums text-slate-500">
                Dikirim {formatIndonesianDate(submission.createdAt)}
              </span>
            </div>

            <div className="pt-2 text-sm sm:text-[15px] text-slate-800 leading-relaxed whitespace-pre-wrap">
              {submission.description}
            </div>
          </div>

          {/* Conversation / Response Thread */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-8 space-y-5">
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#0B2B5C]" />
                Tanggapan & Tindak Lanjut
              </h2>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {responses.length} pesan
              </span>
            </div>

            {loadingResponses ? (
              <div className="py-6 text-sm text-slate-500">Memuat riwayat tanggapan...</div>
            ) : responses.length === 0 ? (
              <div className="py-6 text-sm text-slate-500">
                Belum ada tanggapan resmi dari pimpinan penelaah.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {responses.map((resp) => {
                  const editable = canEditResponse(resp);
                  const isEditingThis = editingRespId === resp.id;
                  return (
                    <div key={resp.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900">{resp.senderName}</span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-medium text-[#0B2B5C]">{resp.senderRoleLabel}</span>
                          {resp.visibility === 'internal' && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <span className="inline-flex items-center gap-1 font-medium text-amber-800">
                                <Lock className="w-3 h-3" />
                                Catatan Internal Pimpinan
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
                              Visibilitas:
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
                                Tanggapan Resmi (Terlihat Pelapor)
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
                                Catatan Internal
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

            {/* Reply Box */}
            {canReply ? (
              <form onSubmit={handleSendReply} className="pt-4 border-t border-slate-200 space-y-3">
                {mode === 'leadership' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-slate-600">Visibilitas Pesan:</span>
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
                        Tanggapan Resmi (Terlihat Pelapor)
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
                        Catatan Internal (Pimpinan/Bidang)
                      </button>
                    </div>
                  </div>
                )}

                <textarea
                  rows={3}
                  maxLength={FIELD_LIMITS.messageMax}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={
                    mode === 'leadership'
                      ? replyVisibility === 'internal'
                        ? 'Tulis catatan koordinasi internal antar Kepala Kanwil, Kepala Bidang/Bagian, dan Kasubbag/Kasi terkait...'
                        : 'Tulis tanggapan resmi atau hasil tindak lanjut kepada pegawai pelapor...'
                      : 'Tulis klarifikasi atau informasi tambahan kepada pimpinan penelaah...'
                  }
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
                />

                {actionError && (
                  <p className="text-xs text-red-700">{actionError}</p>
                )}

                {replySuccess && (
                  <p className="text-xs text-emerald-700 font-medium">{replySuccess}</p>
                )}

                <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
                  <span className="font-mono text-xs text-slate-400 tabular-nums">
                    {replyText.length}/{FIELD_LIMITS.messageMax}
                  </span>
                  <button
                    type="submit"
                    disabled={sendingReply || replyText.trim().length < FIELD_LIMITS.messageMin}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-[#0B2B5C] rounded-lg hover:bg-[#092249] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    {sendingReply
                      ? 'Mengirim...'
                      : mode === 'leadership'
                        ? replyVisibility === 'internal'
                          ? 'Simpan Catatan Internal'
                          : 'Kirim Tanggapan Resmi'
                        : 'Kirim Klarifikasi'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="pt-4 border-t border-slate-200 flex items-center gap-2 text-xs text-slate-500">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {submission.status === 'Selesai'
                    ? 'Laporan telah berstatus Selesai dan dikunci. Hanya Kepala Kanwil / Admin yang dapat membuka kembali atau menambahkan tanggapan.'
                    : 'Kewenangan penelaah untuk laporan ini sedang tidak aktif.'}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Right Sidebar: Metadata & Triage */}
        <div className="lg:col-span-4 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Informasi Penanganan
            </h2>

            <dl className="space-y-3 text-xs border-t border-slate-200 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <dt className="text-slate-500">Status Saat Ini</dt>
                <dd>
                  <StatusLabel status={submission.status} />
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <dt className="text-slate-500">Ditujukan Kepada</dt>
                <dd className="font-semibold text-[#0B2B5C] text-right">
                  {normalizeTargetLeadership(submission.targetLeadership)}
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <dt className="text-slate-500">Unit Penangan</dt>
                <dd className="font-medium text-slate-800 text-right">
                  {submission.handledByRole === 'Belum Ditentukan'
                    ? `Menunggu telaah ${normalizeTargetLeadership(submission.targetLeadership)}`
                    : submission.handledByRole}
                </dd>
              </div>
              {submission.handledByName && (
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <dt className="text-slate-500">Pejabat Penelaah</dt>
                  <dd className="font-medium text-slate-800 text-right">
                    {submission.handledByName}
                  </dd>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <dt className="text-slate-500">Pembaruan Terakhir</dt>
                <dd className="font-mono text-slate-600 tabular-nums text-right">
                  {formatIndonesianDate(submission.updatedAt)}
                </dd>
              </div>
            </dl>

            {canEditEmployeeTarget && (
              <form
                onSubmit={handleSaveEmployeeTarget}
                className="pt-4 border-t border-slate-200 space-y-2.5"
              >
                <label
                  htmlFor="employee-edit-target"
                  className="block text-xs font-medium text-slate-700"
                >
                  Ubah Tujuan (Pimpinan / Bidang)
                </label>
                <select
                  id="employee-edit-target"
                  value={employeeTarget}
                  onChange={(e) => {
                    setEmployeeTarget(e.target.value as TargetLeadership);
                    setTargetFeedback(null);
                  }}
                  className="w-full px-3 py-2 min-h-[44px] text-base sm:text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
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
                {targetFeedback && (
                  <p className="text-xs text-emerald-700 font-medium">{targetFeedback}</p>
                )}
                <button
                  type="submit"
                  disabled={
                    savingTarget ||
                    employeeTarget === normalizeTargetLeadership(submission.targetLeadership)
                  }
                  className="w-full py-2 px-3 min-h-[44px] text-xs font-semibold text-[#0B2B5C] bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {savingTarget ? 'Memperbarui...' : 'Kirim ke Tujuan Baru'}
                </button>
              </form>
            )}
          </div>

          {mode === 'leadership' && (
            <form
              onSubmit={handleSaveTriage}
              className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4"
            >
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Disposisi & Pembaruan Status
              </h2>

              <div className="space-y-3 border-t border-slate-200 pt-4">
                <div>
                  <label htmlFor="triage-status" className="block text-xs font-medium text-slate-700 mb-1">
                    Status Tindak Lanjut
                  </label>
                  <select
                    id="triage-status"
                    disabled={!canModifyTriage}
                    value={status}
                    onChange={(e) => setStatus(e.target.value as SubmissionStatus)}
                    className="w-full px-3 py-2 min-h-[44px] text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 disabled:bg-slate-100"
                  >
                    {SUBMISSION_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="triage-handler" className="block text-xs font-medium text-slate-700 mb-1">
                    Disposisi Unit Penangan
                  </label>
                  <select
                    id="triage-handler"
                    disabled={!canModifyTriage}
                    value={handledByRole}
                    onChange={(e) => setHandledByRole(e.target.value as HandledByRole)}
                    className="w-full px-3 py-2 min-h-[44px] text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 disabled:bg-slate-100"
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

                <div>
                  <label htmlFor="triage-priority" className="block text-xs font-medium text-slate-700 mb-1">
                    Tingkat Urgensi
                  </label>
                  <select
                    id="triage-priority"
                    disabled={!canModifyTriage}
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                    className="w-full px-3 py-2 min-h-[44px] text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 disabled:bg-slate-100"
                  >
                    {PRIORITY_LEVELS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {triageMessage && (
                <p className="text-xs text-emerald-700 font-medium">{triageMessage}</p>
              )}

              {canModifyTriage ? (
                <button
                  type="submit"
                  disabled={savingTriage}
                  className="w-full py-2.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-[#0B2B5C] rounded-lg hover:bg-[#092249] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {savingTriage ? 'Menyimpan...' : 'Simpan Disposisi & Status'}
                </button>
              ) : (
                <p className="text-xs text-slate-500">
                  Laporan telah berstatus Selesai dan dikunci. Hanya Kepala Kanwil / Admin yang
                  dapat membuka kembali.
                </p>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

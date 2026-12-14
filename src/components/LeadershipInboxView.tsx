import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  ChevronRight,
  Clock,
  EyeOff,
  Inbox,
  Lock,
  MessageSquarePlus,
  RefreshCw,
  Search,
  UserCheck,
} from 'lucide-react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { useAuth } from '@/src/contexts/AuthContext';
import { db } from '@/src/lib/firebase';
import {
  AUTHORITY_ROLE_LABELS,
  BOOTSTRAPPED_ADMIN_INTERNAL_EMAIL,
  LEGACY_BOOTSTRAPPED_ADMIN_EMAIL,
  PRIORITY_LEVELS,
  RESPONSE_SLA_DAYS,
  REVIEWER_ROLE_LABELS,
  SUBMISSION_STATUSES,
  SUBMISSION_TYPES,
  SUBMISSION_TYPE_LABELS,
  TARGET_LEADERSHIP_GROUPS,
  UNCERTAIN_TARGET_LEADERSHIP,
  formatIndonesianDateTime,
  formatShortDate,
  getSubmissionExcerpt,
  getSubmissionSlaInfo,
  handledByRoleQueryValues,
  normalizeSubmissionType,
  normalizeTargetLeadership,
  suggestedRoleForJabatanAndUnit,
  targetLeadershipQueryValues,
  targetLeadershipToParentUnit,
  type AuthorizedReviewer,
  type EmployeeProfile,
  type PriorityLevel,
  type ReviewerRole,
  type Submission,
  type SubmissionStatus,
  type SubmissionType,
  type TargetLeadership,
  type TargetUnitBucket,
} from '@/src/lib/schema';
import { PriorityText, StatusLabel, TypeText } from '@/src/components/StatusText';
import { SubmissionDetailPanel } from '@/src/components/SubmissionDetailPanel';

interface LeadershipInboxViewProps {
  onOpenKepalaKanwilResponses?: () => void;
  focusedSubmissionId?: string | null;
  onClearFocusedSubmission?: () => void;
}

export function LeadershipInboxView({
  onOpenKepalaKanwilResponses,
  focusedSubmissionId,
  onClearFocusedSubmission,
}: LeadershipInboxViewProps) {
  const {
    authReady,
    user,
    profile,
    isAuthorizedReviewer,
    hasLeadershipJabatanDashboard,
    isFullSubmissionReader,
    isUnitReviewer,
    isKepalaKanwil,
    isAdmin,
    reviewerUnitLabel,
    reviewerRoleLabel,
    refreshAuthData,
  } = useAuth();
  const activeUnitLabel =
    reviewerUnitLabel ||
    (profile?.jabatan &&
    (profile.jabatan.startsWith('Kasubbag ') || profile.jabatan.startsWith('Kasi '))
      ? profile.jabatan
      : profile?.unit) ||
    'Bidang / Bagian / Subbagian / Seksi';
  const activeTargetLabel = normalizeTargetLeadership(activeUnitLabel);
  const [items, setItems] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);
  const [checkingActivation, setCheckingActivation] = useState(false);

  const [pendingUnitUsers, setPendingUnitUsers] = useState<
    Array<{ employee: EmployeeProfile; suggestedRole: ReviewerRole }>
  >([]);
  const [activatingUid, setActivatingUid] = useState<string | null>(null);
  const [activationNotice, setActivationNotice] = useState<string | null>(null);

  const [typeFilter, setTypeFilter] = useState<'semua' | SubmissionType>('semua');
  const [statusFilter, setStatusFilter] = useState<'Semua' | SubmissionStatus>('Semua');
  const [priorityFilter, setPriorityFilter] = useState<'Semua' | PriorityLevel>('Semua');
  const [unitFilter, setUnitFilter] = useState<'Semua' | TargetLeadership | `unit:${string}`>('Semua');
  const [unitSourceFilter, setUnitSourceFilter] = useState<'semua' | 'langsung' | 'disposisi'>('semua');
  const [slaOnlyFilter, setSlaOnlyFilter] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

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
    if (!authReady || !user) return;
    if (!isAuthorizedReviewer) {
      setItems([]);
      setSnapshotError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setSnapshotError(null);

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
          setSnapshotError(null);
          setLoading(false);
        },
        (err) => {
          console.error('Firestore submissions list error:', err);
          setSnapshotError(err instanceof Error ? err.message : 'Gagal memuat daftar aspirasi.');
          setLoading(false);
        }
      );
      return unsubscribe;
    }

    // Bidang / Bagian / Kasubbag / Kasi ONLY read submissions targeted or dispositioned to their scope
    if (isUnitReviewer && reviewerUnitLabel) {
      const targetValues = targetLeadershipQueryValues(reviewerUnitLabel);
      const handledValues = handledByRoleQueryValues(reviewerUnitLabel);
      const targetBuckets = new Map<string, Submission[]>();
      const handledBuckets = new Map<string, Submission[]>();
      const readyTargets = new Set<string>();
      const readyHandled = new Set<string>();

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
        const sorted = Array.from(mergedMap.values()).sort((a, b) => {
          const ta = a.createdAt?.toMillis?.() ?? 0;
          const tb = b.createdAt?.toMillis?.() ?? 0;
          return tb - ta;
        });
        setItems(sorted);
        if (
          readyTargets.size === targetValues.length &&
          readyHandled.size === handledValues.length
        ) {
          setLoading(false);
        }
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
            readyTargets.add(targetVal);
            mergeAndSet();
          },
          (err) => {
            console.error(`Firestore unit target query error (${targetVal}):`, err);
            setSnapshotError(
              err instanceof Error ? err.message : 'Gagal memuat aspirasi tujuan unit.'
            );
            readyTargets.add(targetVal);
            mergeAndSet();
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
            readyHandled.add(handledVal);
            mergeAndSet();
          },
          (err) => {
            console.error(`Firestore unit handled query error (${handledVal}):`, err);
            setSnapshotError(
              err instanceof Error ? err.message : 'Gagal memuat aspirasi disposisi unit.'
            );
            readyHandled.add(handledVal);
            mergeAndSet();
          }
        );
      });

      return () => {
        targetUnsubs.forEach((unsub) => unsub());
        handledUnsubs.forEach((unsub) => unsub());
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

  // Listen for self-registered Kepala Bagian / Kepala Bidang / Kepala Kanwil awaiting Admin activation
  useEffect(() => {
    if (!authReady || !user || !isAdmin) {
      setPendingUnitUsers([]);
      return;
    }

    let employeesList: EmployeeProfile[] = [];
    let reviewerUids = new Set<string>();

    const recomputePending = () => {
      const pending: Array<{ employee: EmployeeProfile; suggestedRole: ReviewerRole }> = [];
      for (const emp of employeesList) {
        const emailLower = emp.email.toLowerCase();
        const isBootstrap =
          emailLower === BOOTSTRAPPED_ADMIN_INTERNAL_EMAIL ||
          emailLower === LEGACY_BOOTSTRAPPED_ADMIN_EMAIL;
        if (isBootstrap || reviewerUids.has(emp.uid)) continue;
        const suggested = suggestedRoleForJabatanAndUnit(emp.jabatan, emp.unit);
        if (suggested) {
          pending.push({ employee: emp, suggestedRole: suggested });
        }
      }
      setPendingUnitUsers(pending);
    };

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), limit(150)),
      (snap) => {
        employeesList = snap.docs.map((d) => d.data() as EmployeeProfile);
        recomputePending();
      },
      (err) => {
        console.error('Firestore pending users listener error:', err);
      }
    );

    const unsubRevs = onSnapshot(
      query(collection(db, 'authorized_reviewers'), limit(150)),
      (snap) => {
        reviewerUids = new Set(snap.docs.map((d) => d.id));
        recomputePending();
      },
      (err) => {
        console.error('Firestore pending reviewers listener error:', err);
      }
    );

    return () => {
      unsubUsers();
      unsubRevs();
    };
  }, [authReady, isAdmin, user]);

  const analytics = useMemo(() => {
    let waiting = 0;
    let inProgress = 0;
    let done = 0;
    let urgentWaiting = 0;

    const byType: Record<SubmissionType, number> = {
      keluhan: 0,
      saran_masukan: 0,
    };

    const byTargetGroup: Record<TargetUnitBucket, number> = {
      'Kepala Kanwil': 0,
      'Bagian Umum': 0,
      'Bidang PPA I': 0,
      'Bidang PPA II': 0,
      'Bidang PAPK': 0,
      'Bidang SKKI': 0,
      'Perlu Diarahkan': 0,
    };

    const recentByType: Record<SubmissionType, Submission[]> = {
      keluhan: [],
      saran_masukan: [],
    };

    for (const item of items) {
      const normalizedType = normalizeSubmissionType(item.type);
      byType[normalizedType] = (byType[normalizedType] || 0) + 1;
      if (recentByType[normalizedType].length < 3) {
        recentByType[normalizedType].push(item);
      }
      if (item.targetLeadership === UNCERTAIN_TARGET_LEADERSHIP) {
        byTargetGroup['Perlu Diarahkan'] += 1;
      } else {
        const parentUnit = targetLeadershipToParentUnit(item.targetLeadership);
        byTargetGroup[parentUnit] += 1;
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
      byTargetGroup,
      recentByType,
    };
  }, [items]);

  const slaAlerts = useMemo(() => {
    const pending: Array<{ item: Submission; sla: ReturnType<typeof getSubmissionSlaInfo> }> = [];
    let overdueCount = 0;
    let dueSoonCount = 0;

    for (const item of items) {
      const sla = getSubmissionSlaInfo(item, nowMs);
      if (sla.needsFollowUp) {
        pending.push({ item, sla });
        if (sla.isOverdue) overdueCount += 1;
        else if (sla.isDueSoon) dueSoonCount += 1;
      }
    }

    pending.sort((a, b) => a.sla.remainingMs - b.sla.remainingMs);
    return {
      pending,
      overdueCount,
      dueSoonCount,
    };
  }, [items, nowMs]);

  const filteredItems = useMemo(() => {
    const qLower = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (slaOnlyFilter && !getSubmissionSlaInfo(item, nowMs).needsFollowUp) return false;
      if (typeFilter !== 'semua' && normalizeSubmissionType(item.type) !== typeFilter) return false;
      if (statusFilter !== 'Semua' && item.status !== statusFilter) return false;
      if (priorityFilter !== 'Semua' && item.priority !== priorityFilter) return false;
      if (isFullSubmissionReader && unitFilter !== 'Semua') {
        if (unitFilter.startsWith('unit:')) {
          const groupUnit = unitFilter.slice(5);
          if (groupUnit === 'Perlu Diarahkan') {
            if (item.targetLeadership !== UNCERTAIN_TARGET_LEADERSHIP) return false;
          } else {
            const matchesTargetGroup =
              item.targetLeadership !== UNCERTAIN_TARGET_LEADERSHIP &&
              targetLeadershipToParentUnit(item.targetLeadership) === groupUnit;
            const matchesHandledGroup =
              item.handledByRole !== 'Belum Ditentukan' &&
              item.handledByRole !== 'Administrator' &&
              targetLeadershipToParentUnit(item.handledByRole) === groupUnit;
            if (!matchesTargetGroup && !matchesHandledGroup) return false;
          }
        } else {
          const matchesTarget = normalizeTargetLeadership(item.targetLeadership) === unitFilter;
          const matchesHandled =
            item.handledByRole !== 'Belum Ditentukan' &&
            item.handledByRole !== 'Administrator' &&
            normalizeTargetLeadership(item.handledByRole) === unitFilter;
          if (!matchesTarget && !matchesHandled) return false;
        }
      }
      if (isUnitReviewer && unitSourceFilter !== 'semua') {
        const directTargets = targetLeadershipQueryValues(activeUnitLabel);
        const isDirect = directTargets.includes(item.targetLeadership);
        if (unitSourceFilter === 'langsung' && !isDirect) return false;
        if (unitSourceFilter === 'disposisi' && isDirect) return false;
      }
      if (qLower) {
        const normalizedTarget = normalizeTargetLeadership(item.targetLeadership);
        const hay = `${item.ticketCode} ${item.title ?? ''} ${item.description} ${item.senderDisplayName} ${item.senderUnit} ${item.category} ${normalizedTarget} ${item.handledByRole}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });
  }, [
    activeUnitLabel,
    isFullSubmissionReader,
    isUnitReviewer,
    items,
    nowMs,
    priorityFilter,
    searchQuery,
    slaOnlyFilter,
    statusFilter,
    typeFilter,
    unitFilter,
    unitSourceFilter,
  ]);

  const selectedSubmission = useMemo(
    () => items.find((i) => i.id === selectedId) || null,
    [items, selectedId]
  );

  if (!isAuthorizedReviewer && !hasLeadershipJabatanDashboard) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-xl mx-auto space-y-3">
        <Lock className="w-8 h-8 text-slate-400 mx-auto" />
        <h2 className="font-display text-lg font-semibold text-slate-900">Akses Dibatasi</h2>
        <p className="text-sm text-slate-600">
          Dashboard penelaahan hanya dapat dibuka oleh Kepala Kanwil, Admin, Kepala Bidang,
          Kepala Bagian, Kasubbag, atau Kasi terkait sesuai tujuan laporan pegawai.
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
    slaOnlyFilter ||
    typeFilter !== 'semua' ||
    statusFilter !== 'Semua' ||
    priorityFilter !== 'Semua' ||
    unitFilter !== 'Semua' ||
    unitSourceFilter !== 'semua' ||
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
                : `${profile?.jabatan || 'Pimpinan Unit'} (${activeUnitLabel}) · Tujuan: ${activeTargetLabel}`}
            </span>
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
            {isFullSubmissionReader
              ? 'Dashboard Aspirasi · Kepala Kanwil & Admin'
              : `Dashboard Aspirasi · ${activeUnitLabel}`}
          </h1>
          <p className="text-sm text-slate-600">
            {isFullSubmissionReader
              ? 'Kepala Kanwil dan Admin dapat memantau seluruh keluhan maupun saran & masukan pegawai sesuai pilihan Ditujukan Kepada, melakukan disposisi unit, serta mengirim dan mengubah tanggapan resmi.'
              : `Menampilkan keluhan maupun saran & masukan dari pelaksana/pegawai yang ditujukan kepada ${activeTargetLabel} (atau didisposisikan ke ${activeUnitLabel}).`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isFullSubmissionReader && onOpenKepalaKanwilResponses && (
            <button
              type="button"
              onClick={onOpenKepalaKanwilResponses}
              className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B2B5C] rounded-lg hover:bg-[#092249] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              Tanggapan Resmi Kepala Kanwil
            </button>
          )}
          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setSlaOnlyFilter(false);
                setTypeFilter('semua');
                setStatusFilter('Semua');
                setPriorityFilter('Semua');
                setUnitFilter('Semua');
                setUnitSourceFilter('semua');
                setSearchQuery('');
              }}
              className="w-full sm:w-auto min-h-[42px] px-3.5 py-2 text-xs font-medium text-[#0B2B5C] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Reset Filter Dashboard
            </button>
          )}
        </div>
      </div>

      {/* Admin Quick Activation Banner for Self-Registered Kepala Bagian / Kepala Bidang */}
      {isAdmin && pendingUnitUsers.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/90 p-4 space-y-2.5">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-amber-100 text-amber-800 shrink-0">
              <UserCheck className="w-4 h-4" />
            </div>
            <div className="space-y-1 text-xs flex-1">
              <div className="font-semibold text-amber-950">
                Akun Pimpinan Menunggu Aktivasi Dashboard Aspirasi ({pendingUnitUsers.length})
              </div>
              <p className="text-amber-900 leading-relaxed">
                Akun berikut mendaftar sebagai Kepala Bagian, Kepala Bidang, Kasubbag, Kasi, atau
                Kepala Kanwil. Aktifkan kewenangannya agar aspirasi yang ditujukan kepada
                unit/seksi/subbagian mereka langsung tampil di Dashboard Aspirasi:
              </p>
              <div className="flex flex-wrap gap-2 pt-1.5">
                {pendingUnitUsers.map(({ employee, suggestedRole }) => (
                  <button
                    key={employee.uid}
                    type="button"
                    disabled={activatingUid === employee.uid}
                    onClick={async () => {
                      if (!user) return;
                      setActivatingUid(employee.uid);
                      setActivationNotice(null);
                      try {
                        await setDoc(doc(db, 'authorized_reviewers', employee.uid), {
                          uid: employee.uid,
                          email: employee.email.toLowerCase(),
                          displayName: employee.displayName,
                          role: suggestedRole,
                          unitLabel: REVIEWER_ROLE_LABELS[suggestedRole],
                          inviteId: '',
                          assignedBy: user.uid,
                          assignedAt: serverTimestamp(),
                        });
                        setActivationNotice(
                          `Kewenangan ${employee.displayName} (${AUTHORITY_ROLE_LABELS[suggestedRole]}) berhasil diaktifkan.`
                        );
                      } catch (err) {
                        setSnapshotError(
                          err instanceof Error ? err.message : 'Gagal mengaktifkan kewenangan akun.'
                        );
                      } finally {
                        setActivatingUid(null);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0B2B5C] hover:bg-[#092249] disabled:opacity-60 rounded-lg cursor-pointer"
                  >
                    <span>
                      {activatingUid === employee.uid
                        ? 'Mengaktifkan...'
                        : `Aktifkan ${employee.displayName} → ${AUTHORITY_ROLE_LABELS[suggestedRole]}`}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {activationNotice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          {activationNotice}
        </div>
      )}

      {snapshotError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 flex items-center justify-between gap-3">
          <span>Kendala memuat data aspirasi: {snapshotError}</span>
          <button
            type="button"
            onClick={() => void refreshAuthData()}
            className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-red-200 rounded-md hover:bg-red-100 cursor-pointer shrink-0"
          >
            Muat Ulang
          </button>
        </div>
      )}

      {/* Pending Unit Authorization Notice (e.g. Kepala Kanwil awaiting Admin approval or unmapped unit) */}
      {!isAuthorizedReviewer && hasLeadershipJabatanDashboard ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-5 flex items-start gap-3.5">
          <div className="p-2 rounded-lg bg-amber-100 text-amber-800 shrink-0">
            <Lock className="w-4 h-4" />
          </div>
          <div className="space-y-2.5 text-xs">
            <div className="font-semibold text-amber-950 text-sm">
              Menunggu Aktivasi Kewenangan ({activeUnitLabel})
            </div>
            <p className="text-amber-900 leading-relaxed">
              {profile?.jabatan === 'Kepala Kanwil' ? (
                <>
                  Akun Anda tercatat sebagai <strong>Kepala Kanwil</strong>. Untuk menjaga
                  kerahasiaan seluruh aspirasi pegawai, kewenangan Kepala Kanwil perlu diaktifkan
                  terlebih dahulu oleh Admin melalui menu{' '}
                  <strong>Pengaturan User &amp; Password</strong>.
                </>
              ) : (
                <>
                  Akun Anda tercatat dengan jabatan <strong>{profile?.jabatan}</strong> pada unit{' '}
                  <strong>{activeUnitLabel}</strong>. Pastikan Unit Kerja Anda pada menu{' '}
                  <strong>Profil &amp; Sandi</strong> sesuai dengan Bagian/Bidang tujuan (atau
                  hubungi Admin untuk aktivasi kewenangan).
                </>
              )}
            </p>
            <button
              type="button"
              disabled={checkingActivation}
              onClick={async () => {
                setCheckingActivation(true);
                try {
                  await refreshAuthData();
                } finally {
                  setCheckingActivation(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B2B5C] bg-white border border-amber-300 hover:bg-amber-100/60 disabled:opacity-60 rounded-lg cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingActivation ? 'animate-spin' : ''}`} />
              <span>{checkingActivation ? 'Memeriksa...' : 'Periksa Status Aktivasi'}</span>
            </button>
          </div>
        </div>
      ) : (
        <>

      {/* 2-Day Follow-up SLA Notification Banner */}
      {slaAlerts.pending.length > 0 && (
        <div
          className={`rounded-xl border p-4 space-y-3 ${
            slaAlerts.overdueCount > 0
              ? 'bg-red-50/80 border-red-200'
              : 'bg-amber-50/80 border-amber-200'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div
                className={`p-2 rounded-lg shrink-0 ${
                  slaAlerts.overdueCount > 0
                    ? 'bg-red-100 text-red-700'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {slaAlerts.overdueCount > 0 ? (
                  <AlertTriangle className="w-4 h-4" />
                ) : (
                  <Bell className="w-4 h-4" />
                )}
              </div>
              <div className="space-y-0.5 text-xs">
                <div
                  className={`font-semibold ${
                    slaAlerts.overdueCount > 0 ? 'text-red-900' : 'text-amber-950'
                  }`}
                >
                  Notifikasi Tindak Lanjut Tanggapan (Paling Lambat {RESPONSE_SLA_DAYS} Hari)
                </div>
                <p
                  className={
                    slaAlerts.overdueCount > 0 ? 'text-red-800' : 'text-amber-900'
                  }
                >
                  Terdapat <strong>{slaAlerts.pending.length} laporan</strong> menunggu tanggapan
                  resmi dan tindak lanjut
                  {slaAlerts.overdueCount > 0
                    ? ` (${slaAlerts.overdueCount} melewati batas ${RESPONSE_SLA_DAYS} hari)`
                    : slaAlerts.dueSoonCount > 0
                      ? ` (${slaAlerts.dueSoonCount} tersisa kurang dari 24 jam)`
                      : ''}
                  . Harap ditindaklanjuti paling lambat {RESPONSE_SLA_DAYS} hari sejak laporan masuk.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSlaOnlyFilter((prev) => !prev)}
              className={`w-full sm:w-auto min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                slaOnlyFilter
                  ? 'bg-[#0B2B5C] text-white border-[#0B2B5C]'
                  : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {slaOnlyFilter
                ? `Menampilkan Antrean ${RESPONSE_SLA_DAYS} Hari (Klik Reset)`
                : `Saring Perlu Tindak Lanjut (${slaAlerts.pending.length})`}
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {slaAlerts.pending.slice(0, 4).map(({ item, sla }) => (
              <button
                key={item.id}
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
                  {sla.deadlineDate ? ` · Batas ${formatIndonesianDateTime(sla.deadlineDate)}` : ''}
                </span>
              </button>
            ))}
            {slaAlerts.pending.length > 4 && !slaOnlyFilter && (
              <button
                type="button"
                onClick={() => setSlaOnlyFilter(true)}
                className="w-full sm:w-auto min-h-[40px] inline-flex items-center justify-center px-3 py-2 text-xs font-semibold text-[#0B2B5C] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                +{slaAlerts.pending.length - 4} lainnya · Lihat Antrean {RESPONSE_SLA_DAYS} Hari
              </button>
            )}
          </div>
        </div>
      )}

      {/* 4-Column Executive KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <div className="text-xs font-medium text-slate-500">Total Aspirasi Masuk</div>
          <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {analytics.total}
          </div>
          <div className="text-[11px] text-slate-400">
            Keluhan: {analytics.byType.keluhan} · Saran &amp; Masukan:{' '}
            {analytics.byType.saran_masukan}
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

      {/* Interactive 2-Column Stream Preview: Keluhan & Saran & Masukan */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {SUBMISSION_TYPES.map((t) => {
          const list = analytics.recentByType[t];
          const count = analytics.byType[t];
          const isSelectedType = typeFilter === t;
          const accentBar = t === 'keluhan' ? 'bg-red-700' : 'bg-[#0B2B5C]';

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
                            {getSubmissionExcerpt(entry, 95)}
                          </span>
                          <ChevronRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-[#0B2B5C] shrink-0" />
                        </div>
                        <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span className="truncate">
                            {entry.senderDisplayName} ·{' '}
                            {normalizeTargetLeadership(entry.targetLeadership)}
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
              Sebaran Keluhan &amp; Saran/Masukan per Tujuan Unit
            </h2>
            <span className="text-[11px] text-slate-400">Klik unit untuk menyaring tabel</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-2.5">
            {TARGET_LEADERSHIP_GROUPS.map((group) => {
              const count = analytics.byTargetGroup[group.unitKey];
              const groupFilterKey = `unit:${group.unitKey}` as const;
              const isActive = unitFilter === groupFilterKey;
              return (
                <button
                  key={group.unitKey}
                  type="button"
                  onClick={() => setUnitFilter(isActive ? 'Semua' : groupFilterKey)}
                  className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                    isActive
                      ? 'border-[#0B2B5C] bg-slate-50'
                      : group.unitKey === 'Perlu Diarahkan' && count > 0
                        ? 'border-amber-200 bg-amber-50/50 hover:bg-amber-50'
                        : 'border-slate-200 hover:bg-slate-50/70'
                  }`}
                >
                  <div className="text-xs font-medium text-slate-700 truncate">
                    {group.unitKey}
                  </div>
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
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg max-w-full">
              {(['semua', ...SUBMISSION_TYPES] as const).map((t) => {
                const active = typeFilter === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTypeFilter(t)}
                    className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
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

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
              <select
                aria-label="Filter Status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'Semua' | SubmissionStatus)}
                className="w-full sm:w-auto min-h-[42px] px-3 py-2 text-sm sm:text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800"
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
                className="w-full sm:w-auto min-h-[42px] px-3 py-2 text-sm sm:text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800"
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
                  onChange={(e) =>
                    setUnitFilter(e.target.value as 'Semua' | TargetLeadership | `unit:${string}`)
                  }
                  className="col-span-2 sm:col-span-1 w-full sm:w-auto min-h-[42px] px-3 py-2 text-sm sm:text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800"
                >
                  <option value="Semua">Semua Tujuan / Bidang / Seksi</option>
                  {TARGET_LEADERSHIP_GROUPS.map((group) => (
                    <optgroup key={group.label} label={group.label}>
                      {group.unitKey !== 'Kepala Kanwil' && group.unitKey !== 'Perlu Diarahkan' && (
                        <option value={`unit:${group.unitKey}`}>
                          Seluruh {group.unitKey}
                        </option>
                      )}
                      {group.options.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              )}
            </div>

            {isKepalaKanwil && (
              <button
                type="button"
                onClick={() =>
                  setUnitFilter((prev) => (prev === 'Kepala Kanwil' ? 'Semua' : 'Kepala Kanwil'))
                }
                className={`w-full sm:w-auto min-h-[40px] px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                  unitFilter === 'Kepala Kanwil'
                    ? 'bg-[#0B2B5C] text-white border-[#0B2B5C]'
                    : 'bg-white text-[#0B2B5C] border-slate-300 hover:bg-slate-50'
                }`}
              >
                {unitFilter === 'Kepala Kanwil'
                  ? 'Ditujukan ke Kepala Kanwil (Klik: Semua)'
                  : `Fokus ke Kepala Kanwil (${analytics.byTargetGroup['Kepala Kanwil']})`}
              </button>
            )}

            {isUnitReviewer && (
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg max-w-full">
                {(
                  [
                    { id: 'semua', label: 'Semua Masuk' },
                    { id: 'langsung', label: `Ditujukan ke ${activeTargetLabel}` },
                    { id: 'disposisi', label: 'Disposisi' },
                  ] as const
                ).map((tab) => {
                  const active = unitSourceFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setUnitSourceFilter(tab.id)}
                      className={`min-h-[36px] px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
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
            )}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari tiket, uraian, pelapor..."
              className="w-full min-h-[44px] pl-9 pr-3.5 py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0B2B5C] focus:outline-none"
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
              ? 'Belum Ada Keluhan atau Saran & Masukan'
              : `Belum Ada Laporan untuk ${activeTargetLabel}`}
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            {isFullSubmissionReader
              ? 'Saat pegawai mengirim keluhan atau saran & masukan, seluruh data akan tampil langsung di dashboard ini.'
              : `Saat pelaksana atau pegawai memilih Ditujukan Kepada ${activeTargetLabel}, aspirasinya akan langsung masuk ke dashboard ini.`}
          </p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
          Tidak ada data yang cocok dengan filter yang dipilih.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Mobile Tap Card Queue (Handphone) */}
          <div className="md:hidden divide-y divide-slate-200">
            {filteredItems.map((item) => {
              const sla = getSubmissionSlaInfo(item, nowMs);
              return (
                <div
                  key={item.id}
                  onClick={() => setSelectedId(item.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedId(item.id);
                    }
                  }}
                  className="p-4 hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono font-semibold text-[#0B2B5C] tabular-nums">
                        {item.ticketCode}
                      </span>
                      <span className="font-mono text-slate-400 tabular-nums">
                        {formatShortDate(item.createdAt)}
                      </span>
                    </div>
                    <PriorityText priority={item.priority} />
                  </div>

                  <div>
                    {item.title?.trim() ? (
                      <>
                        <div className="font-semibold text-sm text-slate-900 line-clamp-2 leading-snug">
                          {item.title}
                        </div>
                        <p className="text-xs text-slate-500 line-clamp-2 mt-1 leading-relaxed">
                          {item.description}
                        </p>
                      </>
                    ) : (
                      <p className="text-sm font-medium text-slate-900 line-clamp-3 leading-relaxed">
                        {item.description}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                    <TypeText type={item.type} />
                    <span aria-hidden="true">·</span>
                    <span>{item.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-slate-700">
                      {item.isAnonymous && <EyeOff className="w-3 h-3 text-slate-400 shrink-0" />}
                      {item.senderDisplayName} ({item.senderUnit})
                    </span>
                  </div>

                  <div className="text-xs text-slate-700">
                    <span className="text-slate-500">Tujuan: </span>
                    <span className="font-semibold text-slate-900">
                      {normalizeTargetLeadership(item.targetLeadership)}
                    </span>
                    <span className="text-slate-500">
                      {' '}
                      ·{' '}
                      {item.handledByRole === 'Belum Ditentukan'
                        ? isUnitReviewer
                          ? 'Terkirim langsung'
                          : 'Menunggu telaah'
                        : isUnitReviewer &&
                            !targetLeadershipQueryValues(activeUnitLabel).includes(
                              item.targetLeadership
                            )
                          ? `Disposisi ke ${item.handledByRole}`
                          : `Penangan: ${item.handledByRole}`}
                    </span>
                  </div>

                  <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-1">
                      <StatusLabel status={item.status} />
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
                        <span
                          className={`font-medium ${
                            item.hasOfficialResponse ? 'text-emerald-700' : 'text-amber-800'
                          }`}
                        >
                          {item.hasOfficialResponse ? 'Sudah Ditanggapi Resmi' : 'Belum Ditanggapi'}
                        </span>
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

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedId(item.id);
                      }}
                      className="min-h-[40px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#0B2B5C] bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer shrink-0"
                    >
                      Tanggapi Resmi
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table (PC) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">Tiket &amp; Tanggal</th>
                  <th className="py-3 px-4">Keluhan / Saran &amp; Masukan</th>
                  <th className="py-3 px-4 whitespace-nowrap">Tujuan &amp; Disposisi</th>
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
                      {item.title?.trim() ? (
                        <>
                          <div className="font-medium text-slate-900 line-clamp-1">{item.title}</div>
                          <p className="text-xs text-slate-500 line-clamp-1 mt-0.5">
                            {item.description}
                          </p>
                        </>
                      ) : (
                        <p className="font-medium text-slate-900 line-clamp-2 leading-snug">
                          {item.description}
                        </p>
                      )}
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
                      <div className="font-medium text-slate-800">
                        {normalizeTargetLeadership(item.targetLeadership)}
                      </div>
                      <div className="text-slate-500 mt-0.5 truncate max-w-[200px]">
                        {item.handledByRole === 'Belum Ditentukan'
                          ? isUnitReviewer
                            ? 'Terkirim langsung ke unit'
                            : 'Menunggu telaah unit tujuan'
                          : isUnitReviewer &&
                              !targetLeadershipQueryValues(activeUnitLabel).includes(
                                item.targetLeadership
                              )
                            ? `Disposisi ke ${item.handledByRole}`
                            : `Penangan: ${item.handledByRole}`}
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
        </>
      )}
    </div>
  );
}

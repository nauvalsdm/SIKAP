import type { Timestamp } from 'firebase/firestore';

export const INTERNAL_AUTH_DOMAIN = 'sikap.djpbriau.internal';
export const BOOTSTRAPPED_ADMIN_USERNAME = 'admin';
export const BOOTSTRAPPED_ADMIN_INTERNAL_EMAIL = `${BOOTSTRAPPED_ADMIN_USERNAME}@${INTERNAL_AUTH_DOMAIN}`;
export const LEGACY_BOOTSTRAPPED_ADMIN_EMAIL = 'nauvalsdm82@gmail.com';

export const KANWIL_UNITS = [
  'Bagian Umum',
  'Bidang PPA I',
  'Bidang PPA II',
  'Bidang PAPK',
  'Bidang SKKI',
  'Kepala Kanwil',
  'Jabatan Fungsional',
] as const;

export type KanwilUnit = (typeof KANWIL_UNITS)[number];

export const JABATAN_OPTIONS = [
  'Pelaksana',
  'Jabatan Fungsional',
  'Kasubbag Kepegawaian',
  'Kasubbag TURT',
  'Kasubbag Keuangan',
  'Kasubbag Penilaian Kinerja',
  'Kasi PPA IA',
  'Kasi PPA IB',
  'Kasi PPA IC',
  'Kasi PPA IIA',
  'Kasi PPA IIB',
  'Kasi PPA IIC',
  'Kasi Kepatuhan Internal',
  'Kasi SPB',
  'Kasi STA',
  'Kasi ASPLK',
  'Kasi PSAP',
  'Kasi PSAPD',
  'Kepala Seksi',
  'Kepala Subbagian',
  'Kepala Bidang',
  'Kepala Bagian',
  'Kepala Kanwil',
] as const;

export type Jabatan = (typeof JABATAN_OPTIONS)[number];

export const JABATAN_GROUPS: ReadonlyArray<{
  label: string;
  options: readonly Jabatan[];
}> = [
  {
    label: 'Pelaksana & Fungsional',
    options: ['Pelaksana', 'Jabatan Fungsional'],
  },
  {
    label: 'Subbagian (Bagian Umum)',
    options: [
      'Kasubbag Kepegawaian',
      'Kasubbag TURT',
      'Kasubbag Keuangan',
      'Kasubbag Penilaian Kinerja',
    ],
  },
  {
    label: 'Seksi (Bidang PPA I)',
    options: ['Kasi PPA IA', 'Kasi PPA IB', 'Kasi PPA IC'],
  },
  {
    label: 'Seksi (Bidang PPA II)',
    options: ['Kasi PPA IIA', 'Kasi PPA IIB', 'Kasi PPA IIC'],
  },
  {
    label: 'Seksi (Bidang PAPK)',
    options: ['Kasi ASPLK', 'Kasi PSAP', 'Kasi PSAPD'],
  },
  {
    label: 'Seksi (Bidang SKKI)',
    options: ['Kasi Kepatuhan Internal', 'Kasi SPB', 'Kasi STA'],
  },
  {
    label: 'Jabatan Struktural Lainnya',
    options: [
      'Kepala Seksi',
      'Kepala Subbagian',
      'Kepala Bidang',
      'Kepala Bagian',
      'Kepala Kanwil',
    ],
  },
];

export const REVIEWER_ROLES = [
  'admin',
  'kepala_kanwil',
  'bidang_skki',
  'bagian_umum',
  'bidang_ppa_1',
  'bidang_ppa_2',
  'bidang_papk',
] as const;

export type ReviewerRole = (typeof REVIEWER_ROLES)[number];

export const REVIEWER_ROLE_LABELS: Record<ReviewerRole, string> = {
  admin: 'Admin',
  kepala_kanwil: 'Kepala Kanwil',
  bidang_skki: 'Bidang SKKI',
  bagian_umum: 'Bagian Umum',
  bidang_ppa_1: 'Bidang PPA I',
  bidang_ppa_2: 'Bidang PPA II',
  bidang_papk: 'Bidang PAPK',
};

export const FULL_READER_ROLES: readonly ReviewerRole[] = ['admin', 'kepala_kanwil'];

export const UNIT_REVIEWER_ROLES: readonly ReviewerRole[] = [
  'bidang_skki',
  'bagian_umum',
  'bidang_ppa_1',
  'bidang_ppa_2',
  'bidang_papk',
];

export const ALL_AUTHORITY_ROLES = [
  'admin',
  'kepala_kanwil',
  'bidang_skki',
  'bagian_umum',
  'bidang_ppa_1',
  'bidang_ppa_2',
  'bidang_papk',
  'pegawai',
] as const;

export type AuthorityRole = (typeof ALL_AUTHORITY_ROLES)[number];

export const AUTHORITY_ROLE_LABELS: Record<AuthorityRole, string> = {
  admin: 'Admin',
  kepala_kanwil: 'Kepala Kanwil',
  bidang_skki: 'Bidang SKKI',
  bagian_umum: 'Bagian Umum',
  bidang_ppa_1: 'Bidang PPA I',
  bidang_ppa_2: 'Bidang PPA II',
  bidang_papk: 'Bidang PAPK',
  pegawai: 'Pegawai',
};

export const AUTHORITY_ROLE_DESCRIPTIONS: Record<AuthorityRole, string> = {
  admin: 'Membaca seluruh keluhan maupun saran & masukan serta mengelola akun & kewenangan user',
  kepala_kanwil: 'Membaca seluruh keluhan maupun saran & masukan, disposisi, tanggapan resmi & kelola user',
  bidang_skki: 'Hanya membaca keluhan maupun saran & masukan yang ditujukan atau didisposisikan ke Bidang SKKI',
  bagian_umum: 'Hanya membaca keluhan maupun saran & masukan yang ditujukan atau didisposisikan ke Bagian Umum',
  bidang_ppa_1: 'Hanya membaca keluhan maupun saran & masukan yang ditujukan atau didisposisikan ke Bidang PPA I',
  bidang_ppa_2: 'Hanya membaca keluhan maupun saran & masukan yang ditujukan atau didisposisikan ke Bidang PPA II',
  bidang_papk: 'Hanya membaca keluhan maupun saran & masukan yang ditujukan atau didisposisikan ke Bidang PAPK',
  pegawai: 'Menyampaikan keluhan atau saran & masukan ke pimpinan/Bidang pilihan & pantau laporan sendiri',
};

export const SUBMISSION_TYPES = ['keluhan', 'saran_masukan'] as const;
export type SubmissionType = (typeof SUBMISSION_TYPES)[number];
export type LegacySubmissionType = 'saran' | 'masukan';
export type StoredSubmissionType = SubmissionType | LegacySubmissionType;

export const SUBMISSION_TYPE_LABELS: Record<StoredSubmissionType, string> = {
  keluhan: 'Keluhan',
  saran_masukan: 'Saran & Masukan',
  saran: 'Saran & Masukan',
  masukan: 'Saran & Masukan',
};

export function normalizeSubmissionType(raw: string): SubmissionType {
  return raw === 'keluhan' ? 'keluhan' : 'saran_masukan';
}

export const SUBMISSION_CATEGORIES = [
  'Sarana & Prasarana',
  'Layanan Kepegawaian',
  'Tata Kelola & Kepatuhan',
  'Sistem Kerja & TI',
  'Kesejahteraan & Lingkungan Kerja',
  'Lainnya',
] as const;
export type SubmissionCategory = (typeof SUBMISSION_CATEGORIES)[number];

export const UNCERTAIN_TARGET_LEADERSHIP = 'Tidak yakin / Mohon diarahkan' as const;

export const TARGET_LEADERSHIP_OPTIONS = [
  'Kepala Kanwil',
  'Kepala Bagian Umum',
  'Kasubbag Kepegawaian',
  'Kasubbag TURT',
  'Kasubbag Keuangan',
  'Kasubbag Penilaian Kinerja',
  'Kepala Bidang PPA I',
  'Kasi PPA IA',
  'Kasi PPA IB',
  'Kasi PPA IC',
  'Kepala Bidang PPA II',
  'Kasi PPA IIA',
  'Kasi PPA IIB',
  'Kasi PPA IIC',
  'Kepala Bidang PAPK',
  'Kasi ASPLK',
  'Kasi PSAP',
  'Kasi PSAPD',
  'Kepala Bidang SKKI',
  'Kasi Kepatuhan Internal',
  'Kasi SPB',
  'Kasi STA',
  UNCERTAIN_TARGET_LEADERSHIP,
] as const;
export type TargetLeadership = (typeof TARGET_LEADERSHIP_OPTIONS)[number];

export type TargetUnitBucket =
  | 'Kepala Kanwil'
  | 'Bagian Umum'
  | 'Bidang PPA I'
  | 'Bidang PPA II'
  | 'Bidang PAPK'
  | 'Bidang SKKI'
  | 'Perlu Diarahkan';

export const TARGET_LEADERSHIP_GROUPS: ReadonlyArray<{
  label: string;
  unitKey: TargetUnitBucket;
  options: readonly TargetLeadership[];
}> = [
  {
    label: 'Pimpinan Kanwil',
    unitKey: 'Kepala Kanwil',
    options: ['Kepala Kanwil'],
  },
  {
    label: 'Bagian Umum',
    unitKey: 'Bagian Umum',
    options: [
      'Kepala Bagian Umum',
      'Kasubbag Kepegawaian',
      'Kasubbag TURT',
      'Kasubbag Keuangan',
      'Kasubbag Penilaian Kinerja',
    ],
  },
  {
    label: 'Bidang PPA I',
    unitKey: 'Bidang PPA I',
    options: [
      'Kepala Bidang PPA I',
      'Kasi PPA IA',
      'Kasi PPA IB',
      'Kasi PPA IC',
    ],
  },
  {
    label: 'Bidang PPA II',
    unitKey: 'Bidang PPA II',
    options: [
      'Kepala Bidang PPA II',
      'Kasi PPA IIA',
      'Kasi PPA IIB',
      'Kasi PPA IIC',
    ],
  },
  {
    label: 'Bidang PAPK',
    unitKey: 'Bidang PAPK',
    options: [
      'Kepala Bidang PAPK',
      'Kasi ASPLK',
      'Kasi PSAP',
      'Kasi PSAPD',
    ],
  },
  {
    label: 'Bidang SKKI',
    unitKey: 'Bidang SKKI',
    options: [
      'Kepala Bidang SKKI',
      'Kasi Kepatuhan Internal',
      'Kasi SPB',
      'Kasi STA',
    ],
  },
  {
    label: 'Belum Yakin Unit Tujuan',
    unitKey: 'Perlu Diarahkan',
    options: [UNCERTAIN_TARGET_LEADERSHIP],
  },
];

export const LEGACY_TARGET_LEADERSHIP_OPTIONS = [
  'Bagian Umum',
  'Bidang PPA I',
  'Bidang PPA II',
  'Bidang PAPK',
  'Bidang SKKI',
] as const;
export type LegacyTargetLeadership = (typeof LEGACY_TARGET_LEADERSHIP_OPTIONS)[number];
export type StoredTargetLeadership = TargetLeadership | LegacyTargetLeadership;

export const PRIORITY_LEVELS = ['Normal', 'Penting', 'Mendesak'] as const;
export type PriorityLevel = (typeof PRIORITY_LEVELS)[number];

export const SUBMISSION_STATUSES = [
  'Menunggu Telaah',
  'Dalam Proses',
  'Ditindaklanjuti',
  'Selesai',
] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];

export const HANDLED_BY_ROLES = [
  'Belum Ditentukan',
  'Kepala Kanwil',
  'Administrator',
  'Bidang SKKI',
  'Bagian Umum',
  'Bidang PPA I',
  'Bidang PPA II',
  'Bidang PAPK',
] as const;
export type HandledByRole = (typeof HANDLED_BY_ROLES)[number];

export type ResponseRoleLabel =
  | 'Kepala Kanwil'
  | 'Administrator'
  | 'Bidang SKKI'
  | 'Bagian Umum'
  | 'Bidang PPA I'
  | 'Bidang PPA II'
  | 'Bidang PAPK'
  | 'Pegawai Pelapor';

export type ResponseVisibility = 'author' | 'internal';

// Volumetric bounds synchronized verbatim with firebase-blueprint.json & firestore.rules
export const FIELD_LIMITS = {
  usernameMin: 1,
  usernameMax: 55,
  displayNameMin: 2,
  displayNameMax: 120,
  emailMin: 5,
  emailMax: 160,
  nipMax: 30,
  titleMin: 5,
  titleMax: 160,
  descriptionMin: 15,
  descriptionMax: 4000,
  messageMin: 2,
  messageMax: 3000,
  nipPattern: /^[0-9\s-]*$/,
  idPattern: /^[a-zA-Z0-9_-]+$/,
  ticketPattern: /^DJPB-[0-9]{4}-[A-Z0-9]{4,8}$/,
} as const;

export interface EmployeeProfile {
  uid: string;
  displayName: string;
  email: string;
  unit: KanwilUnit;
  jabatan?: Jabatan;
  nip: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface AuthorizedReviewer {
  uid: string;
  email: string;
  displayName: string;
  role: ReviewerRole;
  unitLabel: string;
  inviteId: string;
  assignedBy: string;
  assignedAt: Timestamp;
}

export interface ReviewerInvite {
  id: string;
  email: string;
  displayName: string;
  role: AuthorityRole;
  unit: KanwilUnit;
  jabatan?: Jabatan;
  nip: string;
  createdBy: string;
  createdAt: Timestamp;
}

export interface Submission {
  id: string;
  ticketCode: string;
  authorId: string;
  isAnonymous: boolean;
  senderDisplayName: string;
  senderUnit: string;
  type: StoredSubmissionType;
  category: SubmissionCategory;
  targetLeadership: StoredTargetLeadership;
  priority: PriorityLevel;
  title?: string;
  description: string;
  status: SubmissionStatus;
  handledByRole: HandledByRole;
  handledByName: string;
  hasOfficialResponse: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export function getSubmissionExcerpt(
  submission: Pick<Submission, 'title' | 'description'>,
  maxLength = 110
): string {
  const legacyTitle = submission.title?.trim();
  if (legacyTitle) return legacyTitle;
  const normalizedDesc = (submission.description || '').replace(/\s+/g, ' ').trim();
  if (!normalizedDesc) return 'Tanpa uraian';
  if (normalizedDesc.length <= maxLength) return normalizedDesc;
  return `${normalizedDesc.slice(0, maxLength - 1).trimEnd()}…`;
}

export interface SubmissionResponse {
  id: string;
  submissionId: string;
  authorId: string;
  senderName: string;
  senderRoleLabel: ResponseRoleLabel;
  visibility: ResponseVisibility;
  message: string;
  createdAt: Timestamp;
  updatedAt?: Timestamp;
}

function encodeHexUtf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function decodeHexUtf8(hex: string): string | null {
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) return null;
  try {
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < hex.length; i += 2) {
      bytes[i / 2] = parseInt(hex.slice(i, i + 2), 16);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

export function normalizeUsernameInput(raw: string): string {
  return raw.trim();
}

export function isValidUsernameOrEmailInput(raw: string): boolean {
  const clean = normalizeUsernameInput(raw);
  if (!clean) return false;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    return clean.length >= FIELD_LIMITS.emailMin && clean.length <= FIELD_LIMITS.emailMax;
  }
  return clean.length >= FIELD_LIMITS.usernameMin && clean.length <= FIELD_LIMITS.usernameMax;
}

export function usernameToDirectoryKey(raw: string): string {
  const lower = normalizeUsernameInput(raw).toLowerCase();
  if (!lower) return '';
  return `u_${encodeHexUtf8(lower)}`;
}

export function createSaltedAuthEmail(raw: string): string {
  const lower = normalizeUsernameInput(raw).toLowerCase();
  if (!lower) return '';
  if (lower === BOOTSTRAPPED_ADMIN_USERNAME) {
    return BOOTSTRAPPED_ADMIN_INTERNAL_EMAIL;
  }
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let salt = '';
  for (let i = 0; i < 6; i += 1) {
    salt += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `u2_${salt}_${encodeHexUtf8(lower)}@${INTERNAL_AUTH_DOMAIN}`;
}

export function usernameToAuthEmail(raw: string): string {
  const clean = normalizeUsernameInput(raw);
  if (!clean) return '';
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    return clean.toLowerCase();
  }
  const lower = clean.toLowerCase();
  // Preserve direct mapping for standard ASCII usernames (e.g. "admin", "budi.santoso")
  if (
    /^[a-z0-9_-]+(?:\.[a-z0-9_-]+)*$/.test(lower) &&
    !lower.startsWith('u_') &&
    !lower.startsWith('u2_')
  ) {
    return `${lower}@${INTERNAL_AUTH_DOMAIN}`;
  }
  // Reversible UTF-8 hex encoding for free-form usernames (spaces, symbols, leading/trailing dots, etc.)
  return `u_${encodeHexUtf8(lower)}@${INTERNAL_AUTH_DOMAIN}`;
}

export function authEmailToDisplayUsername(email?: string | null): string {
  if (!email) return '';
  const clean = email.trim().toLowerCase();
  const suffix = `@${INTERNAL_AUTH_DOMAIN}`;
  if (clean.endsWith(suffix)) {
    const localPart = clean.slice(0, -suffix.length);
    if (localPart.startsWith('u2_')) {
      const rest = localPart.slice(3);
      const sepIdx = rest.indexOf('_');
      if (sepIdx > 0) {
        const decoded = decodeHexUtf8(rest.slice(sepIdx + 1));
        if (decoded !== null) return decoded;
      }
    }
    if (localPart.startsWith('u_')) {
      const decoded = decodeHexUtf8(localPart.slice(2));
      if (decoded !== null) return decoded;
    }
    return localPart;
  }
  return clean;
}

export function isInternalAuthEmail(email?: string | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase().endsWith(`@${INTERNAL_AUTH_DOMAIN}`);
}

export function normalizeAuthPassword(raw: string): string {
  // Firebase Authentication requires >= 6 characters; pad transparently when user chooses a shorter free-form password
  if (raw.length > 0 && raw.length < 6) {
    return `sikap#${raw}#${raw.length}`;
  }
  return raw;
}

export function roleToUnit(role: AuthorityRole): KanwilUnit {
  switch (role) {
    case 'kepala_kanwil':
      return 'Kepala Kanwil';
    case 'bidang_skki':
      return 'Bidang SKKI';
    case 'bagian_umum':
      return 'Bagian Umum';
    case 'bidang_ppa_1':
      return 'Bidang PPA I';
    case 'bidang_ppa_2':
      return 'Bidang PPA II';
    case 'bidang_papk':
      return 'Bidang PAPK';
    case 'admin':
      return 'Kepala Kanwil';
    default:
      return 'Bagian Umum';
  }
}

export function generateTicketCode(): string {
  const year = new Date().getFullYear();
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `DJPB-${year}-${suffix}`;
}

export function generateSafeId(prefix = 'id'): string {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let suffix = '';
  for (let i = 0; i < 16; i += 1) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `${prefix}_${suffix}`;
}

export function formatIndonesianDate(ts?: Timestamp | null): string {
  if (!ts || typeof ts.toDate !== 'function') return '—';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(ts.toDate());
}

export function formatShortDate(ts?: Timestamp | null): string {
  if (!ts || typeof ts.toDate !== 'function') return '—';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(ts.toDate());
}

export function normalizeTargetLeadership(raw: string): TargetLeadership {
  switch (raw) {
    case 'Bagian Umum':
      return 'Kepala Bagian Umum';
    case 'Bidang PPA I':
      return 'Kepala Bidang PPA I';
    case 'Bidang PPA II':
      return 'Kepala Bidang PPA II';
    case 'Bidang PAPK':
      return 'Kepala Bidang PAPK';
    case 'Bidang SKKI':
      return 'Kepala Bidang SKKI';
    case 'Kepala Kanwil':
    case 'Kepala Bagian Umum':
    case 'Kasubbag Kepegawaian':
    case 'Kasubbag TURT':
    case 'Kasubbag Keuangan':
    case 'Kasubbag Penilaian Kinerja':
    case 'Kepala Bidang PPA I':
    case 'Kasi PPA IA':
    case 'Kasi PPA IB':
    case 'Kasi PPA IC':
    case 'Kepala Bidang PPA II':
    case 'Kasi PPA IIA':
    case 'Kasi PPA IIB':
    case 'Kasi PPA IIC':
    case 'Kepala Bidang PAPK':
    case 'Kasi ASPLK':
    case 'Kasi PSAP':
    case 'Kasi PSAPD':
    case 'Kepala Bidang SKKI':
    case 'Kasi Kepatuhan Internal':
    case 'Kasi SPB':
    case 'Kasi STA':
    case UNCERTAIN_TARGET_LEADERSHIP:
      return raw;
    default:
      return 'Kepala Kanwil';
  }
}

export function targetLeadershipToParentUnit(
  raw: string
): 'Kepala Kanwil' | 'Bagian Umum' | 'Bidang PPA I' | 'Bidang PPA II' | 'Bidang PAPK' | 'Bidang SKKI' {
  switch (normalizeTargetLeadership(raw)) {
    case 'Kepala Bagian Umum':
    case 'Kasubbag Kepegawaian':
    case 'Kasubbag TURT':
    case 'Kasubbag Keuangan':
    case 'Kasubbag Penilaian Kinerja':
      return 'Bagian Umum';
    case 'Kepala Bidang PPA I':
    case 'Kasi PPA IA':
    case 'Kasi PPA IB':
    case 'Kasi PPA IC':
      return 'Bidang PPA I';
    case 'Kepala Bidang PPA II':
    case 'Kasi PPA IIA':
    case 'Kasi PPA IIB':
    case 'Kasi PPA IIC':
      return 'Bidang PPA II';
    case 'Kepala Bidang PAPK':
    case 'Kasi ASPLK':
    case 'Kasi PSAP':
    case 'Kasi PSAPD':
      return 'Bidang PAPK';
    case 'Kepala Bidang SKKI':
    case 'Kasi Kepatuhan Internal':
    case 'Kasi SPB':
    case 'Kasi STA':
      return 'Bidang SKKI';
    case 'Kepala Kanwil':
    case UNCERTAIN_TARGET_LEADERSHIP:
    default:
      return 'Kepala Kanwil';
  }
}

export function targetLeadershipQueryValues(unitLabel: string): string[] {
  switch (unitLabel) {
    case 'Kepala Kanwil':
      return ['Kepala Kanwil'];
    case 'Bagian Umum':
      return [
        'Kepala Bagian Umum',
        'Bagian Umum',
        'Kasubbag Kepegawaian',
        'Kasubbag TURT',
        'Kasubbag Keuangan',
        'Kasubbag Penilaian Kinerja',
      ];
    case 'Bidang PPA I':
      return [
        'Kepala Bidang PPA I',
        'Bidang PPA I',
        'Kasi PPA IA',
        'Kasi PPA IB',
        'Kasi PPA IC',
      ];
    case 'Bidang PPA II':
      return [
        'Kepala Bidang PPA II',
        'Bidang PPA II',
        'Kasi PPA IIA',
        'Kasi PPA IIB',
        'Kasi PPA IIC',
      ];
    case 'Bidang PAPK':
      return [
        'Kepala Bidang PAPK',
        'Bidang PAPK',
        'Kasi ASPLK',
        'Kasi PSAP',
        'Kasi PSAPD',
      ];
    case 'Bidang SKKI':
      return [
        'Kepala Bidang SKKI',
        'Bidang SKKI',
        'Kasi Kepatuhan Internal',
        'Kasi SPB',
        'Kasi STA',
      ];
    default:
      return [unitLabel, `Kepala ${unitLabel}`];
  }
}

export function matchesUnitLeadershipTarget(
  targetLeadership: string,
  handledByRole: string,
  unitLabel: string | null
): boolean {
  if (!unitLabel) return false;
  return (
    targetLeadershipQueryValues(unitLabel).includes(targetLeadership) ||
    handledByRole === unitLabel
  );
}

export function targetLeadershipToHandledByRole(raw: string): HandledByRole {
  return targetLeadershipToParentUnit(raw);
}

export function suggestedRoleForJabatanAndUnit(
  jabatan?: Jabatan,
  unit?: KanwilUnit
): ReviewerRole | null {
  if (jabatan === 'Kepala Kanwil') return 'kepala_kanwil';
  if (jabatan === 'Kepala Bagian') {
    switch (unit) {
      case 'Bidang SKKI':
        return 'bidang_skki';
      case 'Bidang PPA I':
        return 'bidang_ppa_1';
      case 'Bidang PPA II':
        return 'bidang_ppa_2';
      case 'Bidang PAPK':
        return 'bidang_papk';
      default:
        return 'bagian_umum';
    }
  }
  if (jabatan === 'Kepala Bidang') {
    switch (unit) {
      case 'Bagian Umum':
        return 'bagian_umum';
      case 'Bidang SKKI':
        return 'bidang_skki';
      case 'Bidang PPA I':
        return 'bidang_ppa_1';
      case 'Bidang PPA II':
        return 'bidang_ppa_2';
      case 'Bidang PAPK':
        return 'bidang_papk';
      default:
        return null;
    }
  }
  return null;
}

export function suggestedUnitForJabatan(jabatan: Jabatan): KanwilUnit | null {
  switch (jabatan) {
    case 'Kepala Kanwil':
      return 'Kepala Kanwil';
    case 'Kepala Bagian':
    case 'Kasubbag Kepegawaian':
    case 'Kasubbag TURT':
    case 'Kasubbag Keuangan':
    case 'Kasubbag Penilaian Kinerja':
      return 'Bagian Umum';
    case 'Kasi PPA IA':
    case 'Kasi PPA IB':
    case 'Kasi PPA IC':
      return 'Bidang PPA I';
    case 'Kasi PPA IIA':
    case 'Kasi PPA IIB':
    case 'Kasi PPA IIC':
      return 'Bidang PPA II';
    case 'Kasi ASPLK':
    case 'Kasi PSAP':
    case 'Kasi PSAPD':
      return 'Bidang PAPK';
    case 'Kasi Kepatuhan Internal':
    case 'Kasi SPB':
    case 'Kasi STA':
      return 'Bidang SKKI';
    case 'Jabatan Fungsional':
      return 'Jabatan Fungsional';
    default:
      return null;
  }
}

export const RESPONSE_SLA_DAYS = 2;
export const RESPONSE_SLA_MS = RESPONSE_SLA_DAYS * 24 * 60 * 60 * 1000;

export interface SubmissionSlaInfo {
  needsFollowUp: boolean;
  isOverdue: boolean;
  isDueSoon: boolean;
  deadlineDate: Date | null;
  remainingMs: number;
  statusLabel: string;
  shortLabel: string;
}

export function formatIndonesianDateTime(date: Date): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function getSubmissionSlaInfo(
  submission: Pick<Submission, 'createdAt' | 'status' | 'hasOfficialResponse'>,
  nowMs = Date.now()
): SubmissionSlaInfo {
  const needsFollowUp = submission.status !== 'Selesai' && !submission.hasOfficialResponse;
  const createdMs = submission.createdAt?.toMillis?.();

  if (!createdMs) {
    return {
      needsFollowUp,
      isOverdue: false,
      isDueSoon: false,
      deadlineDate: null,
      remainingMs: RESPONSE_SLA_MS,
      statusLabel: `Tindak lanjuti paling lambat ${RESPONSE_SLA_DAYS} hari sejak penyampaian`,
      shortLabel: `Batas maks. ${RESPONSE_SLA_DAYS} hari`,
    };
  }

  const deadlineMs = createdMs + RESPONSE_SLA_MS;
  const deadlineDate = new Date(deadlineMs);
  const remainingMs = deadlineMs - nowMs;

  if (!needsFollowUp) {
    return {
      needsFollowUp: false,
      isOverdue: false,
      isDueSoon: false,
      deadlineDate,
      remainingMs,
      statusLabel: submission.hasOfficialResponse
        ? 'Tanggapan resmi telah dikirim'
        : 'Tindak lanjut telah selesai',
      shortLabel: 'Sudah ditindaklanjuti',
    };
  }

  if (remainingMs <= 0) {
    const overdueHours = Math.max(1, Math.floor(Math.abs(remainingMs) / (60 * 60 * 1000)));
    const overdueDays = Math.floor(overdueHours / 24);
    const remHours = overdueHours % 24;
    const durationText =
      overdueDays > 0
        ? `${overdueDays} hari${remHours > 0 ? ` ${remHours} jam` : ''}`
        : `${overdueHours} jam`;
    return {
      needsFollowUp: true,
      isOverdue: true,
      isDueSoon: false,
      deadlineDate,
      remainingMs,
      statusLabel: `Melewati batas ${RESPONSE_SLA_DAYS} hari (${durationText}) · Segera tindak lanjuti`,
      shortLabel: `Terlambat > ${RESPONSE_SLA_DAYS} hari`,
    };
  }

  const totalHours = Math.max(1, Math.ceil(remainingMs / (60 * 60 * 1000)));
  const daysLeft = Math.floor(totalHours / 24);
  const hoursLeft = totalHours % 24;
  const remainingText =
    daysLeft > 0
      ? `${daysLeft} hari${hoursLeft > 0 ? ` ${hoursLeft} jam` : ''}`
      : `${totalHours} jam`;
  const isDueSoon = remainingMs <= 24 * 60 * 60 * 1000;

  return {
    needsFollowUp: true,
    isOverdue: false,
    isDueSoon,
    deadlineDate,
    remainingMs,
    statusLabel: `Tindak lanjuti paling lambat ${RESPONSE_SLA_DAYS} hari (sisa ${remainingText})`,
    shortLabel: `Batas ${RESPONSE_SLA_DAYS} hari · Sisa ${remainingText}`,
  };
}

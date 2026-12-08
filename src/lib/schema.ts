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
  admin: 'Membaca seluruh keluhan masuk serta mengelola akun & kewenangan user',
  kepala_kanwil: 'Membaca seluruh keluhan/saran/masukan, disposisi, tanggapan resmi & kelola user',
  bidang_skki: 'Hanya membaca keluhan/masukan yang ditujukan atau didisposisikan ke Bidang SKKI',
  bagian_umum: 'Hanya membaca keluhan/masukan yang ditujukan atau didisposisikan ke Bagian Umum',
  bidang_ppa_1: 'Hanya membaca keluhan/masukan yang ditujukan atau didisposisikan ke Bidang PPA I',
  bidang_ppa_2: 'Hanya membaca keluhan/masukan yang ditujukan atau didisposisikan ke Bidang PPA II',
  bidang_papk: 'Hanya membaca keluhan/masukan yang ditujukan atau didisposisikan ke Bidang PAPK',
  pegawai: 'Menyampaikan keluhan/saran/masukan ke pimpinan atau Bidang pilihan & pantau laporan sendiri',
};

export const SUBMISSION_TYPES = ['keluhan', 'saran', 'masukan'] as const;
export type SubmissionType = (typeof SUBMISSION_TYPES)[number];

export const SUBMISSION_TYPE_LABELS: Record<SubmissionType, string> = {
  keluhan: 'Keluhan',
  saran: 'Saran',
  masukan: 'Masukan',
};

export const SUBMISSION_CATEGORIES = [
  'Sarana & Prasarana',
  'Layanan Kepegawaian',
  'Tata Kelola & Kepatuhan',
  'Sistem Kerja & TI',
  'Kesejahteraan & Lingkungan Kerja',
  'Lainnya',
] as const;
export type SubmissionCategory = (typeof SUBMISSION_CATEGORIES)[number];

export const TARGET_LEADERSHIP_OPTIONS = [
  'Kepala Kanwil',
  'Bidang SKKI',
  'Bagian Umum',
  'Bidang PPA I',
  'Bidang PPA II',
  'Bidang PAPK',
] as const;
export type TargetLeadership = (typeof TARGET_LEADERSHIP_OPTIONS)[number];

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
  type: SubmissionType;
  category: SubmissionCategory;
  targetLeadership: TargetLeadership;
  priority: PriorityLevel;
  title: string;
  description: string;
  status: SubmissionStatus;
  handledByRole: HandledByRole;
  handledByName: string;
  hasOfficialResponse: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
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

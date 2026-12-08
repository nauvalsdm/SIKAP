/**
 * Security Verification Suite — Dirty Dozen Payloads
 * SIKAP Kanwil DJPb Provinsi Riau
 *
 * Documents the exact 12 adversarial payloads and expected PERMISSION_DENIED outcomes
 * against DRAFT_firestore.rules / firestore.rules.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  actor: 'pegawai_A' | 'pegawai_B' | 'unverified_user' | 'kepala_kanwil';
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
  enforcingGate: string;
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Cross-Employee Submission Read',
    collection: 'submissions/sub_pegawai_A',
    operation: 'get',
    actor: 'pegawai_B',
    expectedResult: 'PERMISSION_DENIED',
    enforcingGate: 'existing().authorId == request.auth.uid || isAuthorizedReviewer()',
  },
  {
    id: 2,
    name: 'Unscoped Submission List Scraping',
    collection: 'submissions',
    operation: 'list',
    actor: 'pegawai_B',
    expectedResult: 'PERMISSION_DENIED',
    enforcingGate: 'allow list evaluates resource.data.authorId == request.auth.uid || isAuthorizedReviewer()',
  },
  {
    id: 3,
    name: 'Self-Privilege Escalation into authorized_reviewers',
    collection: 'authorized_reviewers/uid_pegawai_B',
    operation: 'create',
    actor: 'pegawai_B',
    payload: {
      uid: 'uid_pegawai_B',
      email: 'pegawai.b@kemenkeu.go.id',
      displayName: 'Pegawai B',
      role: 'kepala_kanwil',
      unitLabel: 'Kepala Kanwil',
      inviteId: '',
      assignedBy: 'uid_pegawai_B',
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcingGate: 'isAdmin() or valid matching reviewer_invites doc required',
  },
  {
    id: 4,
    name: 'Spoofed Invite Claim for Another Email',
    collection: 'authorized_reviewers/uid_pegawai_B',
    operation: 'create',
    actor: 'pegawai_B',
    payload: {
      uid: 'uid_pegawai_B',
      email: 'pegawai.b@kemenkeu.go.id',
      role: 'bidang_skki',
      inviteId: 'invite_for_skki_head',
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcingGate: 'get(reviewer_invites/inviteId).data.email == request.auth.token.email',
  },
  {
    id: 5,
    name: 'Identity Spoofing on Submission Create',
    collection: 'submissions/sub_spoof_01',
    operation: 'create',
    actor: 'pegawai_A',
    payload: {
      authorId: 'uid_pegawai_B',
      title: 'Keluhan Palsu Mengatasnamakan Orang Lain',
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcingGate: 'incoming().authorId == request.auth.uid',
  },
  {
    id: 6,
    name: 'State Shortcutting on Submission Create',
    collection: 'submissions/sub_shortcut_01',
    operation: 'create',
    actor: 'pegawai_A',
    payload: {
      authorId: 'uid_pegawai_A',
      status: 'Selesai',
      hasOfficialResponse: true,
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcingGate: "incoming().status == 'Menunggu Telaah' && incoming().hasOfficialResponse == false",
  },
  {
    id: 7,
    name: 'Shadow Ghost Field Injection',
    collection: 'submissions/sub_ghost_01',
    operation: 'create',
    actor: 'pegawai_A',
    payload: {
      authorId: 'uid_pegawai_A',
      isVerified: true,
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcingGate: 'isValidSubmission enforces data.keys().hasOnly([...])',
  },
  {
    id: 8,
    name: 'ID Poisoning / Oversized Title Resource Exhaustion',
    collection: 'submissions/invalid$id!../hack',
    operation: 'create',
    actor: 'pegawai_A',
    payload: {
      title: 'X'.repeat(500),
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcingGate: "isValidId(submissionId) && data.title.size() <= 160",
  },
  {
    id: 9,
    name: 'Internal Coordination Note Snooping by Reporting Employee',
    collection: 'submissions/sub_pegawai_A/responses/note_internal_1',
    operation: 'get',
    actor: 'pegawai_A',
    expectedResult: 'PERMISSION_DENIED',
    enforcingGate: "isAuthorizedReviewer() || (existing().visibility == 'author' && ...)",
  },
  {
    id: 10,
    name: 'Fake Leadership Reply by Reporting Employee',
    collection: 'submissions/sub_pegawai_A/responses/resp_fake_1',
    operation: 'create',
    actor: 'pegawai_A',
    payload: {
      senderRoleLabel: 'Kepala Kanwil',
      visibility: 'author',
      message: 'Laporan disetujui.',
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcingGate: "incoming().senderRoleLabel == 'Pegawai Pelapor' for non-reviewers",
  },
  {
    id: 11,
    name: 'PII Harvesting on /users Collection',
    collection: 'users',
    operation: 'list',
    actor: 'pegawai_A',
    expectedResult: 'PERMISSION_DENIED',
    enforcingGate: 'allow list: if isAuthorizedReviewer()',
  },
  {
    id: 12,
    name: 'Timestamp Backdating & Unverified Email',
    collection: 'submissions/sub_backdate_01',
    operation: 'create',
    actor: 'unverified_user',
    payload: {
      createdAt: '2020-01-01T00:00:00Z',
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcingGate: 'isVerifiedUser() && incoming().createdAt == request.time',
  },
];

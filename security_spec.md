# Security Specification — SIKAP Kanwil DJPb Provinsi Riau

## 1. Data Invariants
1. **Employee Access Scope**: Every authenticated employee can create submissions and read/list *only* their own submissions (`authorId == request.auth.uid`). They can never read, list, update, or delete another employee's submission.
2. **Restricted Leadership Access**: Only authorized users present in `/authorized_reviewers/{uid}` with `role in ['admin', 'kepala_kanwil']` (plus the bootstrapped system admin) can open (`get`), browse (`list`), triage (`update`), and respond to all employee submissions. Unit/Sub-unit reviewers (`bagian_umum`, `bidang_skki`, `bidang_ppa_1`, `bidang_ppa_2`, `bidang_papk`, plus the 16 `kasubbag_*` and `kasi_*` roles) can only read, triage, and respond to submissions addressed (`targetLeadership`) or dispositioned (`handledByRole`) to their own scope (parent unit heads retain oversight over their child Subbagian/Seksi).
3. **Scoped Self-Activation vs Protected Full Access**: Regular employees (`Pelaksana`, `Jabatan Fungsional`) cannot grant themselves leadership privileges unless a valid matching `/reviewer_invites/{inviteId}` document exists with `email == request.auth.token.email`. Self-registered unit/sub-unit leadership (`Kepala Bidang`, `Kepala Bagian`, `Kasubbag`, `Kasi`) can automatically activate ONLY their matching `isValidUnitReviewerRole` scope consistent with their `/users/{uid}` profile (`jabatan` & `unit`), while `admin` and `kepala_kanwil` strictly require Admin/bootstrap/invite activation.
4. **Master Gate & Response Isolation**: `/submissions/{submissionId}/responses/{responseId}` requires the parent submission to exist. Responses marked `visibility: 'internal'` can ONLY be read/listed by authorized reviewers within their allowed submission scope, never by the reporting employee.
5. **Temporal Integrity & Immutability**: `createdAt` and `updatedAt` must equal `request.time`. Immutable identity/origin fields (`authorId`, `ticketCode`, `isAnonymous`, `senderDisplayName`, `senderUnit`, `createdAt`) cannot be altered after creation.
6. **Terminal State Locking**: Once a submission reaches `status == 'Selesai'`, non-admin reviewers and employees cannot modify it further (only `isAdmin()` can reopen/correct a closed submission).

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Cross-Employee Read**: Regular employee B calls `getDoc(doc(db, 'submissions', subOfEmployeeA))` -> `PERMISSION_DENIED`.
2. **Unscoped List Scraping**: Regular employee calls `getDocs(collection(db, 'submissions'))` without `where('authorId', '==', uid)` -> `PERMISSION_DENIED`.
3. **Self-Privilege Escalation**: Regular employee writes `/authorized_reviewers/{myUid}` with `{ role: 'kepala_kanwil', inviteId: '' }` -> `PERMISSION_DENIED`.
4. **Spoofed Invite Claim**: Regular employee writes `/authorized_reviewers/{myUid}` referencing an invite meant for another email -> `PERMISSION_DENIED`.
5. **Identity Spoofing on Submission**: Employee A submits a complaint with `authorId: 'employeeB_uid'` -> `PERMISSION_DENIED`.
6. **State Shortcutting on Create**: Employee submits a new complaint pre-marked with `status: 'Selesai'` or `hasOfficialResponse: true` -> `PERMISSION_DENIED`.
7. **Shadow Ghost Field Injection**: Employee submits a complaint with an extra undeclared field `isVerified: true` -> `PERMISSION_DENIED`.
8. **ID Poisoning / Resource Exhaustion**: Attacker creates `/submissions/` with a 200-char ID or invalid characters (`../hack`) or 10KB title -> `PERMISSION_DENIED`.
9. **Internal Note Snooping**: Employee A tries to read `/submissions/{subA}/responses/{internalNoteId}` where `visibility == 'internal'` -> `PERMISSION_DENIED`.
10. **Fake Leadership Reply**: Employee A posts a response on their own submission with `senderRoleLabel: 'Kepala Kanwil'` -> `PERMISSION_DENIED`.
11. **PII Harvesting on `/users`**: Regular employee tries to `getDocs(collection(db, 'users'))` to scrape colleague NIPs and emails -> `PERMISSION_DENIED`.
12. **Timestamp Backdating & Unverified Email**: User with `email_verified: false` or client-forged `createdAt: new Date('2020-01-01')` attempts write -> `PERMISSION_DENIED`.

# Smart Attendance — Security Specification & Threat Matrix

## Core Invariants
1. **Default Deny**: All unspecified Firestore paths and unauthenticated requests are denied (`allow read, write: if false;`).
2. **Verified Email Identity & Allowlist Only**: No public sign-up. Users must sign in with a verified Google email (`request.auth.token.email_verified == true`) matching either an Admin-created `invites/{email}` record or the bootstrap admin email stored in the client-inaccessible `/system/bootstrap` document (created manually in the Firebase Console; zero personal emails hardcoded in source).
3. **Immediate Deactivation Lockout**: Every rule checks `isActiveUser()`, reading `/users/$(request.auth.uid).data.active == true`. Deactivated accounts immediately lose access to all collections.
4. **No Client-Controlled Privilege Escalation**: Users cannot write their own `name`, `role`, `active`, `departmentId`, `email`, `studentCode`, or `uid` on `/users/{uid}`. Self-updates use a strict allowlist of UI preferences (`preferredLanguage`, `theme`, `guideDismissed`, `updatedAt`). First-time account linking forces `role` and `departmentId` to match `/invites/{email}` exactly.
5. **Strict Role & Ownership Scoping**:
   - **Admin**: Full CRUD on operational metadata, users, invites, classes, enrolments, timetable, settings; read-only on append-only audit logs.
   - **HoD**: Read own department (`departmentId == userDept()`), approve/reject pending leave requests in own department (review fields only), and mark matching session attendance records as `leave`.
   - **Lecturer**: Read/manage only classes where `lecturerUid == request.auth.uid`; manage sessions where `lecturerUid == request.auth.uid` or `substituteUid == request.auth.uid`.
   - **Substitute Lecturer**: Access strictly scoped to the single session document, its `private/qr` rotating secret, and its records where `substituteUid == request.auth.uid`. Cannot create sessions, cannot view other sessions or classes, cannot reassign substitutes.
   - **Class Monitor**: Can draft sessions (`status == 'draft'`) and draft attendance records for assigned class (`monitorUid == request.auth.uid`). Cannot submit/confirm sessions (`status == 'submitted'`) or modify open/submitted sessions.
   - **Student**: Can only read own enrolments, own attendance records, own leave requests, and classes they are enrolled in. Can NEVER read or write `sessions/{sessionId}/private/qr`. Can only `create` (never `update` or `delete`) their own QR check-in record once per open session with an exact 21-field whitelist. Leave requests verify `lecturerUid` and `departmentId` against the class document and `studentName` against `/users/{uid}`.
   - **Scoped Notifications**: Staff can notify only recipients in their own class, session, or department (Admins may notify any existing user). Students can notify only the lecturer of a leave request they own (`leaveRequestId` verified in rules).
6. **Firestore-Enforced Rotating QR Check-In** (No Server-Side Firestore IAM Required):
   - The primary lecturer or assigned substitute of an `open` session writes a 32–256 char random `code`, `expiresAt` (`request.time < expiresAt <= request.time + 45s`), and `updatedAt == request.time` to `sessions/{sessionId}/private/qr` every 30 seconds. Students can never read or list this document.
   - The QR code encodes JSON `{ sessionId, code }`.
   - On student `create` to `attendanceRecords/{recordId}`, Firestore Security Rules use `get()` on both `sessions/{sessionId}` and `sessions/{sessionId}/private/qr` to verify:
     - `recordId == sessionId + '__' + authEmail()`
     - `studentUid == request.auth.uid`, `studentEmail == authEmail()`, `markedByUid == request.auth.uid`, `studentName` & `studentCode` match `/users/{uid}`
     - Student is actively enrolled in `session.classId`
     - `session.status == 'open'` and all copied session metadata fields match
     - `qrCode == qr.code` and `qr.expiresAt > request.time`
     - `status` is strictly `'present'` or `'late'`, matching `request.time <= session.openedAtTs + duration.value(session.lateThresholdMinutes, 'm') ? 'present' : 'late'`
     - `openedAtTs` is server-stamped (`== request.time`) when opening a session and immutable thereafter
     - `checkedInAt == request.time` and `updatedAt == request.time`
     - `method == 'qr'`, `version == 1`, and **exact 21-field whitelist** (`hasAll` + `hasOnly`, rejecting any extra fields).
   - Express routes `/api/qr/sign` and `/api/qr/verify` and `qrReceiptSig` have been removed so there is no misleading client-trustable receipt layer.
7. **Append-Only Role-Scoped Audit Trail**: `/auditLogs/{logId}` allows `create` only by active users attributing `actorUid == request.auth.uid`, `actorRole == activeRole()`, a role-allowed `action`, and `createdAt == request.time`; unconditionally denies `update` and `delete`.
8. **Optimistic Concurrency & Mandatory Correction Reason**: Updates to `sessions` require `version == resource.data.version + 1`. Staff `attendanceRecords` create/update verify active enrolment and immutable session/enrolment identity fields (`classId`, `departmentId`, `lecturerUid`, `substituteUid`, `monitorUid`, `studentUid`, `studentEmail`), require increasing `version`, and require a non-empty `correctionReason` for post-submission edits.
9. **Express API Controls & Honest Starter-Tier Scope**:
   - Firebase ID token verification (`firebase-admin/auth`) on protected `/api/*` endpoints.
   - Rate limiting, strict security headers (iframe-compatible; omits `X-Frame-Options`), Zod schema validation, and CSV formula-injection neutralization (`=`, `+`, `-`, `@`, `\t`, `\r`).
   - **`/api/export/csv` note**: On AI Studio Google-hosted Starter Tier projects, Express does NOT have server-side Firestore IAM access, so it cannot read `/users/{uid}` to enforce roles itself. Accordingly, `/api/export/csv` is a **stateless formula-injection sanitizer** over rows the authenticated caller already holds (data read authorization is enforced by `firestore.rules`). It also rejects smuggled `role`/`isAdmin` fields, and supports an optional `getUserRole(uid)` hook that restricts export to `['admin', 'hod', 'lecturer']` (HTTP `403` otherwise) on self-hosted deployments with Admin Firestore IAM.

## Verified Security Scenarios
- **Firestore Emulator Suite (`tests/firestore.rules.test.ts`)**:
  - Primary lecturer & assigned substitute can write `sessions/{id}/private/qr`; unrelated lecturer, monitor, and student are denied.
  - Students cannot read or list `sessions/{id}/private/qr`.
  - QR expiry > 45s and tampering with `openedAtTs` on an open session are denied.
  - Enrolled student QR check-in succeeds on-time (`status: 'present'`) and after late threshold (`status: 'late'`).
  - Denied: missing code, wrong code, expired code, forged status, another student's ID/UID/email, unenrolled student, draft/submitted session, client-supplied timestamp, extra field, duplicate create, student update, deactivated student.
- **Express API Suite (`tests/security.test.ts`)**:
  - Missing/invalid ID token (`401`), unverified email (`403`).
  - Removed `/api/qr/sign` and `/api/qr/verify` return `404`.
  - Smuggled `role` claim rejected on `/api/export/csv` (`403`).
  - With `getUserRole` hook configured, `/api/export/csv` denies students (`403`) and permits staff (`200`).
  - CSV formula injection neutralization, timetable clash detection, CSV import validation, `Asia/Phnom_Penh` clock formatting, PII scrubbing.

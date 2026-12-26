# Rollcall — Attendance in one tap.

A bilingual (**English / Khmer**), mobile-first, installable Progressive Web App (PWA) for college attendance management built with React 19, TypeScript, Tailwind CSS v4, Express, Firebase Authentication (Google Sign-In), and Cloud Firestore.

## Why Rollcall

Rollcall replaces slow paper registers and fragmented spreadsheets with a single workflow designed for real classrooms:

- **One-tap roll call & live Roll Strip**: Lecturers open their current or next scheduled class directly from Home, mark **Present**, **Late**, **Absent**, or **Leave** (with **Mark All Present** + **Undo**), and watch the **Roll Strip**—one tactile block per enrolled student—fill in live.
- **Rotating 30-second QR check-in**: Lecturers display a QR code that rotates every 30 seconds; students scan with their camera and receive clear next-step feedback for Present, Late, expired codes, or blocked cameras.
- **Student attendance clarity**: Students see attendance per subject (excluding approved leave from countable sessions) alongside an exact buffer line—how many more classes they can miss or need to attend consecutively to stay at or above the college's minimum threshold.
- **Role-scoped workflows**: Purpose-built experiences for **Administrator**, **Head of Department (HoD)**, **Lecturer**, **Class Monitor**, and **Student**, plus an isolated in-browser **Demo Mode** (`Enter as Lecturer` or `Enter as Student`) with instant role switching.
- **Timetable clash detection, leave approvals & reports**: Prevents lecturer, room, and class double-bookings, auto-updates matching attendance records when leave is approved, and exports formula-injection-safe CSV reports and full JSON backups.
- **Bilingual & accessible**: Complete English and Khmer (`Noto Sans Khmer`) localization, light/dark themes meeting WCAG AA contrast, icon-plus-label statuses (never color alone), 44px+ touch targets, and `prefers-reduced-motion` support.

---

## Architecture & Hosting Note

- **Frontend**: React 19 + TypeScript + Tailwind CSS v4 + `vite-plugin-pwa`, with `React.lazy` route code-splitting, offline app-shell caching, and local device drafts for offline manual roll call.
- **Backend (`server.ts`)**: Node.js + Express serving Vite middlewares in development and `dist/` in production on port `3000`. Verifies Firebase ID tokens (`firebase-admin/auth`), provides the authoritative `Asia/Phnom_Penh` clock, validates student CSV uploads, checks timetable clashes, and provides a stateless formula-injection-safe CSV sanitizer.
- **Database & Security Rules (`firestore.rules`)**: On AI Studio Google-hosted Starter Tier Firebase projects, server-side `firebase-admin` Firestore IAM access is unavailable. Accordingly, all data access, role enforcement, immediate deactivation lockout, class/department/substitute scoping, **rotating 30-second QR check-in validation**, optimistic concurrency version checks, mandatory post-submission correction reasons, and append-only audit logging are enforced directly in **Cloud Firestore Security Rules** (`firestore.rules`).

### How Rotating QR Check-In Works (Rules-Enforced)
1. When a lecturer (or assigned substitute) opens QR check-in for an `open` session, the client generates a 32-byte random hex `code` and writes `{ code, expiresAt, updatedAt: serverTimestamp() }` to `sessions/{sessionId}/private/qr` every 30 seconds (`expiresAt` must be in `(request.time, request.time + 45s]`).
2. Students can **never** read or list `sessions/{sessionId}/private/qr`.
3. The displayed QR encodes JSON `{ sessionId, code }`.
4. When an enrolled student scans the QR code, their client submits a create-only write to `attendanceRecords/{sessionId}__{email}` with the exact 21 whitelisted fields. Firestore Security Rules use `get()` to verify:
   - The session is `open` and the student is actively enrolled.
   - `qrCode` matches `sessions/{sessionId}/private/qr.code` and `expiresAt > request.time`.
   - Record ID, `studentUid`, `studentEmail`, `studentName`, `studentCode`, and `markedByUid` match the signed-in user.
   - `checkedInAt` and `updatedAt` are server timestamps (`request.time`).
   - `status` (`present` or `late`) matches `request.time` against `session.openedAtTs + lateThresholdMinutes`.
   - Students can create once per session and never update or delete records; extra fields are rejected.

### Student Attendance Buffer Formula
For each subject with countable sessions `total = present + late + absent` (excluding approved `leave`) and `attended = present + late`:
- Hidden when `total < 3` or when the college threshold `T` is outside `1..99`.
- `N = Math.floor((100 * attended - T * total) / T)`
  - When `N >= 0`: shows how many more classes the student can miss without dropping below `T%`.
  - When `N < 0`: calculates `Math.ceil((T * total - 100 * attended) / (100 - T))` consecutive classes needed to recover to `T%`.

---

## Setup & Environment Variables

Copy `.env.example` to `.env` for local or production deployment:

| Variable | Required | Description |
| :--- | :--- | :--- |
| `INITIAL_ADMIN_EMAIL` | Optional | Verified Google email returned as bootstrap admin by `GET /api/bootstrap/status` (also create `/system/bootstrap` in Firestore so rules recognize it without hardcoding any email in source). |
| `PORT` | Optional | HTTP port for `server.ts` (defaults to `3000`). |

**Runtime requirement:** Node.js **22.18+** (configured in `package.json` `engines`) to run `server.ts` natively with `NODE_ENV=production node server.ts`.

### Commands

```bash
npm install
npm run dev        # Start Express + Vite dev server on port 3000
npm run build      # Build production frontend bundle into dist/
npm run start      # Start production server (NODE_ENV=production node server.ts)
npm run lint       # TypeScript strict type-check
npm run lint:rules # Lint firestore.rules with @firebase/eslint-plugin-security-rules
npm test           # Run Express API, security & reliability tests (Vitest)
npm run test:rules # Run real Firestore Emulator security rules tests (requires Java)
```

### Hosting Security Headers (`server.ts`)
- Applied to **both web pages and `/api/*`**: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self), microphone=(), geolocation=()`, `Strict-Transport-Security`, and `Cross-Origin-Opener-Policy: same-origin-allow-popups` (keeps Google `signInWithPopup` working).
- `X-Powered-By` is disabled. `X-Frame-Options` and CSP `frame-ancestors` are intentionally omitted so preview/embedded iframes continue to work.
- Production responses include a tailored `Content-Security-Policy` allowing Google Fonts, Firebase Auth/Firestore HTTPS & WebSockets, Google profile images, QR `data:`/`blob:` images, camera `blob:` streams, and the PWA service worker.
- Caching: `no-store` for `/api/*` and `index.html`, `no-cache` for `sw.js`/`manifest.webmanifest`/`workbox-*.js`, and `1y, immutable` for hashed `/assets/*`.

---

## Access Control Matrix

### Express API Routes (`/api/*`)

| Route | Auth Required | Purpose & Controls |
| :--- | :--- | :--- |
| `GET /api/health` | No | Liveness check (`Asia/Phnom_Penh`). |
| `GET /api/time` | No | Server-authoritative `Asia/Phnom_Penh` timestamp & weekday. |
| `GET /api/bootstrap/status` | Bearer Firebase ID Token (verified email) | Checks whether caller matches `INITIAL_ADMIN_EMAIL` without exposing the email itself. |
| `POST /api/csv/preview` | Bearer Firebase ID Token + rate limit | Parses and Zod-validates student CSV with row-level error report. |
| `POST /api/export/csv` | Bearer Firebase ID Token + rate limit | **Stateless formula-injection sanitizer** over caller-supplied rows (does NOT query Firestore). Rejects smuggled `role`/`isAdmin` claims. When `getUserRole` is configured on self-hosted deployments with Firestore Admin IAM, restricts access to `admin`/`hod`/`lecturer` (`403` otherwise). On Starter Tier, row-level read access is enforced by `firestore.rules`. |
| `POST /api/timetable/validate-clash` | Bearer Firebase ID Token | Checks lecturer, room, and class schedule overlaps. |
| `POST /api/logs/error` | Rate limited | Records PII-scrubbed client error telemetry. |

> Removed endpoints: `/api/qr/sign` and `/api/qr/verify` were removed because server-side Firestore access is unavailable on Starter Tier; QR validation is enforced authoritatively by `firestore.rules` against `sessions/{sessionId}/private/qr`.

### Firestore Collections (`firestore.rules`)

| Collection | Admin | HoD | Lecturer | Class Monitor | Student |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `system/bootstrap` | Console-only | None | None | None | None |
| `users/{uid}` | Read/Write | Read own dept | Read staff/students | Read own | Read own; update UI prefs allowlist only |
| `invites/{email}` | Full CRUD | None | None | None | Read own email; link UID once |
| `departments`, `subjects`, `academicYears`, `semesters`, `rooms`, `holidays` | Read/Write | Read | Read | Read | Read |
| `classes/{classId}` | Read/Write | Read own dept | Read own (`lecturerUid`), edit `lateThresholdMinutes` | Read own (`monitorUid`) | Get enrolled classes only |
| `enrolments/{id}` | Read/Write | Read own dept | Read own classes | Read own class | Read own; link UID once |
| `timetableEntries/{id}` | Full CRUD | Read own dept | Read own | Read own class | Read enrolled classes |
| `sessions/{id}` | Read/Create/Update (`version + 1`) | Read own dept | Read/Create/Update own (`version + 1`); Substitute limited to assigned session only (no create); `openedAtTs` server-stamped on open & immutable | Read/Create/Update own `draft` only (cannot submit) | Get enrolled sessions |
| `sessions/{id}/private/qr` | Read/Write/Delete | None | Primary/Substitute of `open` session only (max 45s expiry, `updatedAt == request.time`) | None | **Denied (no read/list/write)** |
| `attendanceRecords/{id}` | Read/Write (active enrolment & immutable keys) | Read own dept; mark `leave` on approval | Read/Write own & substitute sessions (reason required after submit, active enrolment & immutable keys) | Read/Write own `draft` sessions only | Read own; QR `create`-only once per open session with valid private code, server timestamp, exact 21 fields & calculated status (never update/delete) |
| `leaveRequests/{id}` | Read/Review (review fields only) | Read/Review own dept (review fields only) | Read/Review own classes (review fields only) | None | Read/Create own (`pending`, matching class & profile name) |
| `notifications/{id}` | Own read/mark-read; create scoped | Own read/mark-read; create scoped to dept | Own read/mark-read; create scoped to class/dept | Own read/mark-read | Own read/mark-read; create only for lecturer of own leave request |
| `auditLogs/{id}` | Read + Append (`createdAt == request.time`) | Append allowed actions | Append allowed actions | Append allowed actions | Append allowed actions (update/delete always denied) |
| `settings/system` | Read/Write | Read | Read | Read | Read |

---

## Backup & Restore Procedure

1. **Backup**: Sign in as **Admin** -> **Admin** -> **Backup & Restore** -> click **Download Full JSON Backup**. Every export is recorded in `auditLogs`.
2. **Storage**: Store backup JSON files in an access-restricted, encrypted institutional backup store.
3. **Restore**:
   - Confirm the target Firebase project and database ID in `firebase-applet-config.json`.
   - From a secure operator workstation with Firebase Admin service-account credentials, restore collections in dependency order: `departments` -> `subjects` -> `academicYears` -> `semesters` -> `rooms` -> `holidays` -> `users` -> `invites` -> `classes` -> `enrolments` -> `timetableEntries` -> `sessions` -> `attendanceRecords` -> `leaveRequests` -> `settings`.
   - Never truncate or overwrite `auditLogs`; append a `RESTORE_BACKUP` entry once verified.

---

## Production Deploy Steps

1. **Install & generate lockfile (recommended before shipping)**:
   - Run `npm install` on a machine with Node 22+ to generate and commit `package-lock.json`, then run `npm audit --omit=dev` (review any advisories manually—avoid `npm audit fix --force`).
2. **Create `/system/bootstrap` in Firestore BEFORE deploying rules**:
   - In the Firebase Console -> Firestore -> select your database ID from `firebase-applet-config.json`.
   - Create document `system/bootstrap` with field: `adminEmail` (string, lowercase verified Google email).
   - Confirm you already have an active `/users/{uid}` doc with `role: "admin"` OR match `system/bootstrap.adminEmail` so you cannot be locked out.
3. **Run all automated checks (on a machine with Java 17+ for the Firestore emulator)**:
   ```bash
   npm run lint
   npm run lint:rules
   npm test
   npm run test:rules
   npm run build
   ```
4. **Deploy Firestore rules & composite indexes**:
   ```bash
   firebase deploy --only firestore --project grounded-figure-gbpf3
   ```
   Wait until all indexes show **Enabled** in Firebase Console -> Firestore -> Indexes before opening high-traffic views.
5. **Configure Firebase Authorized Domains**:
   - Firebase Console -> Authentication -> Settings -> Authorized domains -> add your production domain(s).
6. **Deploy & start the Node.js host**:
   - Set `INITIAL_ADMIN_EMAIL` (and `PORT` if required by your host) in hosting environment variables.
   - Run `npm run build` followed by `npm run start` (`NODE_ENV=production node server.ts`).
   - Verify `GET /api/health` returns `{ "status": "ok", "timezone": "Asia/Phnom_Penh" }` and confirm web responses include `X-Content-Type-Options: nosniff` and `Cross-Origin-Opener-Policy: same-origin-allow-popups`.

---

## Manual Test Checklist (Per Role)

Run this checklist after deploying rules and indexes (and repeat key UI checks in both **Light / Dark mode** and **English / Khmer** on a mobile viewport):

### Admin
- [ ] Sign in with the bootstrap admin Google account; confirm access is granted and `/users/{uid}` exists.
- [ ] Create/edit an invite, department, class, room, semester, and holiday.
- [ ] Upload a student CSV via preview; confirm invalid rows show clear line errors and valid rows import cleanly.
- [ ] Open Audit Logs; confirm entries append cleanly and Load More pagination works.
- [ ] Download Full JSON Backup and verify an audit entry is written.

### Head of Department (HoD)
- [ ] Confirm only own-department classes, students, sessions, reports, and leave requests appear.
- [ ] Approve/reject a student leave request; confirm matching attendance record updates to `leave` and cannot exceed atomic cap without warning.
- [ ] Filter Reports by semester and export a formula-safe CSV.
- [ ] Confirm Admin/Invite controls and other departments are inaccessible.

### Lecturer
- [ ] Open Home -> confirm live/next class Roll Strip renders and **Start / Resume Session** works.
- [ ] Mark students Present / Late / Absent / Leave with **Mark All Present**, **Undo**, and submit roll call; confirm optimistic `version + 1` and saved indicator.
- [ ] Edit a submitted record; confirm a **correction reason** is mandatory.
- [ ] Open Live QR Projector modal; confirm QR rotates every 30 seconds and subtitle reads *"Code refreshes every 30 seconds."*
- [ ] Verify timetable clash warning appears when double-booking a room/lecturer/class.

### Class Monitor
- [ ] Confirm only assigned class(es) appear.
- [ ] Start a `draft` session and mark manual attendance offline; refresh/reconnect and verify local draft persists and syncs.
- [ ] Confirm monitor cannot finalize/submit a session, open QR check-in, or review leave requests.

### Student
- [ ] Open Home -> confirm Miss Buffer / recovery count appears first (excluding approved `leave` from countable total).
- [ ] Open **Scan to check in** with camera (and test expired/invalid QR error handling); confirm Present/Late full-screen confirmation overlay appears and duplicate check-in is blocked.
- [ ] Submit a leave request and confirm notification reaches the class lecturer.
- [ ] Confirm Settings lets the student toggle language/theme/guide only (name and role cannot be changed).

### Cross-Cutting
- [ ] **Demo Mode**: Enter as Lecturer and Student, switch across all 5 roles, confirm zero writes touch live Firestore.
- [ ] **Error recovery**: Confirm navigating between all tabs loads smoothly with no dynamic-import failures.
- [ ] **Accessibility**: Confirm 44px+ touch targets (48px on roll-call buttons), icon+label statuses, readable contrast in light & dark modes, and clean Khmer font wrapping.

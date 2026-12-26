import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentSnapshot,
  type QueryConstraint,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AcademicYear,
  AppNotification,
  AttendanceRecord,
  AttendanceSession,
  AuditLogEntry,
  ClassSection,
  Department,
  Enrolment,
  Holiday,
  LeaveRequest,
  Room,
  Semester,
  Subject,
  SystemSettings,
  TimetableEntry,
  UserInvite,
  UserProfile,
} from '../types/models';
import { getAuthoritativeNow, saveBlobFile, type ServerTimeInfo } from './api';
import {
  assertAtomicLeaveSize,
  executeChunkedSessionSubmit,
  slicePageResult,
  type PendingRecordWrite,
  type SubmitOrchestrationResult,
} from './reliability';

export const PAGE_LIMITS = {
  sessions: 100,
  records: 400,
  leaveRequests: 100,
  notifications: 50,
  auditLogs: 100,
} as const;

export type PaginatedKey = keyof typeof PAGE_LIMITS;

export type PartialDataFlags = Record<PaginatedKey, boolean>;
export type CursorMap = Partial<Record<PaginatedKey, DocumentSnapshot | null>>;

export interface DataLoadOptions {
  semesterId?: string;
}

export const DEFAULT_SETTINGS: SystemSettings = {
  lowAttendanceThreshold: 80,
  retentionDays: 1095,
  privacyNoticeEn:
    'Rollcall collects only your verified college email, name, course enrolments, attendance timestamps, and leave requests for academic administration. Access is restricted by role, every change is recorded in an append-only audit log, and records are archived rather than deleted until the configured retention period expires.',
  privacyNoticeKm:
    'Rollcall ប្រមូលតែអ៊ីមែលមហាវិទ្យាល័យ ឈ្មោះ ការចុះឈ្មោះថ្នាក់រៀន ពេលវេលាវត្តមាន និងសំណើសុំច្បាប់សម្រាប់ការគ្រប់គ្រងការសិក្សាតែប៉ុណ្ណោះ។ សិទ្ធិចូលប្រើត្រូវបានកំណត់តាមតួនាទី ហើយរាល់ការកែប្រែត្រូវបានកត់ត្រាទុកដោយមិនអាចលុបបានឡើយ។',
  updatedAt: new Date().toISOString(),
};

export async function writeAuditLog(
  actor: UserProfile,
  entry: {
    action: string;
    targetCollection: string;
    targetId: string;
    oldValue?: string;
    newValue?: string;
    reason?: string;
  },
  clock: ServerTimeInfo = getAuthoritativeNow()
): Promise<AuditLogEntry> {
  const payload: Omit<AuditLogEntry, 'id'> = {
    actorUid: actor.uid,
    actorEmail: actor.email.toLowerCase(),
    actorRole: actor.role,
    action: entry.action,
    targetCollection: entry.targetCollection,
    targetId: entry.targetId,
    oldValue: entry.oldValue ?? '',
    newValue: entry.newValue ?? '',
    reason: entry.reason ?? '',
    createdAt: clock.iso,
  };
  try {
    const ref = await addDoc(collection(db, 'auditLogs'), {
      ...payload,
      createdAt: serverTimestamp(),
    });
    return { id: ref.id, ...payload };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'auditLogs');
  }
}

export async function createNotification(
  recipientUid: string,
  payload: Omit<AppNotification, 'id' | 'recipientUid' | 'read' | 'createdAt'>,
  clock: ServerTimeInfo = getAuthoritativeNow()
): Promise<void> {
  if (!recipientUid) return;
  try {
    await addDoc(collection(db, 'notifications'), {
      recipientUid,
      ...payload,
      read: false,
      createdAt: clock.iso,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'notifications');
  }
}

function normalizeDocTimestamps(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...raw };
  for (const key of ['updatedAt', 'checkedInAt', 'openedAt', 'createdAt', 'reviewedAt', 'submittedAt']) {
    const val = out[key];
    if (val instanceof Timestamp) {
      out[key] = val.toDate().toISOString();
    }
  }
  if (out.openedAtTs instanceof Timestamp) {
    out.openedAtMs = out.openedAtTs.toMillis();
  }
  return out;
}

async function listCollection<T>(colName: string, constraints: QueryConstraint[] = []): Promise<T[]> {
  try {
    const q = query(collection(db, colName), ...constraints);
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...normalizeDocTimestamps(d.data() as Record<string, unknown>) }) as T);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colName);
  }
}

interface PagedFetchResult<T> {
  items: T[];
  hasMore: boolean;
  lastCursor: DocumentSnapshot | null;
}

async function fetchPagedCollection<T>(
  colName: string,
  baseConstraints: QueryConstraint[],
  orderField: string,
  pageSize: number,
  cursor?: DocumentSnapshot | null
): Promise<PagedFetchResult<T>> {
  try {
    const constraints: QueryConstraint[] = [
      ...baseConstraints,
      orderBy(orderField, 'desc'),
      orderBy(documentId(), 'desc'),
    ];
    if (cursor) {
      constraints.push(startAfter(cursor));
    }
    constraints.push(limit(pageSize + 1));
    const snap = await getDocs(query(collection(db, colName), ...constraints));
    const { items: docsSlice, hasMore } = slicePageResult(snap.docs, pageSize);
    const items = docsSlice.map(
      (d) => ({ id: d.id, ...normalizeDocTimestamps(d.data() as Record<string, unknown>) }) as T
    );
    return {
      items,
      hasMore,
      lastCursor: docsSlice.length > 0 ? docsSlice[docsSlice.length - 1] : null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colName);
  }
}

export async function fetchSystemSettings(): Promise<SystemSettings> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'system'));
    if (!snap.exists()) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(snap.data() as Partial<SystemSettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSystemSettings(actor: UserProfile, next: SystemSettings, old: SystemSettings): Promise<void> {
  const clock = getAuthoritativeNow();
  try {
    await setDoc(doc(db, 'settings', 'system'), {
      ...next,
      updatedAt: clock.iso,
      updatedByUid: actor.uid,
    });
    await writeAuditLog(actor, {
      action: 'UPDATE_SETTINGS',
      targetCollection: 'settings',
      targetId: 'system',
      oldValue: JSON.stringify({ threshold: old.lowAttendanceThreshold, retentionDays: old.retentionDays }),
      newValue: JSON.stringify({ threshold: next.lowAttendanceThreshold, retentionDays: next.retentionDays }),
    }, clock);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/system');
  }
}

export async function loadRoleScopedData(user: UserProfile, options: DataLoadOptions = {}) {
  const email = user.email.toLowerCase();
  const semesterId = options.semesterId?.trim() || '';
  const semFilter = semesterId ? [where('semesterId', '==', semesterId)] : [];

  const [departments, subjects, academicYears, semesters, rooms, holidays, settings] = await Promise.all([
    listCollection<Department>('departments', [limit(100)]),
    listCollection<Subject>('subjects', [limit(200)]),
    listCollection<AcademicYear>('academicYears', [limit(30)]),
    listCollection<Semester>('semesters', [limit(60)]),
    listCollection<Room>('rooms', [limit(100)]),
    listCollection<Holiday>('holidays', [limit(100)]),
    fetchSystemSettings(),
  ]);

  let users: UserProfile[] = [];
  let invites: UserInvite[] = [];
  let classes: ClassSection[] = [];
  let enrolments: Enrolment[] = [];
  let timetableEntries: TimetableEntry[] = [];
  let sessions: AttendanceSession[] = [];
  let records: AttendanceRecord[] = [];
  let leaveRequests: LeaveRequest[] = [];
  let auditLogs: AuditLogEntry[] = [];

  const partialFlags: PartialDataFlags = {
    sessions: false,
    records: false,
    leaveRequests: false,
    notifications: false,
    auditLogs: false,
  };
  const cursors: CursorMap = {};

  if (user.role === 'admin') {
    const [u, inv, cls, enr, tt, sessPage, recPage, lrPage, logPage] = await Promise.all([
      listCollection<UserProfile>('users', [limit(500)]),
      listCollection<UserInvite>('invites', [limit(500)]),
      listCollection<ClassSection>('classes', [limit(300)]),
      listCollection<Enrolment>('enrolments', [limit(1000)]),
      listCollection<TimetableEntry>('timetableEntries', [limit(500)]),
      fetchPagedCollection<AttendanceSession>('sessions', semFilter, 'date', PAGE_LIMITS.sessions),
      fetchPagedCollection<AttendanceRecord>('attendanceRecords', [], 'date', PAGE_LIMITS.records),
      fetchPagedCollection<LeaveRequest>('leaveRequests', [], 'createdAt', PAGE_LIMITS.leaveRequests),
      fetchPagedCollection<AuditLogEntry>('auditLogs', [], 'createdAt', PAGE_LIMITS.auditLogs),
    ]);
    users = u;
    invites = inv;
    classes = cls;
    enrolments = enr;
    timetableEntries = tt;
    sessions = sessPage.items;
    records = recPage.items;
    leaveRequests = lrPage.items;
    auditLogs = logPage.items;
    partialFlags.sessions = sessPage.hasMore;
    partialFlags.records = recPage.hasMore;
    partialFlags.leaveRequests = lrPage.hasMore;
    partialFlags.auditLogs = logPage.hasMore;
    cursors.sessions = sessPage.lastCursor;
    cursors.records = recPage.lastCursor;
    cursors.leaveRequests = lrPage.lastCursor;
    cursors.auditLogs = logPage.lastCursor;
  } else if (user.role === 'hod') {
    const deptFilter = where('departmentId', '==', user.departmentId || '__none__');
    const [u, cls, enr, tt, sessPage, recPage, lrPage] = await Promise.all([
      listCollection<UserProfile>('users', [deptFilter, limit(300)]),
      listCollection<ClassSection>('classes', [deptFilter, limit(200)]),
      listCollection<Enrolment>('enrolments', [deptFilter, limit(800)]),
      listCollection<TimetableEntry>('timetableEntries', [deptFilter, limit(300)]),
      fetchPagedCollection<AttendanceSession>('sessions', [deptFilter, ...semFilter], 'date', PAGE_LIMITS.sessions),
      fetchPagedCollection<AttendanceRecord>('attendanceRecords', [deptFilter], 'date', PAGE_LIMITS.records),
      fetchPagedCollection<LeaveRequest>('leaveRequests', [deptFilter], 'createdAt', PAGE_LIMITS.leaveRequests),
    ]);
    users = u;
    classes = cls;
    enrolments = enr;
    timetableEntries = tt;
    sessions = sessPage.items;
    records = recPage.items;
    leaveRequests = lrPage.items;
    partialFlags.sessions = sessPage.hasMore;
    partialFlags.records = recPage.hasMore;
    partialFlags.leaveRequests = lrPage.hasMore;
    cursors.sessions = sessPage.lastCursor;
    cursors.records = recPage.lastCursor;
    cursors.leaveRequests = lrPage.lastCursor;
  } else if (user.role === 'lecturer') {
    const lecFilter = where('lecturerUid', '==', user.uid);
    const subFilter = where('substituteUid', '==', user.uid);
    const [
      staffUsers,
      ownClasses,
      ownEnrolments,
      ownTimetable,
      ownSessPage,
      subSessPage,
      ownRecPage,
      subRecPage,
      ownLeavePage,
    ] = await Promise.all([
      listCollection<UserProfile>('users', [where('role', 'in', ['student', 'class_monitor', 'lecturer']), limit(300)]),
      listCollection<ClassSection>('classes', [lecFilter, limit(100)]),
      listCollection<Enrolment>('enrolments', [lecFilter, limit(500)]),
      listCollection<TimetableEntry>('timetableEntries', [lecFilter, limit(150)]),
      fetchPagedCollection<AttendanceSession>('sessions', [lecFilter, ...semFilter], 'date', PAGE_LIMITS.sessions),
      fetchPagedCollection<AttendanceSession>('sessions', [subFilter, ...semFilter], 'date', PAGE_LIMITS.sessions),
      fetchPagedCollection<AttendanceRecord>('attendanceRecords', [lecFilter], 'date', PAGE_LIMITS.records),
      fetchPagedCollection<AttendanceRecord>('attendanceRecords', [subFilter], 'date', PAGE_LIMITS.records),
      fetchPagedCollection<LeaveRequest>('leaveRequests', [lecFilter], 'createdAt', PAGE_LIMITS.leaveRequests),
    ]);
    users = staffUsers;
    classes = ownClasses;
    enrolments = ownEnrolments;
    timetableEntries = ownTimetable;
    const sessionMap = new Map<string, AttendanceSession>();
    for (const s of [...ownSessPage.items, ...subSessPage.items]) sessionMap.set(s.id, s);
    sessions = Array.from(sessionMap.values());
    const recMap = new Map<string, AttendanceRecord>();
    for (const r of [...ownRecPage.items, ...subRecPage.items]) recMap.set(r.id, r);
    records = Array.from(recMap.values());
    leaveRequests = ownLeavePage.items;
    partialFlags.sessions = ownSessPage.hasMore || subSessPage.hasMore;
    partialFlags.records = ownRecPage.hasMore || subRecPage.hasMore;
    partialFlags.leaveRequests = ownLeavePage.hasMore;
    cursors.sessions = ownSessPage.lastCursor;
    cursors.records = ownRecPage.lastCursor;
    cursors.leaveRequests = ownLeavePage.lastCursor;
  } else if (user.role === 'class_monitor') {
    const monFilter = where('monitorUid', '==', user.uid);
    const [cls, enr, sessPage, recPage] = await Promise.all([
      listCollection<ClassSection>('classes', [monFilter, limit(50)]),
      listCollection<Enrolment>('enrolments', [monFilter, limit(300)]),
      fetchPagedCollection<AttendanceSession>('sessions', [monFilter, ...semFilter], 'date', PAGE_LIMITS.sessions),
      fetchPagedCollection<AttendanceRecord>('attendanceRecords', [monFilter], 'date', PAGE_LIMITS.records),
    ]);
    classes = cls;
    enrolments = enr;
    sessions = sessPage.items;
    records = recPage.items;
    partialFlags.sessions = sessPage.hasMore;
    partialFlags.records = recPage.hasMore;
    cursors.sessions = sessPage.lastCursor;
    cursors.records = recPage.lastCursor;
  } else {
    // Student: strictly own enrolments, own attendance records, own leave requests
    const [enr, recPage, lrPage] = await Promise.all([
      listCollection<Enrolment>('enrolments', [where('studentEmail', '==', email), limit(50)]),
      fetchPagedCollection<AttendanceRecord>('attendanceRecords', [where('studentEmail', '==', email)], 'date', PAGE_LIMITS.records),
      fetchPagedCollection<LeaveRequest>('leaveRequests', [where('studentUid', '==', user.uid)], 'createdAt', PAGE_LIMITS.leaveRequests),
    ]);
    enrolments = enr;
    records = recPage.items;
    leaveRequests = lrPage.items;
    partialFlags.records = recPage.hasMore;
    partialFlags.leaveRequests = lrPage.hasMore;
    cursors.records = recPage.lastCursor;
    cursors.leaveRequests = lrPage.lastCursor;
  }

  const notifPage = await fetchPagedCollection<AppNotification>(
    'notifications',
    [where('recipientUid', '==', user.uid)],
    'createdAt',
    PAGE_LIMITS.notifications
  );
  partialFlags.notifications = notifPage.hasMore;
  cursors.notifications = notifPage.lastCursor;

  const notifications = notifPage.items;
  notifications.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  sessions.sort((a, b) => `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`));
  records.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  leaveRequests.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    users,
    invites,
    departments,
    subjects,
    academicYears,
    semesters,
    rooms,
    holidays,
    classes,
    enrolments,
    timetableEntries,
    sessions,
    records,
    leaveRequests,
    notifications,
    auditLogs,
    settings,
    partialFlags,
    cursors,
  };
}

export async function loadNextCollectionPage<T>(
  user: UserProfile,
  key: PaginatedKey,
  cursor: DocumentSnapshot | null,
  options: DataLoadOptions = {}
): Promise<PagedFetchResult<T>> {
  if (!cursor) return { items: [], hasMore: false, lastCursor: null };
  const email = user.email.toLowerCase();
  const semFilter = options.semesterId?.trim() ? [where('semesterId', '==', options.semesterId.trim())] : [];

  if (key === 'notifications') {
    return fetchPagedCollection<T>('notifications', [where('recipientUid', '==', user.uid)], 'createdAt', PAGE_LIMITS.notifications, cursor);
  }
  if (key === 'auditLogs' && user.role === 'admin') {
    return fetchPagedCollection<T>('auditLogs', [], 'createdAt', PAGE_LIMITS.auditLogs, cursor);
  }
  if (key === 'sessions') {
    const base: QueryConstraint[] =
      user.role === 'admin'
        ? semFilter
        : user.role === 'hod'
          ? [where('departmentId', '==', user.departmentId || '__none__'), ...semFilter]
          : user.role === 'lecturer'
            ? [where('lecturerUid', '==', user.uid), ...semFilter]
            : [where('monitorUid', '==', user.uid), ...semFilter];
    return fetchPagedCollection<T>('sessions', base, 'date', PAGE_LIMITS.sessions, cursor);
  }
  if (key === 'records') {
    const base: QueryConstraint[] =
      user.role === 'admin'
        ? []
        : user.role === 'hod'
          ? [where('departmentId', '==', user.departmentId || '__none__')]
          : user.role === 'lecturer'
            ? [where('lecturerUid', '==', user.uid)]
            : user.role === 'class_monitor'
              ? [where('monitorUid', '==', user.uid)]
              : [where('studentEmail', '==', email)];
    return fetchPagedCollection<T>('attendanceRecords', base, 'date', PAGE_LIMITS.records, cursor);
  }
  if (key === 'leaveRequests') {
    const base: QueryConstraint[] =
      user.role === 'admin'
        ? []
        : user.role === 'hod'
          ? [where('departmentId', '==', user.departmentId || '__none__')]
          : user.role === 'lecturer'
            ? [where('lecturerUid', '==', user.uid)]
            : [where('studentUid', '==', user.uid)];
    return fetchPagedCollection<T>('leaveRequests', base, 'createdAt', PAGE_LIMITS.leaveRequests, cursor);
  }
  return { items: [], hasMore: false, lastCursor: null };
}

export async function saveInvite(
  actor: UserProfile,
  invite: Omit<UserInvite, 'id' | 'createdAt' | 'updatedAt' | 'createdByUid' | 'linkedUid'> & { linkedUid?: string },
  clock: ServerTimeInfo = getAuthoritativeNow()
): Promise<UserInvite> {
  const normalizedEmail = invite.email.trim().toLowerCase();
  const payload: Omit<UserInvite, 'id'> = {
    email: normalizedEmail,
    name: invite.name.trim(),
    role: invite.role,
    departmentId: invite.departmentId,
    studentCode: invite.studentCode?.trim() ?? '',
    active: invite.active,
    linkedUid: invite.linkedUid ?? '',
    createdByUid: actor.uid,
    createdAt: clock.iso,
    updatedAt: clock.iso,
  };
  try {
    await setDoc(doc(db, 'invites', normalizedEmail), payload, { merge: true });
    await writeAuditLog(actor, {
      action: 'UPSERT_USER_INVITE',
      targetCollection: 'invites',
      targetId: normalizedEmail,
      newValue: JSON.stringify({ role: payload.role, active: payload.active, departmentId: payload.departmentId }),
    }, clock);
    return { id: normalizedEmail, ...payload };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `invites/${normalizedEmail}`);
  }
}

export async function deleteInviteDoc(actor: UserProfile, email: string): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  await deleteSimpleDoc(actor, 'invites', normalizedEmail, 'REVOKE_USER_INVITE');
}

export async function updateUserAccount(
  actor: UserProfile,
  targetUser: UserProfile,
  updates: Partial<Pick<UserProfile, 'name' | 'role' | 'active' | 'departmentId' | 'studentCode'>>
): Promise<void> {
  const clock = getAuthoritativeNow();
  try {
    await updateDoc(doc(db, 'users', targetUser.uid), {
      ...updates,
      updatedAt: clock.iso,
    });
    // Sync invite active/role state if invite exists
    const inviteRef = doc(db, 'invites', targetUser.email.toLowerCase());
    const inviteSnap = await getDoc(inviteRef);
    if (inviteSnap.exists()) {
      await updateDoc(inviteRef, {
        ...(updates.role ? { role: updates.role } : {}),
        ...(typeof updates.active === 'boolean' ? { active: updates.active } : {}),
        ...(updates.departmentId !== undefined ? { departmentId: updates.departmentId } : {}),
        ...(updates.name ? { name: updates.name } : {}),
        ...(updates.studentCode !== undefined ? { studentCode: updates.studentCode } : {}),
        updatedAt: clock.iso,
      });
    }
    await writeAuditLog(actor, {
      action: typeof updates.active === 'boolean' && updates.active !== targetUser.active
        ? updates.active ? 'ACTIVATE_USER' : 'DEACTIVATE_USER'
        : 'UPDATE_USER',
      targetCollection: 'users',
      targetId: targetUser.uid,
      oldValue: JSON.stringify({ role: targetUser.role, active: targetUser.active, departmentId: targetUser.departmentId, studentCode: targetUser.studentCode ?? '' }),
      newValue: JSON.stringify(updates),
    }, clock);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
}

export async function createSimpleDoc<T extends Record<string, unknown>>(
  actor: UserProfile,
  colName: string,
  data: T,
  action: string,
  clock: ServerTimeInfo = getAuthoritativeNow()
): Promise<string> {
  try {
    const ref = await addDoc(collection(db, colName), {
      ...data,
      createdAt: clock.iso,
      updatedAt: clock.iso,
    });
    const safeSummary = Object.fromEntries(Object.entries(data).filter(([k]) => k !== 'openedAtTs'));
    await writeAuditLog(actor, {
      action,
      targetCollection: colName,
      targetId: ref.id,
      newValue: JSON.stringify(safeSummary).slice(0, 400),
    }, clock);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, colName);
  }
}

export async function updateSimpleDoc(
  actor: UserProfile,
  colName: string,
  docId: string,
  oldSummary: string,
  updates: Record<string, unknown>,
  action: string,
  reason?: string,
  clock: ServerTimeInfo = getAuthoritativeNow()
): Promise<void> {
  try {
    await updateDoc(doc(db, colName, docId), {
      ...updates,
      updatedAt: clock.iso,
    });
    const safeSummary = Object.fromEntries(Object.entries(updates).filter(([k]) => k !== 'openedAtTs'));
    await writeAuditLog(actor, {
      action,
      targetCollection: colName,
      targetId: docId,
      oldValue: oldSummary.slice(0, 400),
      newValue: JSON.stringify(safeSummary).slice(0, 400),
      reason,
    }, clock);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${colName}/${docId}`);
  }
}

export async function deleteSimpleDoc(
  actor: UserProfile,
  colName: string,
  docId: string,
  action: string
): Promise<void> {
  const clock = getAuthoritativeNow();
  try {
    await deleteDoc(doc(db, colName, docId));
    await writeAuditLog(actor, {
      action,
      targetCollection: colName,
      targetId: docId,
    }, clock);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${colName}/${docId}`);
  }
}

export async function upsertEnrolment(
  actor: UserProfile,
  payload: Omit<Enrolment, 'id' | 'createdAt' | 'updatedAt'>,
  clock: ServerTimeInfo = getAuthoritativeNow()
): Promise<Enrolment> {
  const normalizedEmail = payload.studentEmail.trim().toLowerCase();
  const id = `${payload.classId}__${normalizedEmail}`;
  const full: Omit<Enrolment, 'id'> = {
    ...payload,
    studentEmail: normalizedEmail,
    createdAt: clock.iso,
    updatedAt: clock.iso,
  };
  try {
    await setDoc(doc(db, 'enrolments', id), full, { merge: true });
    await writeAuditLog(actor, {
      action: 'UPSERT_ENROLMENT',
      targetCollection: 'enrolments',
      targetId: id,
      newValue: JSON.stringify({ classId: payload.classId, studentEmail: normalizedEmail, active: payload.active }),
    }, clock);
    return { id, ...full };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `enrolments/${id}`);
  }
}

export async function upsertAttendanceRecordWithVersion(
  actor: UserProfile,
  session: AttendanceSession,
  existing: AttendanceRecord | undefined,
  params: {
    studentUid: string;
    studentEmail: string;
    studentName: string;
    studentCode: string;
    status: AttendanceRecord['status'];
    method: AttendanceRecord['method'];
    checkedInAt?: string;
    correctionReason?: string;
    expectedBaseVersion?: number;
  },
  clock: ServerTimeInfo = getAuthoritativeNow()
): Promise<AttendanceRecord> {
  const normalizedEmail = params.studentEmail.trim().toLowerCase();
  const recordId = `${session.id}__${normalizedEmail}`;
  const ref = doc(db, 'attendanceRecords', recordId);

  // Optimistic concurrency check against live server doc to never silently overwrite a newer record
  let liveVersion = existing?.version ?? 0;
  let liveExists = Boolean(existing);
  try {
    const liveSnap = await getDoc(ref);
    if (liveSnap.exists()) {
      liveExists = true;
      liveVersion = Number(liveSnap.data().version ?? 1);
    }
  } catch {
    // Student QR create-only flow may not read before create if record doesn't exist
  }

  if (
    typeof params.expectedBaseVersion === 'number' &&
    liveExists &&
    liveVersion > params.expectedBaseVersion
  ) {
    throw new Error(
      `CONFLICT: A newer attendance record (v${liveVersion}) exists for ${params.studentName}. Please refresh before saving.`
    );
  }

  const nextVersion = liveExists ? liveVersion + 1 : 1;
  const payload: Omit<AttendanceRecord, 'id'> = {
    sessionId: session.id,
    classId: session.classId,
    className: session.className,
    subjectId: session.subjectId,
    subjectName: session.subjectName,
    departmentId: session.departmentId,
    date: session.date,
    lecturerUid: session.lecturerUid,
    substituteUid: session.substituteUid ?? '',
    monitorUid: session.monitorUid ?? '',
    studentUid: params.studentUid,
    studentEmail: normalizedEmail,
    studentName: params.studentName,
    studentCode: params.studentCode,
    status: params.status,
    method: params.method,
    checkedInAt: params.checkedInAt ?? existing?.checkedInAt ?? '',
    markedByUid: actor.uid,
    correctionReason: params.correctionReason ?? '',
    version: nextVersion,
    updatedAt: clock.iso,
  };

  try {
    if (!liveExists) {
      await setDoc(ref, payload);
    } else {
      await updateDoc(ref, payload);
    }

    if (session.status === 'submitted' || params.correctionReason) {
      await writeAuditLog(actor, {
        action: 'ATTENDANCE_CORRECTION',
        targetCollection: 'attendanceRecords',
        targetId: recordId,
        oldValue: existing?.status ?? 'none',
        newValue: params.status,
        reason: params.correctionReason || 'Post-submission update',
      }, clock);
    }

    return { id: recordId, ...payload };
  } catch (error) {
    handleFirestoreError(error, liveExists ? OperationType.UPDATE : OperationType.CREATE, `attendanceRecords/${recordId}`);
  }
}

/**
 * Atomically persists attendance marks in safe writeBatch chunks (<= 12 records/batch
 * to stay beneath Firestore's 20-document rules lookup limit). The session doc is marked
 * 'submitted' with version+1 and audited ONLY in the final batch chunk.
 * Re-reads live records before writing so retrying after a disconnect skips already-saved
 * chunks and detects concurrent edits via optimistic concurrency checks.
 */
export async function submitSessionAtomically(
  actor: UserProfile,
  session: AttendanceSession,
  writes: PendingRecordWrite[],
  finalizeStatus: 'draft' | 'submitted' | undefined,
  clock: ServerTimeInfo = getAuthoritativeNow()
): Promise<SubmitOrchestrationResult> {
  // Fetch live session doc & live session records to detect concurrency conflicts and support safe retries
  const sessionRef = doc(db, 'sessions', session.id);
  const [liveSessionSnap, liveRecords] = await Promise.all([
    getDoc(sessionRef),
    fetchSessionRecordsOnce(session, actor),
  ]);

  if (!liveSessionSnap.exists()) {
    throw new Error('This session no longer exists on the server.');
  }

  const liveSessionVersion = Number(liveSessionSnap.data().version ?? 1);
  const liveRecordsById = new Map<
    string,
    { version: number; status: AttendanceRecord['status']; method: AttendanceRecord['method'] }
  >();
  for (const r of liveRecords) {
    liveRecordsById.set(r.id, { version: r.version, status: r.status, method: r.method });
  }
  const existingFullById = new Map<string, AttendanceRecord>();
  for (const r of liveRecords) {
    existingFullById.set(r.id, r);
  }

  return executeChunkedSessionSubmit({
    writes,
    expectedSessionVersion: session.version,
    liveSessionVersion,
    liveRecordsById,
    finalizeStatus,
    commitChunk: async (chunk, nextSessionVersion) => {
      const batch = writeBatch(db);
      for (const w of chunk.items) {
        const ref = doc(db, 'attendanceRecords', w.recordId);
        const live = existingFullById.get(w.recordId);
        const payload: Omit<AttendanceRecord, 'id'> = {
          sessionId: session.id,
          classId: session.classId,
          className: session.className,
          subjectId: session.subjectId,
          subjectName: session.subjectName,
          departmentId: session.departmentId,
          date: session.date,
          lecturerUid: session.lecturerUid,
          substituteUid: session.substituteUid ?? '',
          monitorUid: session.monitorUid ?? '',
          studentUid: w.studentUid,
          studentEmail: w.studentEmail.toLowerCase(),
          studentName: w.studentName,
          studentCode: w.studentCode,
          status: w.status,
          method: w.method,
          checkedInAt: live?.checkedInAt ?? w.existing?.checkedInAt ?? '',
          markedByUid: actor.uid,
          correctionReason: w.correctionReason ?? '',
          version: live ? live.version + 1 : 1,
          updatedAt: clock.iso,
        };
        if (live) {
          batch.update(ref, payload);
        } else {
          batch.set(ref, payload);
        }
        if (session.status === 'submitted' || w.correctionReason) {
          const auditRef = doc(collection(db, 'auditLogs'));
          batch.set(auditRef, {
            actorUid: actor.uid,
            actorEmail: actor.email.toLowerCase(),
            actorRole: actor.role,
            action: 'ATTENDANCE_CORRECTION',
            targetCollection: 'attendanceRecords',
            targetId: w.recordId,
            oldValue: live?.status ?? w.existing?.status ?? 'none',
            newValue: w.status,
            reason: w.correctionReason || 'Post-submission update',
            createdAt: serverTimestamp(),
          });
        }
      }

      if (chunk.isFinalChunk && finalizeStatus === 'submitted') {
        batch.update(sessionRef, {
          status: 'submitted',
          submittedAt: clock.iso,
          submittedByUid: actor.uid,
          version: nextSessionVersion,
          updatedAt: clock.iso,
        });
        const auditRef = doc(collection(db, 'auditLogs'));
        batch.set(auditRef, {
          actorUid: actor.uid,
          actorEmail: actor.email.toLowerCase(),
          actorRole: actor.role,
          action: 'SUBMIT_SESSION',
          targetCollection: 'sessions',
          targetId: session.id,
          oldValue: `status=${session.status}`,
          newValue: JSON.stringify({ status: 'submitted', version: nextSessionVersion }),
          reason: '',
          createdAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `sessions/${session.id}`);
      }
    },
  });
}

/**
 * Atomically approves or rejects a leave request together with all matching
 * session attendanceRecord updates and the audit log entry in one Firestore writeBatch.
 * Either every write commits together or the leave request remains 'pending'.
 */
export async function reviewLeaveAtomically(
  actor: UserProfile,
  leaveRequest: LeaveRequest,
  decision: 'approved' | 'rejected',
  reviewerComment: string,
  matchingSessions: AttendanceSession[],
  studentUidForEnrolment: string,
  existingRecordsById: Map<string, AttendanceRecord>,
  clock: ServerTimeInfo = getAuthoritativeNow()
): Promise<void> {
  if (decision === 'approved') {
    assertAtomicLeaveSize(matchingSessions.length);
  }

  const batch = writeBatch(db);
  const leaveRef = doc(db, 'leaveRequests', leaveRequest.id);
  batch.update(leaveRef, {
    status: decision,
    reviewerUid: actor.uid,
    reviewerName: actor.name,
    reviewerRole: actor.role,
    reviewerComment,
    reviewedAt: clock.iso,
    updatedAt: clock.iso,
  });

  if (decision === 'approved') {
    const normalizedEmail = leaveRequest.studentEmail.toLowerCase();
    for (const sess of matchingSessions) {
      const recId = `${sess.id}__${normalizedEmail}`;
      const recRef = doc(db, 'attendanceRecords', recId);
      // Rules deny reading a record that does not exist yet (lecturer/HoD), so treat that as missing.
      const liveSnap = await getDoc(recRef).catch((error: { code?: string }) => {
        if (error.code === 'permission-denied') return null;
        throw error;
      });
      const liveExists = liveSnap?.exists() ?? false;
      const existing = existingRecordsById.get(recId);
      const liveVersion = liveExists ? Number(liveSnap?.data()?.version ?? 1) : 0;

      const payload: Omit<AttendanceRecord, 'id'> = {
        sessionId: sess.id,
        classId: sess.classId,
        className: sess.className,
        subjectId: sess.subjectId,
        subjectName: sess.subjectName,
        departmentId: sess.departmentId,
        date: sess.date,
        lecturerUid: sess.lecturerUid,
        substituteUid: sess.substituteUid ?? '',
        monitorUid: sess.monitorUid ?? '',
        studentUid: studentUidForEnrolment,
        studentEmail: normalizedEmail,
        studentName: leaveRequest.studentName,
        studentCode: leaveRequest.studentCode,
        status: 'leave',
        method: 'leave',
        checkedInAt: existing?.checkedInAt ?? '',
        markedByUid: actor.uid,
        correctionReason: `Approved leave (${leaveRequest.id}): ${reviewerComment}`,
        version: liveExists ? liveVersion + 1 : 1,
        updatedAt: clock.iso,
      };
      if (liveExists) batch.update(recRef, payload);
      else batch.set(recRef, payload);
    }
  }

  const auditRef = doc(collection(db, 'auditLogs'));
  batch.set(auditRef, {
    actorUid: actor.uid,
    actorEmail: actor.email.toLowerCase(),
    actorRole: actor.role,
    action: decision === 'approved' ? 'APPROVE_LEAVE' : 'REJECT_LEAVE',
    targetCollection: 'leaveRequests',
    targetId: leaveRequest.id,
    oldValue: 'status=pending',
    newValue: JSON.stringify({ status: decision, sessionsUpdated: decision === 'approved' ? matchingSessions.length : 0 }),
    reason: reviewerComment,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `leaveRequests/${leaveRequest.id}`);
  }
}

export function generateQrCodeSecret(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function rotateSessionQr(
  sessionId: string
): Promise<{ qrPayload: string; code: string; expiresAtMs: number }> {
  const clock = getAuthoritativeNow();
  const code = generateQrCodeSecret();
  const expiresAtMs = clock.epochMs + 30_000;
  try {
    await setDoc(doc(db, 'sessions', sessionId, 'private', 'qr'), {
      code,
      expiresAt: Timestamp.fromMillis(expiresAtMs),
      updatedAt: serverTimestamp(),
    });
    return {
      qrPayload: JSON.stringify({ sessionId, code }),
      code,
      expiresAtMs,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `sessions/${sessionId}/private/qr`);
  }
}

export async function clearSessionQr(sessionId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'sessions', sessionId, 'private', 'qr'));
  } catch {
    // Best effort cleanup; expired/closed sessions reject QR check-ins in Firestore rules regardless.
  }
}

export async function submitStudentQrCheckIn(
  actor: UserProfile,
  sessionId: string,
  code: string
): Promise<{ session: AttendanceSession; status: 'present' | 'late' }> {
  const trimmedSessionId = sessionId.trim();
  const trimmedCode = code.trim();
  if (!trimmedSessionId || trimmedCode.length < 32 || trimmedCode.length > 256) {
    throw new Error('Invalid QR code payload. Please scan the latest QR code from your lecturer screen.');
  }

  let sessionSnap;
  try {
    sessionSnap = await getDoc(doc(db, 'sessions', trimmedSessionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `sessions/${trimmedSessionId}`);
  }
  if (!sessionSnap.exists()) {
    throw new Error('Session not found or you are not enrolled in this class.');
  }

  const rawSession = sessionSnap.data() as Record<string, unknown>;
  const session = {
    id: sessionSnap.id,
    ...normalizeDocTimestamps(rawSession),
  } as AttendanceSession;

  if (session.status !== 'open') {
    throw new Error('This session is not open for QR check-in.');
  }

  const openedAtTs = rawSession.openedAtTs instanceof Timestamp ? rawSession.openedAtTs.toMillis() : session.openedAtMs;
  if (typeof openedAtTs !== 'number') {
    throw new Error('This session is missing an authoritative opening timestamp.');
  }

  const clock = getAuthoritativeNow();
  const thresholdMs = Math.round(session.lateThresholdMinutes) * 60_000;
  const status: 'present' | 'late' = clock.epochMs <= openedAtTs + thresholdMs ? 'present' : 'late';

  const normalizedEmail = actor.email.toLowerCase();
  const recordId = `${session.id}__${normalizedEmail}`;

  // Write the exact 21 fields whitelisted by firestore.rules canStudentQrCheckIn()
  const payload = {
    sessionId: session.id,
    classId: session.classId,
    className: session.className ?? '',
    subjectId: session.subjectId ?? '',
    subjectName: session.subjectName ?? '',
    departmentId: session.departmentId,
    date: session.date,
    lecturerUid: session.lecturerUid,
    substituteUid: session.substituteUid ?? '',
    monitorUid: session.monitorUid ?? '',
    studentUid: actor.uid,
    studentEmail: normalizedEmail,
    studentName: actor.name,
    studentCode: actor.studentCode ?? '',
    status,
    method: 'qr',
    checkedInAt: serverTimestamp(),
    markedByUid: actor.uid,
    qrCode: trimmedCode,
    version: 1,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'attendanceRecords', recordId), payload);
    return { session, status };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `attendanceRecords/${recordId}`);
  }
}

function buildSessionRecordsConstraints(session: AttendanceSession, actor: UserProfile): QueryConstraint[] | null {
  const constraints: QueryConstraint[] = [where('sessionId', '==', session.id)];

  // Match firestore.rules attendanceRecords read predicates so rules never reject queries
  if (actor.role === 'hod') {
    constraints.push(where('departmentId', '==', actor.departmentId || '__none__'));
  } else if (actor.role === 'lecturer') {
    if (session.lecturerUid === actor.uid) {
      constraints.push(where('lecturerUid', '==', actor.uid));
    } else if (session.substituteUid === actor.uid) {
      constraints.push(where('substituteUid', '==', actor.uid));
    } else {
      return null;
    }
  } else if (actor.role === 'class_monitor') {
    constraints.push(where('monitorUid', '==', actor.uid));
  } else if (actor.role === 'student') {
    constraints.push(where('studentEmail', '==', actor.email.toLowerCase()));
  }

  constraints.push(limit(300));
  return constraints;
}

export async function fetchSessionRecordsOnce(
  session: AttendanceSession,
  actor: UserProfile
): Promise<AttendanceRecord[]> {
  const constraints = buildSessionRecordsConstraints(session, actor);
  if (!constraints) return [];
  const items = await listCollection<AttendanceRecord>('attendanceRecords', constraints);
  return items.sort((a, b) => (b.checkedInAt || b.updatedAt || '').localeCompare(a.checkedInAt || a.updatedAt || ''));
}

export function subscribeToSessionRecords(
  session: AttendanceSession,
  actor: UserProfile,
  onUpdate: (records: AttendanceRecord[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const constraints = buildSessionRecordsConstraints(session, actor);
  if (!constraints) return () => {};
  const q = query(collection(db, 'attendanceRecords'), ...constraints);

  return onSnapshot(
    q,
    (snap) => {
      const next = snap.docs
        .map((d) => ({ id: d.id, ...normalizeDocTimestamps(d.data() as Record<string, unknown>) }) as AttendanceRecord)
        .sort((a, b) => (b.checkedInAt || b.updatedAt || '').localeCompare(a.checkedInAt || a.updatedAt || ''));
      onUpdate(next);
    },
    (err) => {
      onError?.(err instanceof Error ? err : new Error(String(err)));
    }
  );
}

export async function loadScopedCollections(
  user: UserProfile,
  keys: Array<
    | 'users'
    | 'invites'
    | 'departments'
    | 'subjects'
    | 'academicYears'
    | 'semesters'
    | 'rooms'
    | 'holidays'
    | 'classes'
    | 'enrolments'
    | 'timetableEntries'
    | 'sessions'
    | 'records'
    | 'leaveRequests'
    | 'notifications'
    | 'auditLogs'
    | 'settings'
  >,
  options: DataLoadOptions = {}
): Promise<{
  data: Partial<Omit<Awaited<ReturnType<typeof loadRoleScopedData>>, 'partialFlags' | 'cursors'>>;
  partialFlags: Partial<PartialDataFlags>;
  cursors: CursorMap;
}> {
  const out: Record<string, unknown> = {};
  const partialFlags: Partial<PartialDataFlags> = {};
  const cursors: CursorMap = {};
  const email = user.email.toLowerCase();
  const semFilter = options.semesterId?.trim() ? [where('semesterId', '==', options.semesterId.trim())] : [];
  const tasks: Array<Promise<void>> = [];

  for (const key of keys) {
    if (key === 'departments') {
      tasks.push(listCollection<Department>('departments', [limit(100)]).then((v) => { out.departments = v; }));
    } else if (key === 'subjects') {
      tasks.push(listCollection<Subject>('subjects', [limit(200)]).then((v) => { out.subjects = v; }));
    } else if (key === 'academicYears') {
      tasks.push(listCollection<AcademicYear>('academicYears', [limit(30)]).then((v) => { out.academicYears = v; }));
    } else if (key === 'semesters') {
      tasks.push(listCollection<Semester>('semesters', [limit(60)]).then((v) => { out.semesters = v; }));
    } else if (key === 'rooms') {
      tasks.push(listCollection<Room>('rooms', [limit(100)]).then((v) => { out.rooms = v; }));
    } else if (key === 'holidays') {
      tasks.push(listCollection<Holiday>('holidays', [limit(100)]).then((v) => { out.holidays = v; }));
    } else if (key === 'settings') {
      tasks.push(fetchSystemSettings().then((v) => { out.settings = v; }));
    } else if (key === 'notifications') {
      tasks.push(
        fetchPagedCollection<AppNotification>(
          'notifications',
          [where('recipientUid', '==', user.uid)],
          'createdAt',
          PAGE_LIMITS.notifications
        ).then((p) => {
          p.items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          out.notifications = p.items;
          partialFlags.notifications = p.hasMore;
          cursors.notifications = p.lastCursor;
        })
      );
    } else if (key === 'auditLogs' && user.role === 'admin') {
      tasks.push(
        fetchPagedCollection<AuditLogEntry>('auditLogs', [], 'createdAt', PAGE_LIMITS.auditLogs).then((p) => {
          out.auditLogs = p.items;
          partialFlags.auditLogs = p.hasMore;
          cursors.auditLogs = p.lastCursor;
        })
      );
    } else if (key === 'invites' && user.role === 'admin') {
      tasks.push(listCollection<UserInvite>('invites', [limit(500)]).then((v) => { out.invites = v; }));
    } else if (key === 'users') {
      if (user.role === 'admin') {
        tasks.push(listCollection<UserProfile>('users', [limit(500)]).then((v) => { out.users = v; }));
      } else if (user.role === 'hod') {
        tasks.push(
          listCollection<UserProfile>('users', [where('departmentId', '==', user.departmentId || '__none__'), limit(300)]).then((v) => {
            out.users = v;
          })
        );
      } else if (user.role === 'lecturer') {
        tasks.push(
          listCollection<UserProfile>('users', [where('role', 'in', ['student', 'class_monitor', 'lecturer']), limit(300)]).then((v) => {
            out.users = v;
          })
        );
      }
    } else if (key === 'classes') {
      const constraints: QueryConstraint[] =
        user.role === 'admin'
          ? [limit(300)]
          : user.role === 'hod'
            ? [where('departmentId', '==', user.departmentId || '__none__'), limit(200)]
            : user.role === 'lecturer'
              ? [where('lecturerUid', '==', user.uid), limit(100)]
              : [where('monitorUid', '==', user.uid), limit(50)];
      if (user.role !== 'student') {
        tasks.push(listCollection<ClassSection>('classes', constraints).then((v) => { out.classes = v; }));
      }
    } else if (key === 'enrolments') {
      const constraints: QueryConstraint[] =
        user.role === 'admin'
          ? [limit(1000)]
          : user.role === 'hod'
            ? [where('departmentId', '==', user.departmentId || '__none__'), limit(800)]
            : user.role === 'lecturer'
              ? [where('lecturerUid', '==', user.uid), limit(500)]
              : user.role === 'class_monitor'
                ? [where('monitorUid', '==', user.uid), limit(300)]
                : [where('studentEmail', '==', email), limit(50)];
      tasks.push(listCollection<Enrolment>('enrolments', constraints).then((v) => { out.enrolments = v; }));
    } else if (key === 'timetableEntries') {
      if (user.role === 'admin') {
        tasks.push(listCollection<TimetableEntry>('timetableEntries', [limit(500)]).then((v) => { out.timetableEntries = v; }));
      } else if (user.role === 'hod') {
        tasks.push(listCollection<TimetableEntry>('timetableEntries', [where('departmentId', '==', user.departmentId || '__none__'), limit(300)]).then((v) => { out.timetableEntries = v; }));
      } else if (user.role === 'lecturer') {
        tasks.push(listCollection<TimetableEntry>('timetableEntries', [where('lecturerUid', '==', user.uid), limit(150)]).then((v) => { out.timetableEntries = v; }));
      }
    } else if (key === 'sessions') {
      if (user.role === 'admin') {
        tasks.push(
          fetchPagedCollection<AttendanceSession>('sessions', semFilter, 'date', PAGE_LIMITS.sessions).then((p) => {
            p.items.sort((a, b) => `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`));
            out.sessions = p.items;
            partialFlags.sessions = p.hasMore;
            cursors.sessions = p.lastCursor;
          })
        );
      } else if (user.role === 'hod') {
        tasks.push(
          fetchPagedCollection<AttendanceSession>(
            'sessions',
            [where('departmentId', '==', user.departmentId || '__none__'), ...semFilter],
            'date',
            PAGE_LIMITS.sessions
          ).then((p) => {
            p.items.sort((a, b) => `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`));
            out.sessions = p.items;
            partialFlags.sessions = p.hasMore;
            cursors.sessions = p.lastCursor;
          })
        );
      } else if (user.role === 'lecturer') {
        tasks.push(
          Promise.all([
            fetchPagedCollection<AttendanceSession>('sessions', [where('lecturerUid', '==', user.uid), ...semFilter], 'date', PAGE_LIMITS.sessions),
            fetchPagedCollection<AttendanceSession>('sessions', [where('substituteUid', '==', user.uid), ...semFilter], 'date', PAGE_LIMITS.sessions),
          ]).then(([own, sub]) => {
            const map = new Map<string, AttendanceSession>();
            for (const s of [...own.items, ...sub.items]) map.set(s.id, s);
            out.sessions = Array.from(map.values()).sort((a, b) => `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`));
            partialFlags.sessions = own.hasMore || sub.hasMore;
            cursors.sessions = own.lastCursor;
          })
        );
      } else if (user.role === 'class_monitor') {
        tasks.push(
          fetchPagedCollection<AttendanceSession>(
            'sessions',
            [where('monitorUid', '==', user.uid), ...semFilter],
            'date',
            PAGE_LIMITS.sessions
          ).then((p) => {
            p.items.sort((a, b) => `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`));
            out.sessions = p.items;
            partialFlags.sessions = p.hasMore;
            cursors.sessions = p.lastCursor;
          })
        );
      }
    } else if (key === 'records') {
      if (user.role === 'admin') {
        tasks.push(
          fetchPagedCollection<AttendanceRecord>('attendanceRecords', [], 'date', PAGE_LIMITS.records).then((p) => {
            p.items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
            out.records = p.items;
            partialFlags.records = p.hasMore;
            cursors.records = p.lastCursor;
          })
        );
      } else if (user.role === 'hod') {
        tasks.push(
          fetchPagedCollection<AttendanceRecord>(
            'attendanceRecords',
            [where('departmentId', '==', user.departmentId || '__none__')],
            'date',
            PAGE_LIMITS.records
          ).then((p) => {
            p.items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
            out.records = p.items;
            partialFlags.records = p.hasMore;
            cursors.records = p.lastCursor;
          })
        );
      } else if (user.role === 'lecturer') {
        tasks.push(
          Promise.all([
            fetchPagedCollection<AttendanceRecord>('attendanceRecords', [where('lecturerUid', '==', user.uid)], 'date', PAGE_LIMITS.records),
            fetchPagedCollection<AttendanceRecord>('attendanceRecords', [where('substituteUid', '==', user.uid)], 'date', PAGE_LIMITS.records),
          ]).then(([own, sub]) => {
            const map = new Map<string, AttendanceRecord>();
            for (const r of [...own.items, ...sub.items]) map.set(r.id, r);
            out.records = Array.from(map.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
            partialFlags.records = own.hasMore || sub.hasMore;
            cursors.records = own.lastCursor;
          })
        );
      } else if (user.role === 'class_monitor') {
        tasks.push(
          fetchPagedCollection<AttendanceRecord>('attendanceRecords', [where('monitorUid', '==', user.uid)], 'date', PAGE_LIMITS.records).then((p) => {
            p.items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
            out.records = p.items;
            partialFlags.records = p.hasMore;
            cursors.records = p.lastCursor;
          })
        );
      } else {
        tasks.push(
          fetchPagedCollection<AttendanceRecord>('attendanceRecords', [where('studentEmail', '==', email)], 'date', PAGE_LIMITS.records).then((p) => {
            p.items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
            out.records = p.items;
            partialFlags.records = p.hasMore;
            cursors.records = p.lastCursor;
          })
        );
      }
    } else if (key === 'leaveRequests') {
      const base: QueryConstraint[] =
        user.role === 'admin'
          ? []
          : user.role === 'hod'
            ? [where('departmentId', '==', user.departmentId || '__none__')]
            : user.role === 'lecturer'
              ? [where('lecturerUid', '==', user.uid)]
              : user.role === 'student'
                ? [where('studentUid', '==', user.uid)]
                : [];
      if (user.role !== 'class_monitor') {
        tasks.push(
          fetchPagedCollection<LeaveRequest>('leaveRequests', base, 'createdAt', PAGE_LIMITS.leaveRequests).then((p) => {
            p.items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
            out.leaveRequests = p.items;
            partialFlags.leaveRequests = p.hasMore;
            cursors.leaveRequests = p.lastCursor;
          })
        );
      }
    }
  }

  await Promise.all(tasks);
  return {
    data: out as Partial<Omit<Awaited<ReturnType<typeof loadRoleScopedData>>, 'partialFlags' | 'cursors'>>,
    partialFlags,
    cursors,
  };
}

export async function markNotificationRead(notifId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notifId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notifId}`);
  }
}

export async function exportFullCollegeBackup(actor: UserProfile, data: Record<string, unknown>): Promise<void> {
  const clock = getAuthoritativeNow();
  await writeAuditLog(actor, {
    action: 'FULL_DATA_EXPORT',
    targetCollection: 'system',
    targetId: `backup_${clock.date}`,
    newValue: `Exported backup snapshot at ${clock.iso}`,
  }, clock);

  const payload = {
    exportedAt: clock.iso,
    timezone: clock.timezone,
    exportedBy: actor.email,
    schemaVersion: 1,
    collections: data,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
  await saveBlobFile(blob, `rollcall-backup-${clock.date}.json`);
}

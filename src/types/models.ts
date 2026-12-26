export type UserRole = 'admin' | 'hod' | 'lecturer' | 'class_monitor' | 'student';

export type AttendanceStatus = 'present' | 'late' | 'absent' | 'leave';
export type AttendanceMethod = 'manual' | 'qr' | 'leave' | 'auto';
export type SessionStatus = 'draft' | 'open' | 'submitted' | 'cancelled';
export type LeaveRequestType = 'leave' | 'permission';
export type LeaveRequestStatus = 'pending' | 'approved' | 'rejected';
export type LanguageCode = 'en' | 'km';

export interface UserProfile {
  uid: string;
  email: string;
  name: string;
  role: UserRole;
  active: boolean;
  departmentId: string;
  studentCode?: string;
  preferredLanguage?: LanguageCode;
  theme?: 'light' | 'dark';
  guideDismissed?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserInvite {
  id: string; // lowercase email
  email: string;
  name: string;
  role: UserRole;
  departmentId: string;
  studentCode?: string;
  active: boolean;
  linkedUid: string;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface Department {
  id: string;
  code: string;
  name: string;
  hodUid?: string;
  hodName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Subject {
  id: string;
  code: string;
  name: string;
  departmentId: string;
  credits: number;
  createdAt: string;
  updatedAt: string;
}

export interface AcademicYear {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  active: boolean;
  archived: boolean;
  createdAt: string;
}

export interface Semester {
  id: string;
  academicYearId: string;
  name: string;
  startDate: string;
  endDate: string;
  active: boolean;
  archived: boolean;
  archivedAt?: string;
  createdAt: string;
}

export interface Room {
  id: string;
  code: string;
  name: string;
  building: string;
  capacity: number;
  active: boolean;
  createdAt: string;
}

export interface Holiday {
  id: string;
  date: string; // YYYY-MM-DD
  name: string;
  description?: string;
  academicYearId?: string;
  createdAt: string;
}

export interface ClassSection {
  id: string;
  code: string;
  name: string;
  subjectId: string;
  subjectName: string;
  departmentId: string;
  semesterId: string;
  academicYearId: string;
  lecturerUid: string;
  lecturerEmail: string;
  lecturerName: string;
  monitorUid: string;
  monitorEmail: string;
  monitorName: string;
  roomId: string;
  lateThresholdMinutes: number;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Enrolment {
  id: string; // `${classId}__${studentEmail.toLowerCase()}`
  classId: string;
  className: string;
  subjectName?: string;
  departmentId: string;
  lecturerUid: string;
  monitorUid: string;
  studentUid: string;
  studentEmail: string;
  studentName: string;
  studentCode: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TimetableEntry {
  id: string;
  classId: string;
  className: string;
  subjectName: string;
  departmentId: string;
  semesterId: string;
  lecturerUid: string;
  lecturerName: string;
  roomId: string;
  roomCode: string;
  dayOfWeek: number; // 1 = Mon .. 7 = Sun
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SessionRosterStudent {
  studentUid: string;
  studentEmail: string;
  studentName: string;
  studentCode: string;
}

export interface AttendanceSession {
  id: string;
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  departmentId: string;
  semesterId: string;
  date: string; // YYYY-MM-DD (Asia/Phnom_Penh)
  startTime: string;
  endTime: string;
  roomId: string;
  roomCode: string;
  lecturerUid: string;
  lecturerName: string;
  substituteUid: string;
  substituteName: string;
  monitorUid: string;
  status: SessionStatus;
  isMakeup: boolean;
  cancelReason?: string;
  holidayReason?: string;
  lateThresholdMinutes: number;
  roster: SessionRosterStudent[];
  openedAt?: string;
  openedAtMs?: number;
  openedAtTs?: unknown;
  submittedAt?: string;
  submittedByUid?: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface AttendanceRecord {
  id: string; // `${sessionId}__${studentEmail.toLowerCase()}`
  sessionId: string;
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  departmentId: string;
  date: string;
  lecturerUid: string;
  substituteUid: string;
  monitorUid: string;
  studentUid: string;
  studentEmail: string;
  studentName: string;
  studentCode: string;
  status: AttendanceStatus;
  method: AttendanceMethod;
  checkedInAt?: string;
  markedByUid: string;
  correctionReason?: string;
  qrCode?: string;
  version: number;
  updatedAt: string;
}

export interface LeaveRequest {
  id: string;
  studentUid: string;
  studentEmail: string;
  studentName: string;
  studentCode: string;
  classId: string;
  className: string;
  departmentId: string;
  lecturerUid: string;
  type: LeaveRequestType;
  fromDate: string;
  toDate: string;
  reason: string;
  status: LeaveRequestStatus;
  reviewerUid?: string;
  reviewerName?: string;
  reviewerRole?: UserRole;
  reviewerComment?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppNotification {
  id: string;
  recipientUid: string;
  title: string;
  body: string;
  kind: 'leave_status' | 'low_attendance' | 'session_reminder' | 'system';
  read: boolean;
  linkTab?: NavTab;
  leaveRequestId?: string;
  classId?: string;
  sessionId?: string;
  departmentId?: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorRole: UserRole;
  action: string;
  targetCollection: string;
  targetId: string;
  oldValue?: string;
  newValue?: string;
  reason?: string;
  createdAt: string;
}

export interface SystemSettings {
  lowAttendanceThreshold: number; // default 80
  retentionDays: number; // default 1095 (3 years)
  privacyNoticeEn: string;
  privacyNoticeKm: string;
  updatedAt: string;
  updatedByUid?: string;
}

export interface OfflineAttendanceDraft {
  sessionId: string;
  baseSessionVersion: number;
  savedAt: string;
  entries: Record<
    string,
    {
      status: AttendanceStatus;
      baseRecordVersion: number;
      correctionReason?: string;
    }
  >;
}

export type NavTab =
  | 'dashboard'
  | 'attendance'
  | 'checkin'
  | 'timetable'
  | 'leave'
  | 'reports'
  | 'students'
  | 'admin'
  | 'notifications'
  | 'audit'
  | 'settings';

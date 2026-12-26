import type {
  AcademicYear,
  AppNotification,
  AttendanceRecord,
  AttendanceSession,
  AttendanceStatus,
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
  UserRole,
} from '../types/models';
import { formatLocalPhnomPenhNow } from './api';

export interface IsolatedDemoStore {
  users: UserProfile[];
  invites: UserInvite[];
  departments: Department[];
  subjects: Subject[];
  academicYears: AcademicYear[];
  semesters: Semester[];
  rooms: Room[];
  holidays: Holiday[];
  classes: ClassSection[];
  enrolments: Enrolment[];
  timetableEntries: TimetableEntry[];
  sessions: AttendanceSession[];
  records: AttendanceRecord[];
  leaveRequests: LeaveRequest[];
  notifications: AppNotification[];
  auditLogs: AuditLogEntry[];
  settings: SystemSettings;
}

function shiftDateString(baseDate: string, deltaDays: number): string {
  const [y, m, d] = baseDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function minutesToHm(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function hmToMinutes(hm: string): number {
  const [h, m] = hm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 8 * 60;
  return h * 60 + m;
}

export function createIsolatedDemoStore(): IsolatedDemoStore {
  const clock = formatLocalPhnomPenhNow();
  const today = clock.date;
  const nowIso = clock.iso;
  const nowMins = hmToMinutes(clock.hm);
  // Anchor today's live session right around the current Phnom Penh time (started ~15m ago, ~105m left)
  const liveStartMins = Math.max(0, Math.min(22 * 60, Math.floor((nowMins - 15) / 5) * 5));
  const liveEndMins = Math.min(23 * 60 + 55, liveStartMins + 120);
  const liveStartHm = minutesToHm(liveStartMins);
  const liveEndHm = minutesToHm(liveEndMins);
  const nextStartMins = liveEndMins + 30 <= 22 * 60 + 30 ? liveEndMins + 30 : Math.max(0, liveStartMins - 150);
  const nextEndMins = Math.min(23 * 60 + 55, nextStartMins + 120);
  const nextStartHm = minutesToHm(nextStartMins);
  const nextEndHm = minutesToHm(nextEndMins);

  const studentDefs: Array<{ uid: string; email: string; name: string; code: string; role?: UserRole }> = [
    { uid: 'demo-monitor', email: 'monitor@demo.college.edu.kh', name: 'Bopha Seng', code: 'CS-2026-001', role: 'class_monitor' },
    { uid: 'demo-student', email: 'student@demo.college.edu.kh', name: 'Sovann Pich', code: 'CS-2026-014' },
    { uid: 'demo-student-2', email: 'maly.chhun@demo.college.edu.kh', name: 'Maly Chhun', code: 'CS-2026-015' },
    { uid: 'demo-student-3', email: 'dara.sok@demo.college.edu.kh', name: 'Dara Sok', code: 'CS-2026-016' },
    { uid: 'demo-student-4', email: 'sreyneath.lim@demo.college.edu.kh', name: 'Sreyneath Lim', code: 'CS-2026-017' },
    { uid: 'demo-student-5', email: 'visal.nhem@demo.college.edu.kh', name: 'Visal Nhem', code: 'CS-2026-018' },
    { uid: 'demo-student-6', email: 'kanya.ouk@demo.college.edu.kh', name: 'Kanya Ouk', code: 'CS-2026-019' },
    { uid: 'demo-student-7', email: 'piseth.heng@demo.college.edu.kh', name: 'Piseth Heng', code: 'CS-2026-020' },
    { uid: 'demo-student-8', email: 'chantra.ly@demo.college.edu.kh', name: 'Chantra Ly', code: 'CS-2026-021' },
    { uid: 'demo-student-9', email: 'rith.kim@demo.college.edu.kh', name: 'Rith Kim', code: 'CS-2026-022' },
    { uid: 'demo-student-10', email: 'soklin.tey@demo.college.edu.kh', name: 'Soklin Tey', code: 'CS-2026-023' },
    { uid: 'demo-student-11', email: 'vireak.meas@demo.college.edu.kh', name: 'Vireak Meas', code: 'CS-2026-024' },
    { uid: 'demo-student-12', email: 'nita.chea@demo.college.edu.kh', name: 'Nita Chea', code: 'CS-2026-025' },
    { uid: 'demo-student-13', email: 'bunthoeun.phan@demo.college.edu.kh', name: 'Bunthoeun Phan', code: 'CS-2026-026' },
  ];

  const users: UserProfile[] = [
    {
      uid: 'demo-admin',
      email: 'admin@demo.college.edu.kh',
      name: 'Sokha Chan (Admin)',
      role: 'admin',
      active: true,
      departmentId: 'dept-cs',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      uid: 'demo-hod',
      email: 'hod.cs@demo.college.edu.kh',
      name: 'Dr. Dara Meas (HoD)',
      role: 'hod',
      active: true,
      departmentId: 'dept-cs',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      uid: 'demo-lecturer',
      email: 'lecturer@demo.college.edu.kh',
      name: 'Prof. Vanna Keo',
      role: 'lecturer',
      active: true,
      departmentId: 'dept-cs',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      uid: 'demo-lecturer-2',
      email: 'substitute@demo.college.edu.kh',
      name: 'Prof. Rithy Nhem',
      role: 'lecturer',
      active: true,
      departmentId: 'dept-cs',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    ...studentDefs.map((s) => ({
      uid: s.uid,
      email: s.email,
      name: s.name,
      role: (s.role ?? 'student') as UserRole,
      active: true,
      departmentId: 'dept-cs',
      studentCode: s.code,
      createdAt: nowIso,
      updatedAt: nowIso,
    })),
  ];

  const invites: UserInvite[] = [
    {
      id: 'new.student@demo.college.edu.kh',
      email: 'new.student@demo.college.edu.kh',
      name: 'Sreymao Touch',
      role: 'student',
      departmentId: 'dept-cs',
      studentCode: 'CS-2026-041',
      active: true,
      linkedUid: '',
      createdByUid: 'demo-admin',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const departments: Department[] = [
    { id: 'dept-cs', code: 'CS', name: 'Computer Science', hodUid: 'demo-hod', hodName: 'Dr. Dara Meas', createdAt: nowIso, updatedAt: nowIso },
    { id: 'dept-ba', code: 'BA', name: 'Business Administration', createdAt: nowIso, updatedAt: nowIso },
  ];

  const subjects: Subject[] = [
    { id: 'sub-web', code: 'CS301', name: 'Web Application Engineering', departmentId: 'dept-cs', credits: 3, createdAt: nowIso, updatedAt: nowIso },
    { id: 'sub-db', code: 'CS304', name: 'Database Systems', departmentId: 'dept-cs', credits: 3, createdAt: nowIso, updatedAt: nowIso },
    { id: 'sub-sec', code: 'CS310', name: 'Cybersecurity Fundamentals', departmentId: 'dept-cs', credits: 3, createdAt: nowIso, updatedAt: nowIso },
    { id: 'sub-mob', code: 'CS322', name: 'Mobile App Development', departmentId: 'dept-cs', credits: 3, createdAt: nowIso, updatedAt: nowIso },
  ];

  const academicYears: AcademicYear[] = [
    { id: 'ay-2026', name: '2025-2026', startDate: '2025-10-01', endDate: '2026-08-31', active: true, archived: false, createdAt: nowIso },
  ];

  const semesters: Semester[] = [
    { id: 'sem-1', academicYearId: 'ay-2026', name: 'Semester 2 (2026)', startDate: '2026-02-01', endDate: '2026-07-31', active: true, archived: false, createdAt: nowIso },
  ];

  const rooms: Room[] = [
    { id: 'room-a201', code: 'A201', name: 'Software Lab A201', building: 'Building A', capacity: 45, active: true, createdAt: nowIso },
    { id: 'room-b104', code: 'B104', name: 'Lecture Hall B104', building: 'Building B', capacity: 60, active: true, createdAt: nowIso },
    { id: 'room-c302', code: 'C302', name: 'Network Lab C302', building: 'Building C', capacity: 35, active: true, createdAt: nowIso },
    { id: 'room-a105', code: 'A105', name: 'Mobile Studio A105', building: 'Building A', capacity: 40, active: true, createdAt: nowIso },
  ];

  const holidays: Holiday[] = [
    { id: 'hol-kny', date: '2026-04-14', name: 'Khmer New Year', description: 'National Public Holiday', academicYearId: 'ay-2026', createdAt: nowIso },
    { id: 'hol-visak', date: '2026-05-01', name: 'International Labor Day', description: 'National Public Holiday', academicYearId: 'ay-2026', createdAt: nowIso },
  ];

  const classes: ClassSection[] = [
    {
      id: 'cls-cs301-a',
      code: 'CS301-A',
      name: 'CS301 Section A',
      subjectId: 'sub-web',
      subjectName: 'Web Application Engineering',
      departmentId: 'dept-cs',
      semesterId: 'sem-1',
      academicYearId: 'ay-2026',
      lecturerUid: 'demo-lecturer',
      lecturerEmail: 'lecturer@demo.college.edu.kh',
      lecturerName: 'Prof. Vanna Keo',
      monitorUid: 'demo-monitor',
      monitorEmail: 'monitor@demo.college.edu.kh',
      monitorName: 'Bopha Seng',
      roomId: 'room-a201',
      lateThresholdMinutes: 15,
      archived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'cls-cs304-b',
      code: 'CS304-B',
      name: 'CS304 Section B',
      subjectId: 'sub-db',
      subjectName: 'Database Systems',
      departmentId: 'dept-cs',
      semesterId: 'sem-1',
      academicYearId: 'ay-2026',
      lecturerUid: 'demo-lecturer',
      lecturerEmail: 'lecturer@demo.college.edu.kh',
      lecturerName: 'Prof. Vanna Keo',
      monitorUid: 'demo-monitor',
      monitorEmail: 'monitor@demo.college.edu.kh',
      monitorName: 'Bopha Seng',
      roomId: 'room-b104',
      lateThresholdMinutes: 10,
      archived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'cls-cs310-a',
      code: 'CS310-A',
      name: 'CS310 Section A',
      subjectId: 'sub-sec',
      subjectName: 'Cybersecurity Fundamentals',
      departmentId: 'dept-cs',
      semesterId: 'sem-1',
      academicYearId: 'ay-2026',
      lecturerUid: 'demo-lecturer',
      lecturerEmail: 'lecturer@demo.college.edu.kh',
      lecturerName: 'Prof. Vanna Keo',
      monitorUid: 'demo-monitor',
      monitorEmail: 'monitor@demo.college.edu.kh',
      monitorName: 'Bopha Seng',
      roomId: 'room-c302',
      lateThresholdMinutes: 10,
      archived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'cls-cs322-b',
      code: 'CS322-B',
      name: 'CS322 Section B',
      subjectId: 'sub-mob',
      subjectName: 'Mobile App Development',
      departmentId: 'dept-cs',
      semesterId: 'sem-1',
      academicYearId: 'ay-2026',
      lecturerUid: 'demo-lecturer-2',
      lecturerEmail: 'substitute@demo.college.edu.kh',
      lecturerName: 'Prof. Rithy Nhem',
      monitorUid: 'demo-monitor',
      monitorEmail: 'monitor@demo.college.edu.kh',
      monitorName: 'Bopha Seng',
      roomId: 'room-a105',
      lateThresholdMinutes: 15,
      archived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  // Enrol all 14 students in CS301-A, CS304-B, CS310-A, and CS322-B
  const enrolments: Enrolment[] = [];
  for (const cls of classes) {
    for (const s of studentDefs) {
      enrolments.push({
        id: `${cls.id}__${s.email}`,
        classId: cls.id,
        className: cls.name,
        subjectName: cls.subjectName,
        departmentId: cls.departmentId,
        lecturerUid: cls.lecturerUid,
        monitorUid: cls.monitorUid,
        studentUid: s.uid,
        studentEmail: s.email,
        studentName: s.name,
        studentCode: s.code,
        active: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
  }

  // Full Monday–Friday weekly timetable across 4 rooms
  const timetableEntries: TimetableEntry[] = [
    { id: 'tt-mon-1', classId: 'cls-cs301-a', className: 'CS301 Section A', subjectName: 'Web Application Engineering', departmentId: 'dept-cs', semesterId: 'sem-1', lecturerUid: 'demo-lecturer', lecturerName: 'Prof. Vanna Keo', roomId: 'room-a201', roomCode: 'A201', dayOfWeek: 1, startTime: '08:00', endTime: '10:00', archived: false, createdAt: nowIso, updatedAt: nowIso },
    { id: 'tt-mon-2', classId: 'cls-cs304-b', className: 'CS304 Section B', subjectName: 'Database Systems', departmentId: 'dept-cs', semesterId: 'sem-1', lecturerUid: 'demo-lecturer', lecturerName: 'Prof. Vanna Keo', roomId: 'room-b104', roomCode: 'B104', dayOfWeek: 1, startTime: '13:30', endTime: '15:30', archived: false, createdAt: nowIso, updatedAt: nowIso },
    { id: 'tt-tue-1', classId: 'cls-cs310-a', className: 'CS310 Section A', subjectName: 'Cybersecurity Fundamentals', departmentId: 'dept-cs', semesterId: 'sem-1', lecturerUid: 'demo-lecturer', lecturerName: 'Prof. Vanna Keo', roomId: 'room-c302', roomCode: 'C302', dayOfWeek: 2, startTime: '09:00', endTime: '11:00', archived: false, createdAt: nowIso, updatedAt: nowIso },
    { id: 'tt-tue-2', classId: 'cls-cs322-b', className: 'CS322 Section B', subjectName: 'Mobile App Development', departmentId: 'dept-cs', semesterId: 'sem-1', lecturerUid: 'demo-lecturer-2', lecturerName: 'Prof. Rithy Nhem', roomId: 'room-a105', roomCode: 'A105', dayOfWeek: 2, startTime: '14:00', endTime: '16:00', archived: false, createdAt: nowIso, updatedAt: nowIso },
    { id: 'tt-wed-1', classId: 'cls-cs301-a', className: 'CS301 Section A', subjectName: 'Web Application Engineering', departmentId: 'dept-cs', semesterId: 'sem-1', lecturerUid: 'demo-lecturer', lecturerName: 'Prof. Vanna Keo', roomId: 'room-a201', roomCode: 'A201', dayOfWeek: 3, startTime: '08:00', endTime: '10:00', archived: false, createdAt: nowIso, updatedAt: nowIso },
    { id: 'tt-wed-2', classId: 'cls-cs304-b', className: 'CS304 Section B', subjectName: 'Database Systems', departmentId: 'dept-cs', semesterId: 'sem-1', lecturerUid: 'demo-lecturer', lecturerName: 'Prof. Vanna Keo', roomId: 'room-b104', roomCode: 'B104', dayOfWeek: 3, startTime: '13:30', endTime: '15:30', archived: false, createdAt: nowIso, updatedAt: nowIso },
    { id: 'tt-thu-1', classId: 'cls-cs310-a', className: 'CS310 Section A', subjectName: 'Cybersecurity Fundamentals', departmentId: 'dept-cs', semesterId: 'sem-1', lecturerUid: 'demo-lecturer', lecturerName: 'Prof. Vanna Keo', roomId: 'room-c302', roomCode: 'C302', dayOfWeek: 4, startTime: '08:30', endTime: '10:30', archived: false, createdAt: nowIso, updatedAt: nowIso },
    { id: 'tt-fri-1', classId: 'cls-cs322-b', className: 'CS322 Section B', subjectName: 'Mobile App Development', departmentId: 'dept-cs', semesterId: 'sem-1', lecturerUid: 'demo-lecturer-2', lecturerName: 'Prof. Rithy Nhem', roomId: 'room-a105', roomCode: 'A105', dayOfWeek: 5, startTime: '10:00', endTime: '12:00', archived: false, createdAt: nowIso, updatedAt: nowIso },
    { id: 'tt-fri-2', classId: 'cls-cs301-a', className: 'CS301 Section A', subjectName: 'Web Application Engineering', departmentId: 'dept-cs', semesterId: 'sem-1', lecturerUid: 'demo-lecturer', lecturerName: 'Prof. Vanna Keo', roomId: 'room-a201', roomCode: 'A201', dayOfWeek: 5, startTime: '14:00', endTime: '16:00', archived: false, createdAt: nowIso, updatedAt: nowIso },
  ];

  // Align today's CS301-A timetable slot with the live session time around current Phnom Penh time
  const existingTodayCs301 = timetableEntries.find(
    (tt) => tt.dayOfWeek === clock.dayOfWeek && tt.classId === 'cls-cs301-a'
  );
  if (existingTodayCs301) {
    existingTodayCs301.startTime = liveStartHm;
    existingTodayCs301.endTime = liveEndHm;
  } else {
    timetableEntries.push({
      id: 'tt-today-live',
      classId: 'cls-cs301-a',
      className: 'CS301 Section A',
      subjectName: 'Web Application Engineering',
      departmentId: 'dept-cs',
      semesterId: 'sem-1',
      lecturerUid: 'demo-lecturer',
      lecturerName: 'Prof. Vanna Keo',
      roomId: 'room-a201',
      roomCode: 'A201',
      dayOfWeek: clock.dayOfWeek,
      startTime: liveStartHm,
      endTime: liveEndHm,
      archived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  // Ensure a second class also appears today near the current Phnom Penh time
  const existingTodaySecond = timetableEntries.find(
    (tt) => tt.dayOfWeek === clock.dayOfWeek && tt.classId !== 'cls-cs301-a'
  );
  if (existingTodaySecond) {
    existingTodaySecond.startTime = nextStartHm;
    existingTodaySecond.endTime = nextEndHm;
  } else {
    timetableEntries.push({
      id: 'tt-today-next',
      classId: 'cls-cs304-b',
      className: 'CS304 Section B',
      subjectName: 'Database Systems',
      departmentId: 'dept-cs',
      semesterId: 'sem-1',
      lecturerUid: 'demo-lecturer',
      lecturerName: 'Prof. Vanna Keo',
      roomId: 'room-b104',
      roomCode: 'B104',
      dayOfWeek: clock.dayOfWeek,
      startTime: nextStartHm,
      endTime: nextEndHm,
      archived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  const fullRoster = studentDefs.map((s) => ({
    studentUid: s.uid,
    studentEmail: s.email,
    studentName: s.name,
    studentCode: s.code,
  }));

  const makeSession = (
    id: string,
    cls: ClassSection,
    date: string,
    startTime: string,
    endTime: string,
    roomCode: string,
    status: AttendanceSession['status'],
    minutesAgo: number
  ): AttendanceSession => ({
    id,
    classId: cls.id,
    className: cls.name,
    subjectId: cls.subjectId,
    subjectName: cls.subjectName,
    departmentId: cls.departmentId,
    semesterId: cls.semesterId,
    date,
    startTime,
    endTime,
    roomId: cls.roomId,
    roomCode,
    lecturerUid: cls.lecturerUid,
    lecturerName: cls.lecturerName,
    substituteUid: '',
    substituteName: '',
    monitorUid: cls.monitorUid,
    status,
    isMakeup: false,
    lateThresholdMinutes: cls.lateThresholdMinutes,
    roster: fullRoster,
    openedAt: new Date(clock.epochMs - minutesAgo * 60_000).toISOString(),
    openedAtMs: clock.epochMs - minutesAgo * 60_000,
    ...(status === 'submitted' ? { submittedAt: nowIso, submittedByUid: cls.lecturerUid } : {}),
    version: status === 'submitted' ? 2 : 1,
    createdAt: new Date(clock.epochMs - minutesAgo * 60_000).toISOString(),
    updatedAt: nowIso,
  });

  const cs301 = classes[0];
  const cs304 = classes[1];
  const cs310 = classes[2];
  const cs322 = classes[3];

  const sessions: AttendanceSession[] = [
    // 1 LIVE open session today centered on current Phnom Penh time (9 checked in via QR, 5 unmarked)
    makeSession('sess-live-today', cs301, today, liveStartHm, liveEndHm, 'A201', 'open', 8),
    // 5 historical submitted sessions across the past 2 weeks
    makeSession('sess-hist-1', cs304, shiftDateString(today, -1), '13:30', '15:30', 'B104', 'submitted', 1500),
    makeSession('sess-hist-2', cs310, shiftDateString(today, -3), '09:00', '11:00', 'C302', 'submitted', 4300),
    makeSession('sess-hist-3', cs301, shiftDateString(today, -5), '08:00', '10:00', 'A201', 'submitted', 7200),
    makeSession('sess-hist-4', cs304, shiftDateString(today, -8), '13:30', '15:30', 'B104', 'submitted', 11500),
    makeSession('sess-hist-5', cs322, shiftDateString(today, -10), '10:00', '12:00', 'A105', 'submitted', 14400),
  ];

  const records: AttendanceRecord[] = [];
  const pushRecord = (
    sess: AttendanceSession,
    studentIdx: number,
    status: AttendanceStatus,
    method: AttendanceRecord['method'],
    minutesAgo = 2,
    correctionReason = ''
  ) => {
    const s = studentDefs[studentIdx];
    const ts = new Date(clock.epochMs - minutesAgo * 60_000).toISOString();
    records.push({
      id: `${sess.id}__${s.email}`,
      sessionId: sess.id,
      classId: sess.classId,
      className: sess.className,
      subjectId: sess.subjectId,
      subjectName: sess.subjectName,
      departmentId: sess.departmentId,
      date: sess.date,
      lecturerUid: sess.lecturerUid,
      substituteUid: '',
      monitorUid: sess.monitorUid,
      studentUid: s.uid,
      studentEmail: s.email,
      studentName: s.name,
      studentCode: s.code,
      status,
      method,
      checkedInAt: method === 'qr' ? ts : '',
      markedByUid: method === 'qr' ? s.uid : sess.lecturerUid,
      correctionReason,
      version: 1,
      updatedAt: ts,
    });
  };

  // LIVE open session today: 9 students checked in via QR (7 Present, 2 Late), 5 unmarked
  const liveStatuses: Array<[number, AttendanceStatus, number]> = [
    [0, 'present', 7],
    [1, 'present', 6],
    [2, 'late', 2],
    [3, 'present', 6],
    [4, 'present', 5],
    [5, 'present', 4],
    [6, 'late', 1],
    [7, 'present', 3],
    [8, 'present', 3],
  ];
  for (const [idx, st, mins] of liveStatuses) {
    pushRecord(sessions[0], idx, st, 'qr', mins);
  }

  // Historical submitted sessions — engineered so 2 students (Maly #2, Vireak #11) fall below 80%,
  // and Sovann (#1) has varied subject rates with real Miss Buffer callouts!
  const histPatterns: Record<string, AttendanceStatus[]> = {
    'sess-hist-1': ['present', 'present', 'absent', 'present', 'present', 'late', 'present', 'present', 'present', 'leave', 'present', 'absent', 'present', 'present'],
    'sess-hist-2': ['present', 'absent', 'absent', 'present', 'late', 'present', 'present', 'present', 'absent', 'present', 'present', 'absent', 'present', 'present'],
    'sess-hist-3': ['present', 'present', 'present', 'present', 'present', 'present', 'late', 'present', 'present', 'present', 'present', 'absent', 'present', 'late'],
    'sess-hist-4': ['present', 'present', 'absent', 'present', 'present', 'present', 'present', 'absent', 'present', 'present', 'late', 'present', 'present', 'present'],
    'sess-hist-5': ['present', 'present', 'absent', 'late', 'present', 'present', 'present', 'present', 'present', 'present', 'present', 'absent', 'leave', 'present'],
  };

  for (const sess of sessions.slice(1)) {
    const pattern = histPatterns[sess.id] ?? [];
    for (let i = 0; i < studentDefs.length; i++) {
      const st = pattern[i] ?? 'present';
      pushRecord(sess, i, st, st === 'leave' ? 'leave' : i % 3 === 0 ? 'qr' : 'manual', 120);
    }
  }

  const leaveRequests: LeaveRequest[] = [
    {
      id: 'lr-demo-1',
      studentUid: 'demo-student',
      studentEmail: 'student@demo.college.edu.kh',
      studentName: 'Sovann Pich',
      studentCode: 'CS-2026-014',
      classId: 'cls-cs304-b',
      className: 'CS304 Section B',
      departmentId: 'dept-cs',
      lecturerUid: 'demo-lecturer',
      type: 'leave',
      fromDate: today,
      toDate: today,
      reason: 'Medical appointment at Calmette Hospital',
      status: 'pending',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'lr-demo-2',
      studentUid: 'demo-student-9',
      studentEmail: 'rith.kim@demo.college.edu.kh',
      studentName: 'Rith Kim',
      studentCode: 'CS-2026-022',
      classId: 'cls-cs304-b',
      className: 'CS304 Section B',
      departmentId: 'dept-cs',
      lecturerUid: 'demo-lecturer',
      type: 'permission',
      fromDate: shiftDateString(today, -1),
      toDate: shiftDateString(today, -1),
      reason: 'Representing the CS department at the National Hackathon briefing.',
      status: 'approved',
      reviewerUid: 'demo-lecturer',
      reviewerName: 'Prof. Vanna Keo',
      reviewerRole: 'lecturer',
      reviewerComment: 'Approved — confirmed with HoD office.',
      reviewedAt: shiftDateString(today, -1) + 'T09:00:00+07:00',
      createdAt: shiftDateString(today, -2) + 'T16:20:00+07:00',
      updatedAt: shiftDateString(today, -1) + 'T09:00:00+07:00',
    },
    {
      id: 'lr-demo-3',
      studentUid: 'demo-student-11',
      studentEmail: 'vireak.meas@demo.college.edu.kh',
      studentName: 'Vireak Meas',
      studentCode: 'CS-2026-024',
      classId: 'cls-cs310-a',
      className: 'CS310 Section A',
      departmentId: 'dept-cs',
      lecturerUid: 'demo-lecturer',
      type: 'leave',
      fromDate: shiftDateString(today, -3),
      toDate: shiftDateString(today, -3),
      reason: 'Overslept after late shift',
      status: 'rejected',
      reviewerUid: 'demo-hod',
      reviewerName: 'Dr. Dara Meas',
      reviewerRole: 'hod',
      reviewerComment: 'Please submit documentation for excused absences.',
      reviewedAt: shiftDateString(today, -2) + 'T11:10:00+07:00',
      createdAt: shiftDateString(today, -3) + 'T10:15:00+07:00',
      updatedAt: shiftDateString(today, -2) + 'T11:10:00+07:00',
    },
  ];

  const notifications: AppNotification[] = [
    {
      id: 'notif-demo-1',
      recipientUid: 'demo-lecturer',
      title: 'Pending leave request',
      body: 'Sovann Pich requested Leave for CS304 Section B today.',
      kind: 'leave_status',
      read: false,
      linkTab: 'leave',
      createdAt: nowIso,
    },
    {
      id: 'notif-demo-2',
      recipientUid: 'demo-lecturer',
      title: 'Low attendance alert',
      body: '2 students (Maly Chhun, Vireak Meas) are below the 80% threshold.',
      kind: 'low_attendance',
      read: false,
      linkTab: 'students',
      createdAt: new Date(clock.epochMs - 3600_000).toISOString(),
    },
    {
      id: 'notif-demo-3',
      recipientUid: 'demo-student',
      title: 'Check-in confirmed',
      body: 'Your QR check-in for CS301 Section A was recorded as Present.',
      kind: 'system',
      read: false,
      linkTab: 'checkin',
      createdAt: nowIso,
    },
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      id: 'audit-demo-1',
      actorUid: 'demo-lecturer',
      actorEmail: 'lecturer@demo.college.edu.kh',
      actorRole: 'lecturer',
      action: 'SUBMIT_SESSION',
      targetCollection: 'sessions',
      targetId: 'sess-hist-1',
      oldValue: 'open',
      newValue: 'submitted',
      reason: 'Completed roll call for CS304 Section B',
      createdAt: shiftDateString(today, -1) + 'T15:35:00+07:00',
    },
    {
      id: 'audit-demo-2',
      actorUid: 'demo-lecturer',
      actorEmail: 'lecturer@demo.college.edu.kh',
      actorRole: 'lecturer',
      action: 'APPROVE_LEAVE',
      targetCollection: 'leaveRequests',
      targetId: 'lr-demo-2',
      oldValue: 'pending',
      newValue: 'approved',
      reason: 'Confirmed hackathon representation with HoD office',
      createdAt: shiftDateString(today, -1) + 'T09:00:00+07:00',
    },
    {
      id: 'audit-demo-3',
      actorUid: 'demo-hod',
      actorEmail: 'hod.cs@demo.college.edu.kh',
      actorRole: 'hod',
      action: 'REJECT_LEAVE',
      targetCollection: 'leaveRequests',
      targetId: 'lr-demo-3',
      oldValue: 'pending',
      newValue: 'rejected',
      reason: 'Missing supporting documentation',
      createdAt: shiftDateString(today, -2) + 'T11:10:00+07:00',
    },
    {
      id: 'audit-demo-4',
      actorUid: 'demo-admin',
      actorEmail: 'admin@demo.college.edu.kh',
      actorRole: 'admin',
      action: 'UPSERT_USER_INVITE',
      targetCollection: 'invites',
      targetId: 'new.student@demo.college.edu.kh',
      oldValue: '',
      newValue: '{"role":"student","departmentId":"dept-cs"}',
      reason: 'New transfer student onboarding',
      createdAt: shiftDateString(today, -4) + 'T14:00:00+07:00',
    },
  ];

  const settings: SystemSettings = {
    lowAttendanceThreshold: 80,
    retentionDays: 1095,
    privacyNoticeEn:
      'Rollcall stores only academic attendance, timetable, and leave records needed to administer college courses. Access is strictly role-scoped, every modification is audited, and data is retained according to institutional policy.',
    privacyNoticeKm:
      'Rollcall រក្សាទុកតែទិន្នន័យវត្តមាន កាលវិភាគ និងសំណើសុំច្បាប់ដែលចាំបាច់សម្រាប់ការគ្រប់គ្រងការសិក្សាតែប៉ុណ្ណោះ។ សិទ្ធិចូលប្រើត្រូវបានកំណត់តាមតួនាទីយ៉ាងតឹងរ៉ឹង ហើយរាល់ការកែប្រែត្រូវបានកត់ត្រាទុក។',
    updatedAt: nowIso,
  };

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
  };
}

export function getDemoUserForRole(store: IsolatedDemoStore, role: UserRole): UserProfile {
  return store.users.find((u) => u.role === role) ?? store.users[0];
}

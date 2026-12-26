import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import {
  formatLocalPhnomPenhNow,
  getAuthoritativeNow,
  syncServerTime,
  type ServerTimeInfo,
} from '../lib/api';
import {
  DEFAULT_SETTINGS,
  loadNextCollectionPage,
  loadRoleScopedData,
  loadScopedCollections,
  type CursorMap,
  type PaginatedKey,
  type PartialDataFlags,
} from '../lib/firestoreService';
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

export interface AppDataState {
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

export type DataScopeKey = keyof AppDataState;

const EMPTY_DATA: AppDataState = {
  users: [],
  invites: [],
  departments: [],
  subjects: [],
  academicYears: [],
  semesters: [],
  rooms: [],
  holidays: [],
  classes: [],
  enrolments: [],
  timetableEntries: [],
  sessions: [],
  records: [],
  leaveRequests: [],
  notifications: [],
  auditLogs: [],
  settings: DEFAULT_SETTINGS,
};

const EMPTY_PARTIAL: PartialDataFlags = {
  sessions: false,
  records: false,
  leaveRequests: false,
  notifications: false,
  auditLogs: false,
};

interface DataContextValue {
  data: AppDataState;
  loading: boolean;
  error: string | null;
  serverTime: ServerTimeInfo;
  partialFlags: PartialDataFlags;
  loadingMore: Partial<Record<PaginatedKey, boolean>>;
  selectedSemesterId: string;
  setSelectedSemesterId: (semesterId: string) => void;
  refresh: () => Promise<void>;
  refreshScope: (keys: DataScopeKey[]) => Promise<void>;
  loadMore: (key: PaginatedKey) => Promise<void>;
  patchLiveData: (updater: (prev: AppDataState) => AppDataState) => void;
  mutateDemo: (updater: (prev: AppDataState) => AppDataState) => void;
}

const DataContext = createContext<DataContextValue | undefined>(undefined);

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { profile, accessState, isDemoMode, demoStore, setDemoStore } = useAuth();
  const [liveData, setLiveData] = useState<AppDataState>(EMPTY_DATA);
  const [partialFlags, setPartialFlags] = useState<PartialDataFlags>(EMPTY_PARTIAL);
  const [cursors, setCursors] = useState<CursorMap>({});
  const [loadingMore, setLoadingMore] = useState<Partial<Record<PaginatedKey, boolean>>>({});
  const [selectedSemesterId, setSelectedSemesterId] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverTime, setServerTime] = useState<ServerTimeInfo>(() => formatLocalPhnomPenhNow());

  // Sync server-clock offset once on boot and every 5 minutes; tick UI clock synchronously every 30s
  useEffect(() => {
    let active = true;
    const syncClock = async () => {
      const t = await syncServerTime(true);
      if (active) setServerTime(t);
    };
    void syncClock();
    const syncTimer = window.setInterval(() => void syncClock(), 5 * 60_000);
    const uiTickTimer = window.setInterval(() => {
      if (active) setServerTime(getAuthoritativeNow());
    }, 30_000);
    return () => {
      active = false;
      window.clearInterval(syncTimer);
      window.clearInterval(uiTickTimer);
    };
  }, []);

  const refresh = useCallback(async () => {
    if (isDemoMode || !profile || accessState !== 'authorized') return;
    setLoading(true);
    setError(null);
    try {
      const loaded = await loadRoleScopedData(profile, { semesterId: selectedSemesterId });
      const { partialFlags: nextFlags, cursors: nextCursors, ...collections } = loaded;
      setLiveData(collections);
      setPartialFlags(nextFlags);
      setCursors(nextCursors);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load attendance data.');
    } finally {
      setLoading(false);
    }
  }, [accessState, isDemoMode, profile, selectedSemesterId]);

  const refreshScope = useCallback(
    async (keys: DataScopeKey[]) => {
      if (isDemoMode || !profile || accessState !== 'authorized' || keys.length === 0) return;
      try {
        const res = await loadScopedCollections(profile, keys, { semesterId: selectedSemesterId });
        setLiveData((prev) => ({ ...prev, ...res.data }));
        setPartialFlags((prev) => ({ ...prev, ...res.partialFlags }));
        setCursors((prev) => ({ ...prev, ...res.cursors }));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to refresh updated records.');
      }
    },
    [accessState, isDemoMode, profile, selectedSemesterId]
  );

  const loadMore = useCallback(
    async (key: PaginatedKey) => {
      if (isDemoMode || !profile || accessState !== 'authorized') return;
      const cursor = cursors[key];
      if (!cursor || loadingMore[key]) return;
      setLoadingMore((prev) => ({ ...prev, [key]: true }));
      try {
        if (key === 'sessions') {
          const page = await loadNextCollectionPage<AttendanceSession>(profile, key, cursor, {
            semesterId: selectedSemesterId,
          });
          setLiveData((prev) => {
            const map = new Map<string, AttendanceSession>();
            for (const s of [...prev.sessions, ...page.items]) map.set(s.id, s);
            const merged = Array.from(map.values()).sort((a, b) =>
              `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`)
            );
            return { ...prev, sessions: merged };
          });
          setPartialFlags((prev) => ({ ...prev, sessions: page.hasMore }));
          setCursors((prev) => ({ ...prev, sessions: page.lastCursor }));
        } else if (key === 'records') {
          const page = await loadNextCollectionPage<AttendanceRecord>(profile, key, cursor);
          setLiveData((prev) => {
            const map = new Map<string, AttendanceRecord>();
            for (const r of [...prev.records, ...page.items]) map.set(r.id, r);
            const merged = Array.from(map.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
            return { ...prev, records: merged };
          });
          setPartialFlags((prev) => ({ ...prev, records: page.hasMore }));
          setCursors((prev) => ({ ...prev, records: page.lastCursor }));
        } else if (key === 'leaveRequests') {
          const page = await loadNextCollectionPage<LeaveRequest>(profile, key, cursor);
          setLiveData((prev) => {
            const map = new Map<string, LeaveRequest>();
            for (const l of [...prev.leaveRequests, ...page.items]) map.set(l.id, l);
            const merged = Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
            return { ...prev, leaveRequests: merged };
          });
          setPartialFlags((prev) => ({ ...prev, leaveRequests: page.hasMore }));
          setCursors((prev) => ({ ...prev, leaveRequests: page.lastCursor }));
        } else if (key === 'notifications') {
          const page = await loadNextCollectionPage<AppNotification>(profile, key, cursor);
          setLiveData((prev) => {
            const map = new Map<string, AppNotification>();
            for (const n of [...prev.notifications, ...page.items]) map.set(n.id, n);
            const merged = Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
            return { ...prev, notifications: merged };
          });
          setPartialFlags((prev) => ({ ...prev, notifications: page.hasMore }));
          setCursors((prev) => ({ ...prev, notifications: page.lastCursor }));
        } else if (key === 'auditLogs') {
          const page = await loadNextCollectionPage<AuditLogEntry>(profile, key, cursor);
          setLiveData((prev) => {
            const map = new Map<string, AuditLogEntry>();
            for (const a of [...prev.auditLogs, ...page.items]) map.set(a.id, a);
            const merged = Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
            return { ...prev, auditLogs: merged };
          });
          setPartialFlags((prev) => ({ ...prev, auditLogs: page.hasMore }));
          setCursors((prev) => ({ ...prev, auditLogs: page.lastCursor }));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load older records.');
      } finally {
        setLoadingMore((prev) => ({ ...prev, [key]: false }));
      }
    },
    [accessState, cursors, isDemoMode, loadingMore, profile, selectedSemesterId]
  );

  const patchLiveData = useCallback(
    (updater: (prev: AppDataState) => AppDataState) => {
      if (isDemoMode) {
        setDemoStore((prev) => (prev ? updater(prev) : prev));
        return;
      }
      setLiveData((prev) => updater(prev));
    },
    [isDemoMode, setDemoStore]
  );

  useEffect(() => {
    if (accessState === 'authorized' && profile && !isDemoMode) {
      void refresh();
    } else if (!isDemoMode) {
      setLiveData(EMPTY_DATA);
      setPartialFlags(EMPTY_PARTIAL);
      setCursors({});
    }
  }, [accessState, isDemoMode, profile, refresh]);

  const mutateDemo = useCallback(
    (updater: (prev: AppDataState) => AppDataState) => {
      if (!isDemoMode) return;
      setDemoStore((prev) => (prev ? updater(prev) : prev));
    },
    [isDemoMode, setDemoStore]
  );

  // When in demo mode, filter the isolated demo store by the active demo role to mirror production scoping
  const scopedDemoData: AppDataState = React.useMemo(() => {
    if (!isDemoMode || !demoStore || !profile) return EMPTY_DATA;
    const role = profile.role;
    const uid = profile.uid;
    const email = profile.email.toLowerCase();
    const dept = profile.departmentId;

    if (role === 'admin') return demoStore;
    if (role === 'hod') {
      return {
        ...demoStore,
        invites: [],
        auditLogs: [],
        users: demoStore.users.filter((u) => u.departmentId === dept),
        classes: demoStore.classes.filter((c) => c.departmentId === dept),
        enrolments: demoStore.enrolments.filter((e) => e.departmentId === dept),
        timetableEntries: demoStore.timetableEntries.filter((tt) => tt.departmentId === dept),
        sessions: demoStore.sessions.filter((s) => s.departmentId === dept),
        records: demoStore.records.filter((r) => r.departmentId === dept),
        leaveRequests: demoStore.leaveRequests.filter((l) => l.departmentId === dept),
        notifications: demoStore.notifications.filter((n) => n.recipientUid === uid),
      };
    }
    if (role === 'lecturer') {
      return {
        ...demoStore,
        invites: [],
        auditLogs: [],
        classes: demoStore.classes.filter((c) => c.lecturerUid === uid),
        enrolments: demoStore.enrolments.filter((e) => e.lecturerUid === uid),
        timetableEntries: demoStore.timetableEntries.filter((tt) => tt.lecturerUid === uid),
        sessions: demoStore.sessions.filter((s) => s.lecturerUid === uid || s.substituteUid === uid),
        records: demoStore.records.filter((r) => r.lecturerUid === uid || r.substituteUid === uid),
        leaveRequests: demoStore.leaveRequests.filter((l) => l.lecturerUid === uid),
        notifications: demoStore.notifications.filter((n) => n.recipientUid === uid),
      };
    }
    if (role === 'class_monitor') {
      return {
        ...demoStore,
        invites: [],
        auditLogs: [],
        users: [],
        classes: demoStore.classes.filter((c) => c.monitorUid === uid),
        enrolments: demoStore.enrolments.filter((e) => e.monitorUid === uid),
        timetableEntries: demoStore.timetableEntries.filter((tt) =>
          demoStore.classes.some((c) => c.id === tt.classId && c.monitorUid === uid)
        ),
        sessions: demoStore.sessions.filter((s) => s.monitorUid === uid),
        records: demoStore.records.filter((r) => r.monitorUid === uid),
        leaveRequests: [],
        notifications: demoStore.notifications.filter((n) => n.recipientUid === uid),
      };
    }
    // Student
    const ownEnrolments = demoStore.enrolments.filter((e) => e.studentUid === uid || e.studentEmail === email);
    const enrolledClassIds = new Set(ownEnrolments.map((e) => e.classId));
    return {
      ...demoStore,
      invites: [],
      auditLogs: [],
      users: [],
      classes: demoStore.classes.filter((c) => enrolledClassIds.has(c.id)),
      enrolments: ownEnrolments,
      timetableEntries: demoStore.timetableEntries.filter((tt) => enrolledClassIds.has(tt.classId)),
      sessions: demoStore.sessions.filter((s) => enrolledClassIds.has(s.classId)),
      records: demoStore.records.filter((r) => r.studentUid === uid || r.studentEmail === email),
      leaveRequests: demoStore.leaveRequests.filter((l) => l.studentUid === uid),
      notifications: demoStore.notifications.filter((n) => n.recipientUid === uid),
    };
  }, [demoStore, isDemoMode, profile]);

  return (
    <DataContext.Provider
      value={{
        data: isDemoMode ? scopedDemoData : liveData,
        loading: isDemoMode ? false : loading,
        error: isDemoMode ? null : error,
        serverTime,
        partialFlags: isDemoMode ? EMPTY_PARTIAL : partialFlags,
        loadingMore,
        selectedSemesterId,
        setSelectedSemesterId,
        refresh,
        refreshScope,
        loadMore,
        patchLiveData,
        mutateDemo,
      }}
    >
      {children}
    </DataContext.Provider>
  );
};

export function useData() {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used within DataProvider');
  return ctx;
}

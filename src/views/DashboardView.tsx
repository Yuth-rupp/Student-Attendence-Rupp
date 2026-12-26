import React, { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { serverTimestamp } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useLanguage } from '../contexts/LanguageContext';
import { createSimpleDoc } from '../lib/firestoreService';
import type { AttendanceSession, NavTab, TimetableEntry } from '../types/models';
import {
  Button,
  ErrorBanner,
  LoadingSkeleton,
  Modal,
  PartialDataBanner,
  type RollStripEntry,
  Textarea,
} from '../components/ui/DesignSystem';
import { StudentDashboard, type SubjectRateRow } from '../components/dashboard/StudentDashboard';
import {
  LecturerDashboard,
  type ClassTrendRow,
  type FocusClassState,
} from '../components/dashboard/LecturerDashboard';

export const DashboardView: React.FC<{
  onNavigate: (tab: NavTab, sessionId?: string) => void;
}> = ({ onNavigate }) => {
  const { profile, isDemoMode } = useAuth();
  const { data, loading, error, partialFlags, loadingMore, loadMore, refresh, refreshScope, mutateDemo, serverTime } = useData();
  const { t } = useLanguage();

  const [busyId, setBusyId] = useState<string | null>(null);
  const [holidaySlot, setHolidaySlot] = useState<TimetableEntry | null>(null);
  const [holidayReason, setHolidayReason] = useState('');
  const [dashError, setDashError] = useState<string | null>(null);

  const today = serverTime.date;
  const threshold = data.settings.lowAttendanceThreshold;
  const todayHoliday = useMemo(() => data.holidays.find((h) => h.date === today), [data.holidays, today]);

  const todayRecords = useMemo(() => data.records.filter((r) => r.date === today), [data.records, today]);
  const todaySummary = useMemo(() => {
    const present = todayRecords.filter((r) => r.status === 'present').length;
    const late = todayRecords.filter((r) => r.status === 'late').length;
    const absent = todayRecords.filter((r) => r.status === 'absent').length;
    const leave = todayRecords.filter((r) => r.status === 'leave').length;
    const countable = present + late + absent;
    const total = todayRecords.length;
    const rate = countable === 0 ? null : Math.round(((present + late) / countable) * 100);
    return { present, late, absent, leave, countable, total, rate };
  }, [todayRecords]);

  const studentOverall = useMemo(() => {
    const present = data.records.filter((r) => r.status === 'present').length;
    const late = data.records.filter((r) => r.status === 'late').length;
    const absent = data.records.filter((r) => r.status === 'absent').length;
    const leave = data.records.filter((r) => r.status === 'leave').length;
    const countable = present + late + absent;
    const rate = countable === 0 ? null : Math.round(((present + late) / countable) * 100);
    return { present, late, absent, leave, countable, rate };
  }, [data.records]);

  const todaySchedule = useMemo(
    () =>
      data.timetableEntries
        .filter((e) => !e.archived && e.dayOfWeek === serverTime.dayOfWeek)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [data.timetableEntries, serverTime.dayOfWeek]
  );

  const studentNextClass = useMemo(() => {
    const current = todaySchedule.find((s) => s.startTime <= serverTime.hm && serverTime.hm <= s.endTime);
    if (current) return current;
    return todaySchedule.find((s) => s.startTime > serverTime.hm) ?? todaySchedule[0] ?? null;
  }, [serverTime.hm, todaySchedule]);

  const focusClass = useMemo<FocusClassState | null>(() => {
    for (const slot of todaySchedule) {
      const sess = data.sessions.find(
        (s) => s.classId === slot.classId && s.date === today && s.startTime === slot.startTime
      );
      if (sess?.status === 'open') {
        return { slot, session: sess, timingLabel: t.dashboard.currentClass, isLive: true };
      }
    }

    const adHocLive = data.sessions.find((s) => s.date === today && s.status === 'open');
    if (adHocLive) {
      return { slot: null, session: adHocLive, timingLabel: t.dashboard.currentClass, isLive: true };
    }

    const currentSlot = todaySchedule.find(
      (slot) => slot.startTime <= serverTime.hm && serverTime.hm <= slot.endTime
    );
    if (currentSlot) {
      const sess =
        data.sessions.find(
          (s) => s.classId === currentSlot.classId && s.date === today && s.startTime === currentSlot.startTime
        ) ?? null;
      return {
        slot: currentSlot,
        session: sess,
        timingLabel: t.dashboard.currentClass,
        isLive: sess?.status === 'open',
      };
    }

    const nextSlot = todaySchedule.find((slot) => slot.startTime > serverTime.hm);
    if (nextSlot) {
      const sess =
        data.sessions.find(
          (s) => s.classId === nextSlot.classId && s.date === today && s.startTime === nextSlot.startTime
        ) ?? null;
      return {
        slot: nextSlot,
        session: sess,
        timingLabel: t.dashboard.nextClass,
        isLive: sess?.status === 'open',
      };
    }

    if (todaySchedule.length > 0) {
      const lastSlot = todaySchedule[todaySchedule.length - 1];
      const sess =
        data.sessions.find(
          (s) => s.classId === lastSlot.classId && s.date === today && s.startTime === lastSlot.startTime
        ) ?? null;
      return {
        slot: lastSlot,
        session: sess,
        timingLabel: t.dashboard.todayFocusClass,
        isLive: sess?.status === 'open',
      };
    }

    return null;
  }, [
    data.sessions,
    serverTime.hm,
    t.dashboard.currentClass,
    t.dashboard.nextClass,
    t.dashboard.todayFocusClass,
    today,
    todaySchedule,
  ]);

  const otherTodaySlots = useMemo(
    () => todaySchedule.filter((slot) => slot.id !== focusClass?.slot?.id),
    [focusClass?.slot?.id, todaySchedule]
  );

  const unsubmittedSessions = useMemo(
    () => data.sessions.filter((s) => s.status === 'draft' || s.status === 'open'),
    [data.sessions]
  );

  const classTrends = useMemo<ClassTrendRow[]>(() => {
    const map = new Map<
      string,
      { classId: string; className: string; present: number; late: number; absent: number; leave: number; attended: number; countable: number }
    >();
    for (const r of data.records) {
      const cur = map.get(r.classId) ?? {
        classId: r.classId,
        className: r.className,
        present: 0,
        late: 0,
        absent: 0,
        leave: 0,
        attended: 0,
        countable: 0,
      };
      if (r.status === 'present') {
        cur.present++;
        cur.attended++;
        cur.countable++;
      } else if (r.status === 'late') {
        cur.late++;
        cur.attended++;
        cur.countable++;
      } else if (r.status === 'absent') {
        cur.absent++;
        cur.countable++;
      } else if (r.status === 'leave') {
        cur.leave++;
      }
      map.set(r.classId, cur);
    }
    return Array.from(map.values())
      .filter((item) => item.countable > 0)
      .map((item) => ({
        ...item,
        rate: Math.round((item.attended / item.countable) * 100),
      }))
      .sort((a, b) => a.rate - b.rate);
  }, [data.records]);

  const belowThresholdStudents = useMemo(() => {
    const map = new Map<
      string,
      { email: string; name: string; code: string; attended: number; countable: number }
    >();
    for (const r of data.records) {
      const key = r.studentEmail.toLowerCase();
      const cur = map.get(key) ?? {
        email: key,
        name: r.studentName,
        code: r.studentCode,
        attended: 0,
        countable: 0,
      };
      if (r.status !== 'leave') cur.countable++;
      if (r.status === 'present' || r.status === 'late') cur.attended++;
      map.set(key, cur);
    }
    return Array.from(map.values())
      .filter((s) => s.countable > 0)
      .map((s) => ({ ...s, rate: Math.round((s.attended / s.countable) * 100) }))
      .filter((s) => s.rate < threshold)
      .sort((a, b) => a.rate - b.rate);
  }, [data.records, threshold]);

  const studentSubjectRates = useMemo<SubjectRateRow[]>(() => {
    if (profile?.role !== 'student') return [];
    const map = new Map<
      string,
      { classId: string; subjectName: string; className: string; attended: number; countable: number; leave: number }
    >();
    for (const r of data.records) {
      const key = r.classId;
      const cur = map.get(key) ?? {
        classId: r.classId,
        subjectName: r.subjectName || r.className,
        className: r.className,
        attended: 0,
        countable: 0,
        leave: 0,
      };
      if (r.status === 'leave') {
        cur.leave++;
      } else {
        cur.countable++;
        if (r.status === 'present' || r.status === 'late') cur.attended++;
      }
      map.set(key, cur);
    }
    return Array.from(map.values())
      .map((s) => ({
        ...s,
        rate: s.countable === 0 ? null : Math.round((s.attended / s.countable) * 100),
      }))
      .sort((a, b) => (a.rate ?? 101) - (b.rate ?? 101));
  }, [data.records, profile?.role]);

  if (!profile) return null;

  const buildRollStrip = (classId: string, existing: AttendanceSession | null): RollStripEntry[] => {
    const enrolledRoster =
      existing?.roster && existing.roster.length > 0
        ? existing.roster
        : data.enrolments
            .filter((e) => e.classId === classId && e.active)
            .map((e) => ({
              studentEmail: e.studentEmail,
              studentName: e.studentName,
            }));
    const existingRecs = existing ? data.records.filter((r) => r.sessionId === existing.id) : [];
    return enrolledRoster.map((st) => {
      const rec = existingRecs.find((r) => r.studentEmail.toLowerCase() === st.studentEmail.toLowerCase());
      return {
        id: st.studentEmail.toLowerCase(),
        label: st.studentName,
        status: rec?.status ?? 'unmarked',
      };
    });
  };

  const startFromTimetable = async (slot: TimetableEntry, reasonOverride?: string) => {
    setDashError(null);
    const existing = data.sessions.find(
      (s) => s.classId === slot.classId && s.date === today && s.startTime === slot.startTime
    );
    if (existing) {
      onNavigate('attendance', existing.id);
      return;
    }

    if (todayHoliday && !reasonOverride) {
      setHolidaySlot(slot);
      setHolidayReason('');
      return;
    }

    const cls = data.classes.find((c) => c.id === slot.classId);
    if (!cls) {
      setDashError(t.attendance.selectClassError);
      return;
    }

    const roster = data.enrolments
      .filter((e) => e.classId === cls.id && e.active)
      .map((e) => ({
        studentUid: e.studentUid,
        studentEmail: e.studentEmail.toLowerCase(),
        studentName: e.studentName,
        studentCode: e.studentCode,
      }));

    setBusyId(slot.id);
    try {
      const status = profile.role === 'class_monitor' ? 'draft' : 'open';
      const payload = {
        classId: cls.id,
        className: cls.name,
        subjectId: cls.subjectId,
        subjectName: cls.subjectName,
        departmentId: cls.departmentId,
        semesterId: cls.semesterId,
        date: today,
        startTime: slot.startTime,
        endTime: slot.endTime,
        roomId: slot.roomId,
        roomCode: slot.roomCode,
        lecturerUid: cls.lecturerUid,
        lecturerName: cls.lecturerName,
        substituteUid: '',
        substituteName: '',
        monitorUid: cls.monitorUid,
        status: status as 'draft' | 'open',
        isMakeup: false,
        holidayReason: reasonOverride ?? '',
        lateThresholdMinutes: Math.round(cls.lateThresholdMinutes),
        roster,
        openedAt: serverTime.iso,
        openedAtMs: serverTime.epochMs,
        ...(status === 'open' && !isDemoMode ? { openedAtTs: serverTimestamp() } : {}),
        version: 1,
      };
      let newId = '';
      if (isDemoMode) {
        newId = `sess-${Date.now()}`;
        mutateDemo((prev) => ({
          ...prev,
          sessions: [{ id: newId, ...payload, createdAt: serverTime.iso, updatedAt: serverTime.iso }, ...prev.sessions],
        }));
      } else {
        newId = await createSimpleDoc(profile, 'sessions', payload, 'ONE_TAP_START_SESSION');
        await refreshScope(['sessions', 'records']);
      }
      setHolidaySlot(null);
      onNavigate('attendance', newId);
    } catch (err) {
      setDashError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <LoadingSkeleton rows={5} />;

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onRetry={() => void refresh()} />}
      {dashError && <ErrorBanner message={dashError} />}
      <PartialDataBanner
        count={data.records.length}
        label={t.extras.recordsLabel}
        hasMore={partialFlags.records}
        loading={Boolean(loadingMore.records)}
        onLoadMore={() => void loadMore('records')}
      />

      {todayHoliday && (
        <div className="p-4 rounded-[16px] bg-late-soft border border-late/35 flex items-center gap-3 text-late-ink">
          <AlertTriangle className="w-5 h-5 shrink-0 text-late" />
          <p className="text-[15px] font-semibold">
            {todayHoliday.name} ({todayHoliday.date}) — {t.attendance.holidayWarning}
          </p>
        </div>
      )}

      {profile.role === 'student' ? (
        <StudentDashboard
          threshold={threshold}
          studentOverall={studentOverall}
          studentNextClass={studentNextClass}
          studentSubjectRates={studentSubjectRates}
          onNavigate={onNavigate}
        />
      ) : (
        <LecturerDashboard
          role={profile.role}
          today={today}
          threshold={threshold}
          busyId={busyId}
          focusClass={focusClass}
          todaySummary={todaySummary}
          unsubmittedSessions={unsubmittedSessions}
          otherTodaySlots={otherTodaySlots}
          sessions={data.sessions}
          records={data.records}
          classTrends={classTrends}
          belowThresholdStudents={belowThresholdStudents}
          buildRollStrip={buildRollStrip}
          onStartFromTimetable={(slot) => void startFromTimetable(slot)}
          onNavigate={onNavigate}
        />
      )}

      <Modal
        open={Boolean(holidaySlot)}
        onClose={() => setHolidaySlot(null)}
        title={t.dashboard.holidayConfirmTitle}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!holidaySlot || holidayReason.trim().length < 5) return;
            void startFromTimetable(holidaySlot, holidayReason.trim());
          }}
          className="space-y-4"
        >
          <p className="text-[15px] text-ink-muted">
            {t.dashboard.holidayConfirmBody
              .replace('{holiday}', todayHoliday?.name ?? '')
              .replace('{className}', holidaySlot?.className ?? '')}
          </p>
          <Textarea
            label={t.dashboard.statedReasonLabel}
            required
            value={holidayReason}
            onChange={(e) => setHolidayReason(e.target.value)}
            placeholder={t.dashboard.statedReasonPlaceholder}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setHolidaySlot(null)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={holidayReason.trim().length < 5}>
              {t.attendance.startSession}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

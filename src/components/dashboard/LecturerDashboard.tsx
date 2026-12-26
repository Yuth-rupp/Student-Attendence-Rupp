import React from 'react';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  DoorOpen,
  Play,
  TrendingDown,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type {
  AttendanceRecord,
  AttendanceSession,
  NavTab,
  TimetableEntry,
  UserRole,
} from '../../types/models';
import {
  AvatarChip,
  BentoCard,
  Button,
  EmptyState,
  RingGauge,
  RollStrip,
  type RollStripEntry,
  SparklineBar,
  StatusBadge,
} from '../ui/DesignSystem';
import { AttendanceTrendChart } from './AttendanceTrendChart';

export interface FocusClassState {
  slot: TimetableEntry | null;
  session: AttendanceSession | null;
  timingLabel: string;
  isLive: boolean;
}

export interface TodaySummaryState {
  present: number;
  late: number;
  absent: number;
  leave: number;
  countable: number;
  total: number;
  rate: number | null;
}

export interface ClassTrendRow {
  classId: string;
  className: string;
  present: number;
  late: number;
  absent: number;
  leave: number;
  attended: number;
  countable: number;
  rate: number;
}

export interface BelowThresholdRow {
  email: string;
  name: string;
  code: string;
  attended: number;
  countable: number;
  rate: number;
}

export const LecturerDashboard: React.FC<{
  role: UserRole;
  today: string;
  threshold: number;
  busyId: string | null;
  focusClass: FocusClassState | null;
  todaySummary: TodaySummaryState;
  unsubmittedSessions: AttendanceSession[];
  otherTodaySlots: TimetableEntry[];
  sessions: AttendanceSession[];
  records: AttendanceRecord[];
  classTrends: ClassTrendRow[];
  belowThresholdStudents: BelowThresholdRow[];
  buildRollStrip: (classId: string, existing: AttendanceSession | null) => RollStripEntry[];
  onStartFromTimetable: (slot: TimetableEntry) => void;
  onNavigate: (tab: NavTab, sessionId?: string) => void;
}> = ({
  role,
  today,
  threshold,
  busyId,
  focusClass,
  todaySummary,
  unsubmittedSessions,
  otherTodaySlots,
  sessions,
  records,
  classTrends,
  belowThresholdStudents,
  buildRollStrip,
  onStartFromTimetable,
  onNavigate,
}) => {
  const { t } = useLanguage();

  const focusStripEntries = focusClass
    ? buildRollStrip(
        focusClass.slot ? focusClass.slot.classId : focusClass.session!.classId,
        focusClass.session
      )
    : [];
  const focusUnmarkedCount = focusStripEntries.filter((e) => e.status === 'unmarked').length;

  return (
    <div className="space-y-6">
      {/* One Solid Color-Block Hero + Quick Pulse */}
      <div className="grid lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8 flex flex-col">
          {focusClass ? (
            <div
              className={`p-6 rounded-[20px] flex-1 flex flex-col justify-between gap-5 rc-shadow-card ${
                focusClass.isLive
                  ? 'bg-lime text-lime-ink border border-lime-border'
                  : 'bg-violet text-white'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[13px] font-bold">
                    <span className={focusClass.isLive ? 'text-lime-ink/80' : 'text-white/80'}>
                      {focusClass.timingLabel}
                    </span>
                    {focusClass.session && (
                      <StatusBadge
                        status={focusClass.isLive ? 'live' : focusClass.session.status}
                      />
                    )}
                    {focusUnmarkedCount > 0 && (
                      <span
                        className={`tabular-nums ${
                          focusClass.isLive ? 'text-lime-ink' : 'text-lime'
                        }`}
                      >
                        · {t.dashboard.unmarkedCount.replace('{count}', String(focusUnmarkedCount))}
                      </span>
                    )}
                  </div>
                  <h2
                    className={`font-display text-[26px] sm:text-[32px] font-extrabold leading-tight ${
                      focusClass.isLive ? 'text-lime-ink' : 'text-white'
                    }`}
                  >
                    {focusClass.slot ? focusClass.slot.className : focusClass.session?.className}
                  </h2>
                  <p
                    className={`text-[15px] font-medium ${
                      focusClass.isLive ? 'text-lime-ink/85' : 'text-white/85'
                    }`}
                  >
                    {focusClass.slot ? focusClass.slot.subjectName : focusClass.session?.subjectName}
                  </p>
                  <div
                    className={`flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[14px] font-semibold tabular-nums ${
                      focusClass.isLive ? 'text-lime-ink' : 'text-white/95'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
                      {focusClass.slot
                        ? `${focusClass.slot.startTime}–${focusClass.slot.endTime}`
                        : `${focusClass.session?.startTime}–${focusClass.session?.endTime}`}
                    </span>
                    {(focusClass.slot?.roomCode || focusClass.session?.roomCode) && (
                      <span className="inline-flex items-center gap-1.5">
                        <DoorOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                        {t.common.room} {focusClass.slot?.roomCode || focusClass.session?.roomCode}
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={focusClass.slot ? busyId === focusClass.slot.id : false}
                  onClick={() => {
                    if (focusClass.session) {
                      onNavigate('attendance', focusClass.session.id);
                    } else if (focusClass.slot) {
                      onStartFromTimetable(focusClass.slot);
                    }
                  }}
                  className={`min-h-[52px] px-6 py-3 rounded-[12px] font-bold text-[16px] inline-flex items-center justify-center gap-2 shrink-0 w-full sm:w-auto cursor-pointer transition-colors active:scale-[0.98] disabled:opacity-50 whitespace-nowrap ${
                    focusClass.isLive
                      ? 'bg-ink text-white hover:opacity-90'
                      : 'bg-lime text-lime-ink hover:brightness-95'
                  }`}
                >
                  <Play className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span>
                    {focusClass.session
                      ? t.dashboard.resumeAttendance
                      : t.dashboard.takeAttendance}
                  </span>
                </button>
              </div>

              <div
                className={`pt-4 border-t ${
                  focusClass.isLive ? 'border-lime-ink/20' : 'border-white/20'
                }`}
              >
                <RollStrip
                  entries={focusStripEntries}
                  showLegend
                  inverted={!focusClass.isLive}
                />
              </div>
            </div>
          ) : (
            <div className="p-6 rounded-[20px] bg-violet text-white flex-1 flex flex-col items-start justify-center gap-4 rc-shadow-card">
              <div className="space-y-1.5">
                <h2 className="font-display text-[26px] font-extrabold leading-tight">
                  {t.dashboard.noClassesTodayTitle}
                </h2>
                <p className="text-[15px] text-white/85 max-w-md">
                  {t.dashboard.noClassesTodayDesc}
                </p>
              </div>
              <Button variant="lime" size="lg" onClick={() => onNavigate('attendance')}>
                <Play className="w-5 h-5" />
                <span>{t.dashboard.startAdHoc}</span>
              </Button>
            </div>
          )}
        </div>

        {/* Clean Today's Pulse (no nested card borders) */}
        <BentoCard className="lg:col-span-4 p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-[18px] font-bold text-ink">
                {t.dashboard.quickPulseTitle}
              </h2>
              <p className="text-[13px] text-ink-muted tabular-nums">
                {todaySummary.countable} {t.dashboard.recordsToday}
              </p>
            </div>
            {unsubmittedSessions.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('attendance', unsubmittedSessions[0].id)}
                className="min-h-[36px] px-2.5 py-1 rounded-[10px] bg-late-soft text-late-ink text-[12px] font-bold inline-flex items-center gap-1 cursor-pointer hover:brightness-95 whitespace-nowrap"
              >
                <Clock className="w-3.5 h-3.5 text-late shrink-0" aria-hidden="true" />
                <span className="tabular-nums">{unsubmittedSessions.length} {t.status.draft}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-5">
            <div className="shrink-0 flex flex-col items-center gap-1">
              <RingGauge
                value={todaySummary.rate}
                size={102}
                strokeWidth={10}
                tone={
                  todaySummary.rate === null
                    ? 'violet'
                    : todaySummary.rate < threshold
                      ? 'late'
                      : 'present'
                }
              />
              <span className="text-[12px] font-semibold text-ink-muted text-center">
                {t.dashboard.ofMarkedStudents}
              </span>
            </div>
            <dl className="flex-1 divide-y divide-line text-[14px]">
              <div className="py-1.5 flex items-center justify-between gap-2">
                <dt className="font-medium text-ink-muted">{t.status.present}</dt>
                <dd className="font-display text-[18px] font-extrabold text-present-ink tabular-nums">
                  {todaySummary.present}
                </dd>
              </div>
              <div className="py-1.5 flex items-center justify-between gap-2">
                <dt className="font-medium text-ink-muted">{t.status.late}</dt>
                <dd className="font-display text-[18px] font-extrabold text-late-ink tabular-nums">
                  {todaySummary.late}
                </dd>
              </div>
              <div className="py-1.5 flex items-center justify-between gap-2">
                <dt className="font-medium text-ink-muted">{t.status.absent}</dt>
                <dd className="font-display text-[18px] font-extrabold text-absent-ink tabular-nums">
                  {todaySummary.absent}
                </dd>
              </div>
              <div className="py-1.5 flex items-center justify-between gap-2">
                <dt className="font-medium text-ink-muted">{t.status.leave}</dt>
                <dd className="font-display text-[18px] font-extrabold text-leave-ink tabular-nums">
                  {todaySummary.leave}
                </dd>
              </div>
            </dl>
          </div>
        </BentoCard>
      </div>

      {/* Unsubmitted Sessions Reminder */}
      {unsubmittedSessions.length > 0 && (
        <section className="p-4 sm:p-5 rounded-[16px] bg-late-soft space-y-3">
          <div className="flex items-center gap-2 text-late-ink">
            <Clock className="w-5 h-5 shrink-0 text-late" aria-hidden="true" />
            <h2 className="font-display text-[17px] font-bold">
              {t.dashboard.unsubmittedReminders} ({unsubmittedSessions.length})
            </h2>
          </div>
          <div className="divide-y divide-late/20">
            {unsubmittedSessions.slice(0, 6).map((s) => (
              <div
                key={s.id}
                className="py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-bold text-[15px] text-ink truncate">{s.className}</p>
                  <p className="text-[13px] text-ink-muted tabular-nums">
                    {s.date} · {s.startTime}
                  </p>
                </div>
                <Button variant="secondary" size="sm" onClick={() => onNavigate('attendance', s.id)}>
                  {t.dashboard.openSession}
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Other Scheduled Classes Today */}
      {otherTodaySlots.length > 0 && (
        <BentoCard className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-5 h-5 text-violet" aria-hidden="true" />
              <h2 className="font-display text-[18px] font-bold text-ink">
                {t.dashboard.otherClassesToday}
              </h2>
            </div>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('timetable')}>
              {t.dashboard.viewTimetable}
            </Button>
          </div>

          <div className="divide-y divide-line">
            {otherTodaySlots.map((slot) => {
              const existing =
                sessions.find(
                  (s) => s.classId === slot.classId && s.date === today && s.startTime === slot.startTime
                ) ?? null;
              const isLive = existing?.status === 'open';
              const stripEntries = buildRollStrip(slot.classId, existing);
              const unmarked = stripEntries.filter((e) => e.status === 'unmarked').length;

              return (
                <div
                  key={slot.id}
                  className="py-4 first:pt-1 last:pb-1 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[14px]">
                      <span className="font-bold tabular-nums text-violet-ink">
                        {slot.startTime}–{slot.endTime}
                      </span>
                      <span aria-hidden="true" className="text-ink-muted">·</span>
                      <span className="font-medium text-ink-muted">
                        {t.common.room} {slot.roomCode}
                      </span>
                      {existing && <StatusBadge status={isLive ? 'live' : existing.status} />}
                      {unmarked > 0 && (
                        <span className="text-[13px] font-medium text-ink-muted tabular-nums">
                          · {t.dashboard.unmarkedCount.replace('{count}', String(unmarked))}
                        </span>
                      )}
                    </div>
                    <p className="font-display font-bold text-[17px] text-ink">{slot.className}</p>
                    <p className="text-[14px] text-ink-muted">{slot.subjectName}</p>
                    <div className="pt-1 max-w-md">
                      <RollStrip entries={stripEntries} compact />
                    </div>
                  </div>
                  <Button
                    variant={isLive ? 'lime' : 'secondary'}
                    size="sm"
                    disabled={busyId === slot.id}
                    onClick={() => onStartFromTimetable(slot)}
                    className="w-full md:w-auto shrink-0 whitespace-nowrap"
                  >
                    <Play className="w-4 h-4" />
                    <span>{existing ? t.dashboard.resumeAttendance : t.dashboard.takeAttendance}</span>
                  </Button>
                </div>
              );
            })}
          </div>
        </BentoCard>
      )}

      {/* 7-Session Stacked Attendance Trend Chart */}
      <AttendanceTrendChart sessions={sessions} records={records} maxBars={7} />

      {/* Lower Analytics Row */}
      <div className="grid lg:grid-cols-12 gap-5">
        <BentoCard className="lg:col-span-7 p-5 space-y-4">
          <h3 className="font-display text-[18px] font-bold text-ink">{t.dashboard.classTrends}</h3>
          {classTrends.length === 0 ? (
            <EmptyState
              title={t.dashboard.noClassHistoryTitle}
              description={t.dashboard.noClassHistoryDesc}
            />
          ) : (
            <div className="space-y-4">
              {classTrends.map((ct) => (
                <div key={ct.classId} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[15px]">
                    <span className="font-semibold text-ink truncate">{ct.className}</span>
                    <span
                      className={`font-bold tabular-nums shrink-0 ${
                        ct.rate < threshold ? 'text-absent-ink' : 'text-ink'
                      }`}
                    >
                      {ct.rate}% ({ct.attended}/{ct.countable})
                    </span>
                  </div>
                  <SparklineBar
                    present={ct.present}
                    late={ct.late}
                    absent={ct.absent}
                    leave={ct.leave}
                    height={10}
                  />
                </div>
              ))}
            </div>
          )}
        </BentoCard>

        <BentoCard className="lg:col-span-5 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <TrendingDown className="w-5 h-5 text-absent shrink-0" aria-hidden="true" />
              <h3 className="font-display text-[18px] font-bold text-ink truncate">
                {t.dashboard.belowThreshold} (&lt; {threshold}%)
              </h3>
            </div>
            {role !== 'class_monitor' && (
              <Button variant="ghost" size="sm" onClick={() => onNavigate('students')}>
                <span>{t.nav.students}</span>
                <ArrowRight className="w-4 h-4" />
              </Button>
            )}
          </div>
          {belowThresholdStudents.length === 0 ? (
            <div className="p-6 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 mx-auto text-present" aria-hidden="true" />
              <p className="text-[15px] font-semibold text-ink">
                {t.dashboard.allStudentsHealthy.replace('{threshold}', String(threshold))}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-line">
              {belowThresholdStudents.slice(0, 8).map((st) => (
                <div
                  key={st.email}
                  className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <AvatarChip name={st.name} seed={st.email} size="sm" />
                    <div className="min-w-0">
                      <p className="font-bold text-[15px] text-ink truncate">{st.name}</p>
                      <p className="text-[13px] text-ink-muted tabular-nums truncate">
                        {st.code || st.email} · {st.attended}/{st.countable}
                      </p>
                    </div>
                  </div>
                  <span className="font-display text-[19px] font-extrabold text-absent-ink tabular-nums shrink-0">
                    {st.rate}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </BentoCard>
      </div>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { BookOpen, CalendarClock, FileCheck2, Search, User } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useLanguage } from '../contexts/LanguageContext';
import {
  AvatarChip,
  BentoCard,
  Button,
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  PaginationBar,
  RingGauge,
  StatusBadge,
} from '../components/ui/DesignSystem';

const PAGE_SIZE = 10;

export const StudentProfileView: React.FC = () => {
  const { profile } = useAuth();
  const { data, loading, error, refresh } = useData();
  const { t } = useLanguage();

  const [search, setSearch] = useState('');
  const [selectedEmail, setSelectedEmail] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const allStudents = useMemo(() => {
    const map = new Map<string, { email: string; name: string; code: string; classes: Set<string> }>();
    for (const en of data.enrolments) {
      const em = en.studentEmail.toLowerCase();
      const cur = map.get(em) ?? {
        email: em,
        name: en.studentName,
        code: en.studentCode,
        classes: new Set<string>(),
      };
      cur.classes.add(en.className);
      map.set(em, cur);
    }
    for (const r of data.records) {
      const em = r.studentEmail.toLowerCase();
      const cur = map.get(em) ?? {
        email: em,
        name: r.studentName,
        code: r.studentCode,
        classes: new Set<string>(),
      };
      cur.classes.add(r.className);
      map.set(em, cur);
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [data.enrolments, data.records]);

  const students = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allStudents;
    return allStudents.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q)
    );
  }, [allStudents, search]);

  const activeStudent = students.find((s) => s.email === selectedEmail) ?? students[0] ?? null;

  const studentRecords = useMemo(
    () =>
      activeStudent
        ? data.records.filter((r) => r.studentEmail.toLowerCase() === activeStudent.email)
        : [],
    [activeStudent, data.records]
  );

  // Exclude approved leave from overall & per-subject attendance rate denominator
  const overallStats = useMemo(() => {
    let attended = 0;
    let countable = 0;
    let leave = 0;
    for (const r of studentRecords) {
      if (r.status === 'leave') {
        leave++;
      } else {
        countable++;
        if (r.status === 'present' || r.status === 'late') attended++;
      }
    }
    const rate = countable === 0 ? null : Math.round((attended / countable) * 100);
    return { attended, countable, leave, rate };
  }, [studentRecords]);

  const subjectRates = useMemo(() => {
    const map = new Map<
      string,
      { subjectName: string; attended: number; countable: number; leave: number }
    >();
    for (const r of studentRecords) {
      const key = r.subjectName || r.className;
      const cur = map.get(key) ?? { subjectName: key, attended: 0, countable: 0, leave: 0 };
      if (r.status === 'leave') {
        cur.leave++;
      } else {
        cur.countable++;
        if (r.status === 'present' || r.status === 'late') cur.attended++;
      }
      map.set(key, cur);
    }
    return Array.from(map.values()).map((s) => ({
      ...s,
      rate: s.countable === 0 ? null : Math.round((s.attended / s.countable) * 100),
    }));
  }, [studentRecords]);

  const studentLeaves = useMemo(
    () =>
      activeStudent
        ? data.leaveRequests.filter((l) => l.studentEmail.toLowerCase() === activeStudent.email)
        : [],
    [activeStudent, data.leaveRequests]
  );

  if (!profile || !['admin', 'hod', 'lecturer'].includes(profile.role)) {
    return <ErrorBanner message={t.students.restrictedError} />;
  }

  const totalPages = Math.max(1, Math.ceil(studentRecords.length / PAGE_SIZE));
  const pagedHistory = studentRecords.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const threshold = data.settings.lowAttendanceThreshold;
  const isBelowThreshold = overallStats.rate !== null && overallStats.rate < threshold;

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onRetry={() => void refresh()} />}
      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : allStudents.length === 0 ? (
        <EmptyState
          icon={<User className="w-6 h-6" />}
          title={t.students.noStudentsTitle}
          description={t.students.noStudentsDesc}
        />
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <BentoCard className="lg:col-span-4 p-4 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.attendance.searchStudentPlaceholder}
                className="w-full min-h-[44px] pl-10 pr-3 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] placeholder:text-ink-muted/70"
              />
            </div>
            {students.length === 0 ? (
              <EmptyState
                icon={<Search className="w-6 h-6" />}
                title={t.attendance.noMatchingStudents}
                description={t.attendance.noMatchingStudentsDesc}
                action={
                  <Button variant="secondary" size="sm" onClick={() => setSearch('')}>
                    {t.attendance.clearSearch}
                  </Button>
                }
              />
            ) : (
              <div className="space-y-1.5 max-h-[65vh] overflow-y-auto">
                {students.map((st) => {
                  const isSelected = activeStudent?.email === st.email;
                  return (
                    <button
                      key={st.email}
                      type="button"
                      onClick={() => {
                        setSelectedEmail(st.email);
                        setPage(1);
                      }}
                      className={`w-full min-h-[44px] text-left p-3 rounded-[12px] border transition-colors cursor-pointer flex items-center gap-3 ${
                        isSelected
                          ? 'border-violet bg-violet-soft'
                          : 'border-line bg-surface hover:bg-surface-subtle'
                      }`}
                    >
                      <AvatarChip name={st.name} seed={st.email} size="sm" />
                      <div className="min-w-0">
                        <p className="font-bold text-[15px] text-ink truncate">{st.name}</p>
                        <p className="text-[14px] text-ink-muted truncate tabular-nums">
                          {st.code || st.email}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </BentoCard>

          {activeStudent && (
            <div className="lg:col-span-8 space-y-5">
              {/* Executive Bento Header */}
              <BentoCard variant="hero" className="p-5 sm:p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                  <div className="flex items-start gap-4 min-w-0">
                    <AvatarChip name={activeStudent.name} seed={activeStudent.email} size="lg" />
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-[24px] font-extrabold text-ink">
                          {activeStudent.name}
                        </h2>
                        {overallStats.rate !== null && (
                          <StatusBadge
                            status={isBelowThreshold ? 'absent' : 'present'}
                            label={isBelowThreshold ? t.dashboard.belowThresholdBadge : t.dashboard.onTrackBadge}
                          />
                        )}
                      </div>
                      <p className="text-[14px] text-ink-muted tabular-nums">
                        {activeStudent.code ? `${activeStudent.code} · ` : ''}
                        {activeStudent.email}
                      </p>
                      <p className="text-[14px] text-ink-muted tabular-nums">
                        {overallStats.attended}/{overallStats.countable} {t.students.sessionsLabel}
                        {overallStats.leave > 0 ? ` · ${overallStats.leave} ${t.dashboard.approvedLeaveNote}` : ''}
                      </p>
                    </div>
                  </div>

                  <RingGauge
                    value={overallStats.rate}
                    size={104}
                    strokeWidth={9}
                    tone={overallStats.rate === null ? 'violet' : isBelowThreshold ? 'absent' : 'present'}
                    displayText={overallStats.rate !== null ? `${overallStats.rate}%` : '—'}
                    sublabel={t.students.overallAttendance}
                    ariaLabel={`${t.students.overallAttendance}: ${overallStats.rate !== null ? `${overallStats.rate}%` : '—'}`}
                  />
                </div>
              </BentoCard>

              <BentoCard className="p-5 space-y-4">
                <h3 className="font-display text-[17px] font-bold">{t.dashboard.attendanceBySubject}</h3>
                {subjectRates.length === 0 ? (
                  <EmptyState
                    icon={<BookOpen className="w-6 h-6" />}
                    title={t.students.noSubjectRecordsTitle}
                    description={t.students.noSubjectRecordsDesc}
                  />
                ) : (
                  <div className="space-y-3.5">
                    {subjectRates.map((sr) => (
                      <div key={sr.subjectName} className="space-y-1.5">
                        <div className="flex flex-wrap justify-between gap-2 text-[15px]">
                          <span className="font-semibold text-ink">{sr.subjectName}</span>
                          <span
                            className={`font-bold tabular-nums ${
                              sr.rate === null
                                ? 'text-ink-muted'
                                : sr.rate < threshold
                                  ? 'text-absent-ink'
                                  : 'text-present-ink'
                            }`}
                          >
                            {sr.rate !== null ? `${sr.rate}%` : '—'} ({sr.attended}/{sr.countable})
                            {sr.leave > 0 ? ` · ${sr.leave} ${t.dashboard.approvedLeaveNote}` : ''}
                          </span>
                        </div>
                        <div className="h-2.5 rounded-full bg-surface-subtle border border-line overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              sr.rate === null
                                ? 'bg-unmarked'
                                : sr.rate < threshold
                                  ? 'bg-absent'
                                  : 'bg-present'
                            }`}
                            style={{ width: `${sr.rate ?? 0}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </BentoCard>

              <BentoCard className="p-5 space-y-3">
                <h3 className="font-display text-[17px] font-bold tabular-nums">
                  {t.students.attendanceHistory} ({studentRecords.length})
                </h3>
                {pagedHistory.length === 0 ? (
                  <EmptyState
                    icon={<CalendarClock className="w-6 h-6" />}
                    title={t.students.noHistoryTitle}
                    description={t.students.noHistoryDesc}
                  />
                ) : (
                  <>
                    <div className="space-y-2">
                      {pagedHistory.map((r) => (
                        <div
                          key={r.id}
                          className="p-3 rounded-[14px] border border-line bg-surface-subtle flex items-center justify-between gap-2"
                        >
                          <div>
                            <p className="font-semibold text-[15px] text-ink">{r.className}</p>
                            <p className="text-[14px] text-ink-muted tabular-nums">
                              {r.date} · {r.method.toUpperCase()}
                              {r.correctionReason ? ` · ${t.students.notePrefix}: ${r.correctionReason}` : ''}
                            </p>
                          </div>
                          <StatusBadge status={r.status} />
                        </div>
                      ))}
                    </div>
                    <PaginationBar
                      page={page}
                      totalPages={totalPages}
                      totalItems={studentRecords.length}
                      onPageChange={setPage}
                    />
                  </>
                )}
              </BentoCard>

              <BentoCard className="p-5 space-y-3">
                <h3 className="font-display text-[17px] font-bold tabular-nums">
                  {t.students.leaveHistory} ({studentLeaves.length})
                </h3>
                {studentLeaves.length === 0 ? (
                  <EmptyState
                    icon={<FileCheck2 className="w-6 h-6" />}
                    title={t.students.noLeaveTitle}
                    description={t.students.noLeaveDesc}
                  />
                ) : (
                  <div className="space-y-2">
                    {studentLeaves.map((l) => (
                      <div
                        key={l.id}
                        className="p-3 rounded-[14px] border border-line bg-surface-subtle flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-semibold text-[15px] text-ink tabular-nums">
                            {l.className} ({l.fromDate} {t.common.to} {l.toDate})
                          </p>
                          <p className="text-[14px] text-ink-muted">{l.reason}</p>
                        </div>
                        <StatusBadge status={l.status} />
                      </div>
                    ))}
                  </div>
                )}
              </BentoCard>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

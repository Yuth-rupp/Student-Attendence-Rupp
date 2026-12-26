import React from 'react';
import { CloudOff } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type { AttendanceRecord, AttendanceSession, Enrolment } from '../../types/models';
import {
  BentoCard,
  EmptyState,
  RollStrip,
  type RollStripEntry,
  StatusBadge,
} from '../ui/DesignSystem';

export const SessionPicker: React.FC<{
  sessions: AttendanceSession[];
  activeSessionId: string | null;
  enrolments: Enrolment[];
  records: AttendanceRecord[];
  hasOfflineDraft: (sessionId: string) => boolean;
  onSelect: (sessionId: string) => void;
}> = ({ sessions, activeSessionId, enrolments, records, hasOfflineDraft, onSelect }) => {
  const { t } = useLanguage();

  return (
    <BentoCard className="no-print lg:col-span-4 p-4 space-y-3">
      <h3 className="font-display text-[17px] font-bold text-ink">
        {t.attendance.recentSessions} ({sessions.length})
      </h3>
      {sessions.length === 0 ? (
        <EmptyState
          title={t.attendance.noSessionsTitle}
          description={t.attendance.noSessionsDesc}
        />
      ) : (
        <div className="space-y-2 max-h-[68vh] overflow-y-auto pr-1">
          {sessions.map((s) => {
            const hasDraft = hasOfflineDraft(s.id);
            const isSelected = activeSessionId === s.id;
            const sRoster =
              s.roster && s.roster.length > 0
                ? s.roster
                : enrolments
                    .filter((e) => e.classId === s.classId && e.active)
                    .map((e) => ({ studentEmail: e.studentEmail, studentName: e.studentName }));
            const sRecs = records.filter((r) => r.sessionId === s.id);
            const historyStrip: RollStripEntry[] = sRoster.map((st) => {
              const rec = sRecs.find((r) => r.studentEmail.toLowerCase() === st.studentEmail.toLowerCase());
              return {
                id: st.studentEmail.toLowerCase(),
                label: st.studentName,
                status: rec?.status ?? 'unmarked',
              };
            });

            return (
              <button
                key={s.id}
                type="button"
                onClick={() => onSelect(s.id)}
                className={`w-full text-left p-3.5 rounded-[14px] border transition-all duration-150 cursor-pointer space-y-2 active:scale-[0.99] ${
                  isSelected
                    ? 'border-violet bg-violet-soft rc-shadow-card'
                    : s.status === 'open'
                      ? 'border-lime-border bg-lime/15 hover:bg-lime/25'
                      : 'border-line bg-surface hover:bg-surface-subtle'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-bold text-[15px] text-ink leading-snug">{s.className}</span>
                  <StatusBadge status={s.status === 'open' ? 'live' : s.status} />
                </div>
                <p className="text-[13px] text-ink-muted tabular-nums">
                  {s.date} · {s.startTime}–{s.endTime} {s.roomCode ? `· ${t.common.room} ${s.roomCode}` : ''}
                </p>
                <RollStrip entries={historyStrip} compact />
                {(s.isMakeup || s.substituteUid || hasDraft) && (
                  <div className="flex flex-wrap gap-2 text-[13px]">
                    {s.isMakeup && (
                      <span className="font-semibold text-violet-ink">{t.attendance.makeupBadge}</span>
                    )}
                    {s.substituteUid && (
                      <span className="font-semibold text-late-ink">
                        {t.attendance.subPrefix}: {s.substituteName}
                      </span>
                    )}
                    {hasDraft && (
                      <span className="inline-flex items-center gap-1 font-bold text-late-ink">
                        <CloudOff className="w-3.5 h-3.5 text-late" />
                        {t.common.notSubmitted}
                      </span>
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}
    </BentoCard>
  );
};

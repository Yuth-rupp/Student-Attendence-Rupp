import React from 'react';
import { Calendar, Clock } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type { TimetableEntry } from '../../types/models';
import { BentoCard, EmptyState, StatusBadge } from '../ui/DesignSystem';

export type DayNum = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export const DAY_NUMS: DayNum[] = [1, 2, 3, 4, 5, 6, 7];

export const WeeklyGrid: React.FC<{
  visibleEntries: TimetableEntry[];
  entriesByDay: Map<DayNum, TimetableEntry[]>;
  todayDayOfWeek: number;
  selectedMobileDay: DayNum;
  onSelectMobileDay: (day: DayNum) => void;
}> = ({ visibleEntries, entriesByDay, todayDayOfWeek, selectedMobileDay, onSelectMobileDay }) => {
  const { t } = useLanguage();

  if (visibleEntries.length === 0) {
    return (
      <EmptyState
        icon={<Calendar className="w-6 h-6" />}
        title={t.timetable.noEntriesTitle}
        description={t.timetable.noEntriesDesc}
      />
    );
  }

  const renderSlotCard = (slot: TimetableEntry, isToday: boolean) => (
    <div
      key={slot.id}
      className={`p-3.5 rounded-[14px] border space-y-1.5 transition-colors ${
        isToday ? 'bg-violet-soft/60 border-violet/25' : 'bg-surface-subtle border-line'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[14px] font-bold text-violet-ink tabular-nums">
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {slot.startTime} – {slot.endTime}
        </span>
        <span className="text-[13px] font-semibold px-2.5 py-0.5 rounded-full bg-surface border border-line text-ink">
          {t.common.room} {slot.roomCode}
        </span>
      </div>
      <p className="font-bold text-[15px] text-ink">{slot.className}</p>
      <p className="text-[14px] text-ink-muted">{slot.subjectName}</p>
      <div className="flex items-center justify-between pt-1">
        <span className="text-[14px] text-ink-muted">{slot.lecturerName}</span>
        {slot.archived && <StatusBadge status="archived" />}
      </div>
    </div>
  );

  const mobileDaySlots = entriesByDay.get(selectedMobileDay) ?? [];

  return (
    <>
      {/* Mobile Day-Pill Selector (<md) */}
      <div className="md:hidden space-y-4">
        <div
          role="tablist"
          aria-label={t.timetable.dayOfWeek}
          className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1"
        >
          {DAY_NUMS.map((dayNum) => {
            const active = selectedMobileDay === dayNum;
            const isToday = todayDayOfWeek === dayNum;
            const count = (entriesByDay.get(dayNum) ?? []).length;
            return (
              <button
                key={dayNum}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectMobileDay(dayNum)}
                className={`min-h-[44px] min-w-[54px] px-3 py-2 rounded-full text-[14px] font-bold border transition-all flex flex-col items-center justify-center gap-0.5 shrink-0 cursor-pointer active:scale-[0.97] ${
                  active
                    ? 'bg-violet text-white border-violet rc-shadow-card'
                    : isToday
                      ? 'bg-violet-soft text-violet-ink border-violet/40'
                      : 'bg-surface text-ink border-line hover:bg-surface-subtle'
                }`}
              >
                <span>{t.daysShort[dayNum]}</span>
                <span
                  aria-hidden="true"
                  className={`w-1.5 h-1.5 rounded-full ${
                    count > 0 ? (active ? 'bg-lime' : 'bg-violet') : 'bg-transparent'
                  }`}
                />
              </button>
            );
          })}
        </div>

        <BentoCard
          variant={todayDayOfWeek === selectedMobileDay ? 'hero' : 'default'}
          className="p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-[18px] font-bold">{t.days[selectedMobileDay]}</h2>
            {todayDayOfWeek === selectedMobileDay && (
              <span className="px-2.5 py-0.5 rounded-full bg-violet-soft text-violet-ink text-[13px] font-bold border border-violet/25">
                {t.common.today}
              </span>
            )}
          </div>
          {mobileDaySlots.length === 0 ? (
            <p className="text-[15px] text-ink-muted py-4 text-center">
              {t.timetable.noClassesOnDay.replace('{day}', t.days[selectedMobileDay])}
            </p>
          ) : (
            <div className="space-y-2.5">
              {mobileDaySlots.map((slot) =>
                renderSlotCard(slot, todayDayOfWeek === selectedMobileDay)
              )}
            </div>
          )}
        </BentoCard>
      </div>

      {/* Desktop Weekly Grid (md+) */}
      <div className="hidden md:grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {DAY_NUMS.map((dayNum) => {
          const slots = entriesByDay.get(dayNum) ?? [];
          if (slots.length === 0) return null;
          const isToday = todayDayOfWeek === dayNum;
          return (
            <BentoCard
              key={dayNum}
              variant={isToday ? 'hero' : 'default'}
              className={`p-4 space-y-3 ${isToday ? 'border-2 border-violet' : ''}`}
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-[18px] font-bold">{t.days[dayNum]}</h2>
                {isToday && (
                  <span className="px-2.5 py-0.5 rounded-full bg-violet-soft text-violet-ink text-[13px] font-bold border border-violet/25">
                    {t.common.today}
                  </span>
                )}
              </div>
              <div className="space-y-2.5">
                {slots.map((slot) => renderSlotCard(slot, isToday))}
              </div>
            </BentoCard>
          );
        })}
      </div>
    </>
  );
};

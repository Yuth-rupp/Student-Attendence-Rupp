import React from 'react';
import { Archive, Calendar, DoorOpen, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type { AcademicYear, Holiday, Room, Semester } from '../../types/models';
import { BentoCard, Button, EmptyState, StatusBadge } from '../ui/DesignSystem';

export const HolidaysPanel: React.FC<{
  holidays: Holiday[];
  isAdmin: boolean;
  onAddHoliday: () => void;
  onDeleteHoliday: (holiday: Holiday) => void;
}> = ({ holidays, isAdmin, onAddHoliday, onDeleteHoliday }) => {
  const { t } = useLanguage();
  return (
    <BentoCard className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-[19px] font-bold">{t.timetable.holidaysTitle}</h2>
          <p className="text-[14px] text-ink-muted">{t.timetable.holidaysDesc}</p>
        </div>
        {isAdmin && (
          <Button onClick={onAddHoliday}>
            <Plus className="w-4 h-4" />
            <span>{t.timetable.addHoliday}</span>
          </Button>
        )}
      </div>
      {holidays.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="w-6 h-6" />}
          title={t.timetable.noHolidaysTitle}
          description={t.timetable.noHolidaysDesc}
        />
      ) : (
        <div className="space-y-2.5">
          {holidays.map((h) => (
            <div
              key={h.id}
              className="p-4 rounded-[14px] border border-line bg-surface-subtle flex items-center justify-between gap-3"
            >
              <div>
                <p className="font-bold text-[16px] text-ink">{h.name}</p>
                <p className="text-[14px] text-ink-muted tabular-nums">
                  {h.date} {h.description ? `· ${h.description}` : ''}
                </p>
              </div>
              {isAdmin && (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={h.name}
                  onClick={() => onDeleteHoliday(h)}
                >
                  <Trash2 className="w-4 h-4 text-absent-ink" />
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </BentoCard>
  );
};

export const TermsPanel: React.FC<{
  academicYears: AcademicYear[];
  semesters: Semester[];
  onAddYear: () => void;
  onAddSemester: () => void;
  onArchiveSemester: (semester: Semester) => void;
}> = ({ academicYears, semesters, onAddYear, onAddSemester, onArchiveSemester }) => {
  const { t } = useLanguage();
  return (
    <div className="grid lg:grid-cols-2 gap-6">
      <BentoCard className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-[19px] font-bold">{t.timetable.academicYearsTitle}</h2>
          <Button size="sm" onClick={onAddYear}>
            <Plus className="w-4 h-4" />
            <span>{t.timetable.addYear}</span>
          </Button>
        </div>
        {academicYears.length === 0 ? (
          <EmptyState
            icon={<Calendar className="w-6 h-6" />}
            title={t.timetable.noYearsTitle}
            description={t.timetable.noYearsDesc}
          />
        ) : (
          <div className="space-y-2.5">
            {academicYears.map((y) => (
              <div
                key={y.id}
                className="p-4 rounded-[14px] border border-line bg-surface-subtle flex items-center justify-between gap-3"
              >
                <div>
                  <p className="font-bold text-[16px] text-ink">{y.name}</p>
                  <p className="text-[14px] text-ink-muted tabular-nums">
                    {y.startDate} {t.common.to} {y.endDate}
                  </p>
                </div>
                <StatusBadge status={y.archived ? 'archived' : 'active'} />
              </div>
            ))}
          </div>
        )}
      </BentoCard>

      <BentoCard className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-[19px] font-bold">{t.timetable.semestersTitle}</h2>
          <Button size="sm" onClick={onAddSemester}>
            <Plus className="w-4 h-4" />
            <span>{t.timetable.addSemester}</span>
          </Button>
        </div>
        {semesters.length === 0 ? (
          <EmptyState
            icon={<Archive className="w-6 h-6" />}
            title={t.timetable.noSemestersTitle}
            description={t.timetable.noSemestersDesc}
          />
        ) : (
          <div className="space-y-2.5">
            {semesters.map((s) => (
              <div
                key={s.id}
                className="p-4 rounded-[14px] border border-line bg-surface-subtle flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <p className="font-bold text-[16px] text-ink">{s.name}</p>
                  <p className="text-[14px] text-ink-muted tabular-nums">
                    {s.startDate} {t.common.to} {s.endDate}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={s.archived ? 'archived' : 'active'} />
                  {!s.archived && (
                    <Button variant="secondary" size="sm" onClick={() => onArchiveSemester(s)}>
                      <Archive className="w-4 h-4" />
                      <span>{t.timetable.archiveBtn}</span>
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </BentoCard>
    </div>
  );
};

export const RoomsPanel: React.FC<{
  rooms: Room[];
  onAddRoom: () => void;
}> = ({ rooms, onAddRoom }) => {
  const { t } = useLanguage();
  return (
    <BentoCard className="p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-[19px] font-bold">{t.timetable.roomsTitle}</h2>
        <Button onClick={onAddRoom}>
          <Plus className="w-4 h-4" />
          <span>{t.timetable.addRoom}</span>
        </Button>
      </div>
      {rooms.length === 0 ? (
        <EmptyState
          icon={<DoorOpen className="w-6 h-6" />}
          title={t.timetable.noRoomsTitle}
          description={t.timetable.noRoomsDesc}
        />
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {rooms.map((r) => (
            <div key={r.id} className="p-4 rounded-[14px] border border-line bg-surface-subtle space-y-1">
              <span className="text-[14px] font-bold text-violet-ink">{r.code}</span>
              <p className="font-bold text-[16px] text-ink">{r.name}</p>
              <p className="text-[14px] text-ink-muted tabular-nums">
                {r.building} · {t.timetable.capacity} {r.capacity}
              </p>
            </div>
          ))}
        </div>
      )}
    </BentoCard>
  );
};

import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useLanguage } from '../contexts/LanguageContext';
import { validateTimetableClashApi } from '../lib/api';
import { createSimpleDoc, deleteSimpleDoc, updateSimpleDoc } from '../lib/firestoreService';
import type { Semester, TimetableEntry } from '../types/models';
import {
  Button,
  ConfirmDialog,
  ErrorBanner,
  Input,
  LoadingSkeleton,
  Modal,
  SegmentedControl,
  Select,
  useToast,
} from '../components/ui/DesignSystem';
import { DAY_NUMS, type DayNum, WeeklyGrid } from '../components/timetable/WeeklyGrid';
import {
  HolidaysPanel,
  RoomsPanel,
  TermsPanel,
} from '../components/timetable/AcademicCalendarPanels';

type SubTab = 'schedule' | 'terms' | 'rooms' | 'holidays';

export const TimetableView: React.FC = () => {
  const { profile, isDemoMode } = useAuth();
  const { data, loading, error, refresh, refreshScope, mutateDemo, serverTime } = useData();
  const { t } = useLanguage();
  const { pushToast } = useToast();

  const isAdmin = profile?.role === 'admin';
  const [subTab, setSubTab] = useState<SubTab>('schedule');
  const [selectedMobileDay, setSelectedMobileDay] = useState<DayNum>(
    (serverTime.dayOfWeek >= 1 && serverTime.dayOfWeek <= 7 ? serverTime.dayOfWeek : 1) as DayNum
  );
  const [showArchived, setShowArchived] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [slotOpen, setSlotOpen] = useState(false);
  const [slotForm, setSlotForm] = useState({
    classId: '',
    roomId: '',
    dayOfWeek: '1',
    startTime: '08:00',
    endTime: '10:00',
  });

  const [yearOpen, setYearOpen] = useState(false);
  const [yearForm, setYearForm] = useState({ name: '2025-2026', startDate: '2025-10-01', endDate: '2026-08-31' });
  const [semOpen, setSemOpen] = useState(false);
  const [semForm, setSemForm] = useState({
    academicYearId: '',
    name: 'Semester 1',
    startDate: '2025-10-01',
    endDate: '2026-02-28',
  });
  const [archiveTarget, setArchiveTarget] = useState<Semester | null>(null);

  const [roomOpen, setRoomOpen] = useState(false);
  const [roomForm, setRoomForm] = useState({ code: '', name: '', building: '', capacity: '40' });

  const [holOpen, setHolOpen] = useState(false);
  const [holForm, setHolForm] = useState({ date: serverTime.date, name: '', description: '' });

  const visibleEntries = useMemo(
    () =>
      data.timetableEntries
        .filter((e) => (showArchived ? true : !e.archived))
        .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime)),
    [data.timetableEntries, showArchived]
  );

  const entriesByDay = useMemo(() => {
    const map = new Map<DayNum, TimetableEntry[]>();
    for (const d of DAY_NUMS) map.set(d, []);
    for (const entry of visibleEntries) {
      const d = entry.dayOfWeek as DayNum;
      const list = map.get(d);
      if (list) list.push(entry);
    }
    return map;
  }, [visibleEntries]);

  if (!profile) return null;

  const tabOptions = [
    { value: 'schedule' as SubTab, label: t.timetable.weeklyTab },
    { value: 'holidays' as SubTab, label: t.timetable.holidaysTab, count: data.holidays.length },
    ...(isAdmin
      ? [
          { value: 'terms' as SubTab, label: t.timetable.termsTab },
          { value: 'rooms' as SubTab, label: t.timetable.roomsTab, count: data.rooms.length },
        ]
      : []),
  ];

  const handleAddSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    const cls = data.classes.find((c) => c.id === slotForm.classId);
    const room = data.rooms.find((r) => r.id === slotForm.roomId);
    if (!cls || !room) {
      setActionError(t.timetable.chooseClassRoomError);
      return;
    }

    const candidate = {
      classId: cls.id,
      lecturerUid: cls.lecturerUid,
      roomId: room.id,
      dayOfWeek: Number(slotForm.dayOfWeek),
      startTime: slotForm.startTime,
      endTime: slotForm.endTime,
      semesterId: cls.semesterId,
    };

    setBusy(true);
    try {
      if (isDemoMode) {
        const toMin = (s: string) => {
          const [h, m] = s.split(':').map(Number);
          return h * 60 + m;
        };
        const cS = toMin(candidate.startTime);
        const cE = toMin(candidate.endTime);
        if (cE <= cS) {
          setActionError(t.timetable.endTimeError);
          setBusy(false);
          return;
        }
        const conflicts: string[] = [];
        for (const ex of data.timetableEntries) {
          if (ex.archived || ex.dayOfWeek !== candidate.dayOfWeek) continue;
          if (candidate.semesterId && ex.semesterId && ex.semesterId !== candidate.semesterId) continue;
          if (cS < toMin(ex.endTime) && cE > toMin(ex.startTime)) {
            if (ex.lecturerUid && ex.lecturerUid === candidate.lecturerUid) {
              conflicts.push(`${ex.lecturerName || t.admin.lecturerLabel}: ${ex.className} (${ex.startTime}-${ex.endTime})`);
            }
            if (ex.roomId === candidate.roomId) {
              conflicts.push(`${t.common.room} ${room.code}: ${ex.className} (${ex.startTime}-${ex.endTime})`);
            }
            if (ex.classId === candidate.classId) {
              conflicts.push(`${cls.name}: ${ex.startTime}-${ex.endTime}`);
            }
          }
        }
        if (conflicts.length > 0) {
          setActionError(conflicts.join(' · '));
          setBusy(false);
          return;
        }
        mutateDemo((prev) => ({
          ...prev,
          timetableEntries: [
            ...prev.timetableEntries,
            {
              id: `tt-${Date.now()}`,
              classId: cls.id,
              className: cls.name,
              subjectName: cls.subjectName,
              departmentId: cls.departmentId,
              semesterId: cls.semesterId,
              lecturerUid: cls.lecturerUid,
              lecturerName: cls.lecturerName,
              roomId: room.id,
              roomCode: room.code,
              dayOfWeek: candidate.dayOfWeek,
              startTime: candidate.startTime,
              endTime: candidate.endTime,
              archived: false,
              createdAt: serverTime.iso,
              updatedAt: serverTime.iso,
            },
          ],
        }));
      } else {
        const validation = await validateTimetableClashApi({
          candidate,
          existing: data.timetableEntries.map((ex) => ({
            id: ex.id,
            classId: ex.classId,
            lecturerUid: ex.lecturerUid,
            roomId: ex.roomId,
            dayOfWeek: ex.dayOfWeek,
            startTime: ex.startTime,
            endTime: ex.endTime,
            semesterId: ex.semesterId,
            archived: ex.archived,
          })),
        });
        if (!validation.valid) {
          setActionError(validation.clashes.map((c) => c.message).join(' '));
          setBusy(false);
          return;
        }
        await createSimpleDoc(
          profile,
          'timetableEntries',
          {
            classId: cls.id,
            className: cls.name,
            subjectName: cls.subjectName,
            departmentId: cls.departmentId,
            semesterId: cls.semesterId,
            lecturerUid: cls.lecturerUid,
            lecturerName: cls.lecturerName,
            roomId: room.id,
            roomCode: room.code,
            dayOfWeek: candidate.dayOfWeek,
            startTime: candidate.startTime,
            endTime: candidate.endTime,
            archived: false,
          },
          'CREATE_TIMETABLE_SLOT'
        );
        await refreshScope(['timetableEntries']);
      }
      setSlotOpen(false);
      pushToast({
        message: t.timetable.slotScheduledSuccess
          .replace('{className}', cls.name)
          .replace('{roomCode}', room.code),
        tone: 'success',
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveSemester = async () => {
    if (!archiveTarget) return;
    setActionError(null);
    setBusy(true);
    try {
      if (isDemoMode) {
        mutateDemo((prev) => ({
          ...prev,
          semesters: prev.semesters.map((s) =>
            s.id === archiveTarget.id ? { ...s, archived: true, active: false, archivedAt: serverTime.iso } : s
          ),
          classes: prev.classes.map((c) => (c.semesterId === archiveTarget.id ? { ...c, archived: true } : c)),
          timetableEntries: prev.timetableEntries.map((tt) =>
            tt.semesterId === archiveTarget.id ? { ...tt, archived: true } : tt
          ),
        }));
      } else {
        await updateSimpleDoc(
          profile,
          'semesters',
          archiveTarget.id,
          `active=${archiveTarget.active}`,
          { archived: true, active: false, archivedAt: serverTime.iso },
          'ARCHIVE_SEMESTER'
        );
        for (const c of data.classes.filter((x) => x.semesterId === archiveTarget.id && !x.archived)) {
          await updateSimpleDoc(profile, 'classes', c.id, 'archived=false', { archived: true }, 'ARCHIVE_CLASS');
        }
        for (const tt of data.timetableEntries.filter((x) => x.semesterId === archiveTarget.id && !x.archived)) {
          await updateSimpleDoc(profile, 'timetableEntries', tt.id, 'archived=false', { archived: true }, 'ARCHIVE_TIMETABLE');
        }
        await refreshScope(['semesters', 'classes', 'timetableEntries']);
      }
      pushToast({
        message: t.timetable.archiveSuccess.replace('{name}', archiveTarget.name),
        tone: 'success',
      });
      setArchiveTarget(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          options={tabOptions}
          value={subTab}
          onChange={setSubTab}
          ariaLabel={t.nav.timetable}
        />

        {subTab === 'schedule' && (
          <div className="flex flex-wrap items-center gap-3">
            <label className="min-h-[44px] inline-flex items-center gap-2 text-[14px] font-medium text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
                className="w-4 h-4 accent-violet"
              />
              <span>{t.timetable.showArchived}</span>
            </label>
            {isAdmin && (
              <Button onClick={() => setSlotOpen(true)}>
                <Plus className="w-4 h-4" />
                <span>{t.timetable.addSlot}</span>
              </Button>
            )}
          </div>
        )}
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void refresh()} />}
      {actionError && <ErrorBanner message={actionError} />}

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <>
          {subTab === 'schedule' && (
            <WeeklyGrid
              visibleEntries={visibleEntries}
              entriesByDay={entriesByDay}
              todayDayOfWeek={serverTime.dayOfWeek}
              selectedMobileDay={selectedMobileDay}
              onSelectMobileDay={setSelectedMobileDay}
            />
          )}

          {subTab === 'holidays' && (
            <HolidaysPanel
              holidays={data.holidays}
              isAdmin={isAdmin}
              onAddHoliday={() => setHolOpen(true)}
              onDeleteHoliday={async (h) => {
                if (isDemoMode) {
                  mutateDemo((p) => ({ ...p, holidays: p.holidays.filter((x) => x.id !== h.id) }));
                } else {
                  await deleteSimpleDoc(profile, 'holidays', h.id, 'DELETE_HOLIDAY');
                  await refreshScope(['holidays']);
                }
              }}
            />
          )}

          {subTab === 'terms' && isAdmin && (
            <TermsPanel
              academicYears={data.academicYears}
              semesters={data.semesters}
              onAddYear={() => setYearOpen(true)}
              onAddSemester={() => setSemOpen(true)}
              onArchiveSemester={(s) => setArchiveTarget(s)}
            />
          )}

          {subTab === 'rooms' && isAdmin && (
            <RoomsPanel rooms={data.rooms} onAddRoom={() => setRoomOpen(true)} />
          )}
        </>
      )}

      {/* Modals */}
      <Modal open={slotOpen} onClose={() => setSlotOpen(false)} title={t.timetable.addSlotModalTitle}>
        <form onSubmit={(e) => void handleAddSlot(e)} className="space-y-4">
          <Select
            label={t.attendance.classLabel}
            required
            value={slotForm.classId}
            onChange={(e) => setSlotForm({ ...slotForm, classId: e.target.value })}
          >
            <option value="">{t.attendance.selectClass}</option>
            {data.classes
              .filter((c) => !c.archived)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name} ({c.lecturerName || t.timetable.noLecturer})
                </option>
              ))}
          </Select>
          <Select
            label={t.common.room}
            required
            value={slotForm.roomId}
            onChange={(e) => setSlotForm({ ...slotForm, roomId: e.target.value })}
          >
            <option value="">{t.timetable.selectRoom}</option>
            {data.rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.code} — {r.name}
              </option>
            ))}
          </Select>
          <Select
            label={t.timetable.dayOfWeek}
            value={slotForm.dayOfWeek}
            onChange={(e) => setSlotForm({ ...slotForm, dayOfWeek: e.target.value })}
          >
            {DAY_NUMS.map((dayNum) => (
              <option key={dayNum} value={dayNum}>
                {t.days[dayNum]}
              </option>
            ))}
          </Select>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label={t.attendance.startTimeLabel}
              type="time"
              required
              value={slotForm.startTime}
              onChange={(e) => setSlotForm({ ...slotForm, startTime: e.target.value })}
            />
            <Input
              label={t.attendance.endTimeLabel}
              type="time"
              required
              value={slotForm.endTime}
              onChange={(e) => setSlotForm({ ...slotForm, endTime: e.target.value })}
            />
          </div>
          <p className="text-[14px] text-ink-muted">{t.timetable.clashCheckNote}</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setSlotOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {t.timetable.saveSlot}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={yearOpen} onClose={() => setYearOpen(false)} title={t.timetable.addYearModalTitle}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              const payload = { ...yearForm, active: true, archived: false };
              if (isDemoMode) {
                mutateDemo((p) => ({
                  ...p,
                  academicYears: [...p.academicYears, { id: `ay-${Date.now()}`, ...payload, createdAt: serverTime.iso }],
                }));
              } else {
                await createSimpleDoc(profile, 'academicYears', payload, 'CREATE_ACADEMIC_YEAR');
                await refreshScope(['academicYears']);
              }
              setYearOpen(false);
            } finally {
              setBusy(false);
            }
          }}
          className="space-y-4"
        >
          <Input
            label={t.timetable.yearNameLabel}
            required
            value={yearForm.name}
            onChange={(e) => setYearForm({ ...yearForm, name: e.target.value })}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label={t.timetable.startDateLabel}
              type="date"
              required
              value={yearForm.startDate}
              onChange={(e) => setYearForm({ ...yearForm, startDate: e.target.value })}
            />
            <Input
              label={t.timetable.endDateLabel}
              type="date"
              required
              value={yearForm.endDate}
              onChange={(e) => setYearForm({ ...yearForm, endDate: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setYearOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {t.common.create}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={semOpen} onClose={() => setSemOpen(false)} title={t.timetable.addSemesterModalTitle}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              const payload = { ...semForm, active: true, archived: false };
              if (isDemoMode) {
                mutateDemo((p) => ({
                  ...p,
                  semesters: [...p.semesters, { id: `sem-${Date.now()}`, ...payload, createdAt: serverTime.iso }],
                }));
              } else {
                await createSimpleDoc(profile, 'semesters', payload, 'CREATE_SEMESTER');
                await refreshScope(['semesters']);
              }
              setSemOpen(false);
            } finally {
              setBusy(false);
            }
          }}
          className="space-y-4"
        >
          <Select
            label={t.timetable.academicYearLabel}
            required
            value={semForm.academicYearId}
            onChange={(e) => setSemForm({ ...semForm, academicYearId: e.target.value })}
          >
            <option value="">{t.timetable.selectYear}</option>
            {data.academicYears.map((y) => (
              <option key={y.id} value={y.id}>
                {y.name}
              </option>
            ))}
          </Select>
          <Input
            label={t.timetable.semesterNameLabel}
            required
            value={semForm.name}
            onChange={(e) => setSemForm({ ...semForm, name: e.target.value })}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label={t.timetable.startDateLabel}
              type="date"
              required
              value={semForm.startDate}
              onChange={(e) => setSemForm({ ...semForm, startDate: e.target.value })}
            />
            <Input
              label={t.timetable.endDateLabel}
              type="date"
              required
              value={semForm.endDate}
              onChange={(e) => setSemForm({ ...semForm, endDate: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setSemOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {t.common.create}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={roomOpen} onClose={() => setRoomOpen(false)} title={t.timetable.addRoomModalTitle}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              const payload = {
                code: roomForm.code.trim().toUpperCase(),
                name: roomForm.name.trim(),
                building: roomForm.building.trim(),
                capacity: Number(roomForm.capacity) || 40,
                active: true,
              };
              if (isDemoMode) {
                mutateDemo((p) => ({
                  ...p,
                  rooms: [...p.rooms, { id: `room-${Date.now()}`, ...payload, createdAt: serverTime.iso }],
                }));
              } else {
                await createSimpleDoc(profile, 'rooms', payload, 'CREATE_ROOM');
                await refreshScope(['rooms']);
              }
              setRoomOpen(false);
            } finally {
              setBusy(false);
            }
          }}
          className="space-y-4"
        >
          <Input
            label={t.timetable.roomCodeLabel}
            required
            placeholder="A201"
            value={roomForm.code}
            onChange={(e) => setRoomForm({ ...roomForm, code: e.target.value })}
          />
          <Input
            label={t.timetable.roomNameLabel}
            required
            placeholder="Software Lab A201"
            value={roomForm.name}
            onChange={(e) => setRoomForm({ ...roomForm, name: e.target.value })}
          />
          <Input
            label={t.timetable.buildingLabel}
            required
            placeholder="Building A"
            value={roomForm.building}
            onChange={(e) => setRoomForm({ ...roomForm, building: e.target.value })}
          />
          <Input
            label={t.timetable.capacity}
            type="number"
            min={5}
            value={roomForm.capacity}
            onChange={(e) => setRoomForm({ ...roomForm, capacity: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRoomOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {t.common.create}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={holOpen} onClose={() => setHolOpen(false)} title={t.timetable.addHolidayModalTitle}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              const payload = { ...holForm };
              if (isDemoMode) {
                mutateDemo((p) => ({
                  ...p,
                  holidays: [...p.holidays, { id: `hol-${Date.now()}`, ...payload, createdAt: serverTime.iso }],
                }));
              } else {
                await createSimpleDoc(profile, 'holidays', payload, 'CREATE_HOLIDAY');
                await refreshScope(['holidays']);
              }
              setHolOpen(false);
            } finally {
              setBusy(false);
            }
          }}
          className="space-y-4"
        >
          <Input
            label={t.common.date}
            type="date"
            required
            value={holForm.date}
            onChange={(e) => setHolForm({ ...holForm, date: e.target.value })}
          />
          <Input
            label={t.timetable.holidayNameLabel}
            required
            placeholder="Khmer New Year"
            value={holForm.name}
            onChange={(e) => setHolForm({ ...holForm, name: e.target.value })}
          />
          <Input
            label={t.timetable.descriptionOptional}
            value={holForm.description}
            onChange={(e) => setHolForm({ ...holForm, description: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setHolOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {t.common.create}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={t.timetable.archiveModalTitle}
        message={t.timetable.archiveConfirmMsg.replace('{name}', archiveTarget?.name ?? '')}
        confirmLabel={t.timetable.archiveModalTitle}
        busy={busy}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={() => void handleArchiveSemester()}
      />
    </div>
  );
};

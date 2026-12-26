import React, { useMemo, useState } from 'react';
import { GraduationCap, Pencil, Plus, Search, UserCheck } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { createSimpleDoc, updateSimpleDoc, upsertEnrolment } from '../../lib/firestoreService';
import type { ClassSection, Enrolment } from '../../types/models';
import {
  AvatarChip,
  BentoCard,
  Button,
  EmptyState,
  Input,
  Modal,
  PaginationBar,
  Select,
  StatusBadge,
  useToast,
} from '../ui/DesignSystem';

const ENROL_PAGE_SIZE = 15;

export const ClassesEnrolmentsPanel: React.FC<{
  mode: 'classes' | 'enrolments';
  onError: (msg: string | null) => void;
}> = ({ mode, onError }) => {
  const { profile, isDemoMode } = useAuth();
  const { data, refreshScope, mutateDemo, serverTime } = useData();
  const { t } = useLanguage();
  const { pushToast } = useToast();

  const [busy, setBusy] = useState(false);

  const [classOpen, setClassOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<ClassSection | null>(null);
  const [classForm, setClassForm] = useState({
    code: '',
    name: '',
    subjectId: '',
    departmentId: '',
    semesterId: '',
    lecturerUid: '',
    monitorUid: '',
    roomId: '',
    lateThresholdMinutes: '15',
  });

  const [enrolOpen, setEnrolOpen] = useState(false);
  const [enrolForm, setEnrolForm] = useState({
    classId: '',
    studentEmail: '',
    studentName: '',
    studentCode: '',
  });
  const [enrolSearch, setEnrolSearch] = useState('');
  const [enrolClassFilter, setEnrolClassFilter] = useState('all');
  const [enrolPage, setEnrolPage] = useState(1);

  const lecturers = useMemo(() => data.users.filter((u) => u.role === 'lecturer' && u.active), [data.users]);
  const monitors = useMemo(
    () => data.users.filter((u) => (u.role === 'class_monitor' || u.role === 'student') && u.active),
    [data.users]
  );

  const filteredEnrolments = useMemo(() => {
    const q = enrolSearch.trim().toLowerCase();
    return data.enrolments.filter((en) => {
      if (enrolClassFilter !== 'all' && en.classId !== enrolClassFilter) return false;
      if (!q) return true;
      return (
        en.studentName.toLowerCase().includes(q) ||
        en.studentEmail.toLowerCase().includes(q) ||
        (en.studentCode ?? '').toLowerCase().includes(q) ||
        en.className.toLowerCase().includes(q)
      );
    });
  }, [data.enrolments, enrolClassFilter, enrolSearch]);

  if (!profile) return null;

  const openNewClass = () => {
    setEditingClass(null);
    setClassForm({
      code: '',
      name: '',
      subjectId: '',
      departmentId: '',
      semesterId: '',
      lecturerUid: '',
      monitorUid: '',
      roomId: '',
      lateThresholdMinutes: '15',
    });
    setClassOpen(true);
  };

  const openEditClass = (c: ClassSection) => {
    setEditingClass(c);
    setClassForm({
      code: c.code,
      name: c.name,
      subjectId: c.subjectId,
      departmentId: c.departmentId,
      semesterId: c.semesterId,
      lecturerUid: c.lecturerUid,
      monitorUid: c.monitorUid,
      roomId: c.roomId,
      lateThresholdMinutes: String(c.lateThresholdMinutes),
    });
    setClassOpen(true);
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    onError(null);
    const lecturer = data.users.find((u) => u.uid === classForm.lecturerUid);
    const monitor = data.users.find((u) => u.uid === classForm.monitorUid);
    const lateThreshold = Math.round(Math.max(0, Math.min(180, Number(classForm.lateThresholdMinutes) || 15)));

    setBusy(true);
    try {
      if (editingClass) {
        const updates = {
          lecturerUid: lecturer?.uid ?? '',
          lecturerEmail: lecturer?.email ?? '',
          lecturerName: lecturer?.name ?? '',
          monitorUid: monitor?.uid ?? '',
          monitorEmail: monitor?.email ?? '',
          monitorName: monitor?.name ?? '',
          lateThresholdMinutes: lateThreshold,
        };
        if (isDemoMode) {
          mutateDemo((prev) => ({
            ...prev,
            classes: prev.classes.map((c) =>
              c.id === editingClass.id ? { ...c, ...updates, updatedAt: serverTime.iso } : c
            ),
          }));
        } else {
          await updateSimpleDoc(
            profile,
            'classes',
            editingClass.id,
            `lecturer=${editingClass.lecturerName || 'none'},late=${editingClass.lateThresholdMinutes}`,
            updates,
            'UPDATE_CLASS'
          );
          await refreshScope(['classes']);
        }
        pushToast({
          message: t.extras.classUpdatedSuccess.replace('{code}', editingClass.code),
          tone: 'success',
        });
      } else {
        const subject = data.subjects.find((s) => s.id === classForm.subjectId);
        const semester = data.semesters.find((s) => s.id === classForm.semesterId);
        if (!subject) {
          onError(t.admin.selectSubject);
          setBusy(false);
          return;
        }
        const payload = {
          code: classForm.code.trim().toUpperCase(),
          name: classForm.name.trim(),
          subjectId: subject.id,
          subjectName: subject.name,
          departmentId: classForm.departmentId || subject.departmentId,
          semesterId: semester?.id ?? '',
          academicYearId: semester?.academicYearId ?? '',
          lecturerUid: lecturer?.uid ?? '',
          lecturerEmail: lecturer?.email ?? '',
          lecturerName: lecturer?.name ?? '',
          monitorUid: monitor?.uid ?? '',
          monitorEmail: monitor?.email ?? '',
          monitorName: monitor?.name ?? '',
          roomId: classForm.roomId,
          lateThresholdMinutes: lateThreshold,
          archived: false,
        };
        if (isDemoMode) {
          mutateDemo((prev) => ({
            ...prev,
            classes: [
              ...prev.classes,
              { id: `cls-${Date.now()}`, ...payload, createdAt: serverTime.iso, updatedAt: serverTime.iso },
            ],
          }));
        } else {
          await createSimpleDoc(profile, 'classes', payload, 'CREATE_CLASS');
          await refreshScope(['classes']);
        }
        pushToast({
          message: t.admin.classCreatedSuccess.replace('{code}', payload.code),
          tone: 'success',
        });
      }
      setEditingClass(null);
      setClassOpen(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateEnrolment = async (e: React.FormEvent) => {
    e.preventDefault();
    onError(null);
    const cls = data.classes.find((c) => c.id === enrolForm.classId);
    if (!cls) {
      onError(t.attendance.selectClassError);
      return;
    }
    const email = enrolForm.studentEmail.trim().toLowerCase();
    const matchedUser = data.users.find((u) => u.email.toLowerCase() === email);
    setBusy(true);
    try {
      const payload = {
        classId: cls.id,
        className: cls.name,
        subjectName: cls.subjectName,
        departmentId: cls.departmentId,
        lecturerUid: cls.lecturerUid,
        monitorUid: cls.monitorUid,
        studentUid: matchedUser?.uid ?? '',
        studentEmail: email,
        studentName: enrolForm.studentName.trim() || matchedUser?.name || email,
        studentCode: enrolForm.studentCode.trim() || matchedUser?.studentCode || '',
        active: true,
      };
      if (isDemoMode) {
        const id = `${cls.id}__${email}`;
        mutateDemo((prev) => ({
          ...prev,
          enrolments: [
            { id, ...payload, createdAt: serverTime.iso, updatedAt: serverTime.iso },
            ...prev.enrolments.filter((en) => en.id !== id),
          ],
        }));
      } else {
        await upsertEnrolment(profile, payload);
        await refreshScope(['enrolments']);
      }
      setEnrolForm({ classId: '', studentEmail: '', studentName: '', studentCode: '' });
      setEnrolOpen(false);
      pushToast({
        message: t.admin.enrolCreatedSuccess
          .replace('{student}', payload.studentName)
          .replace('{className}', cls.name),
        tone: 'success',
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleEnrolment = async (en: Enrolment) => {
    onError(null);
    setBusy(true);
    try {
      const nextActive = !en.active;
      if (isDemoMode) {
        mutateDemo((prev) => ({
          ...prev,
          enrolments: prev.enrolments.map((item) =>
            item.id === en.id ? { ...item, active: nextActive, updatedAt: serverTime.iso } : item
          ),
        }));
      } else {
        await updateSimpleDoc(
          profile,
          'enrolments',
          en.id,
          `active=${en.active}`,
          { active: nextActive },
          nextActive ? 'REACTIVATE_ENROLMENT' : 'DEACTIVATE_ENROLMENT'
        );
        await refreshScope(['enrolments']);
      }
      pushToast({
        message: t.extras.enrolmentUpdatedSuccess.replace('{name}', en.studentName),
        tone: 'info',
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  if (mode === 'classes') {
    return (
      <>
        <BentoCard className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-[19px] font-bold">{t.admin.classesTitle}</h2>
            <Button onClick={openNewClass}>
              <Plus className="w-4 h-4" />
              <span>{t.admin.addClass}</span>
            </Button>
          </div>
          {data.classes.length === 0 ? (
            <EmptyState
              icon={<GraduationCap className="w-6 h-6" />}
              title={t.admin.noClassesTitle}
              description={t.admin.noClassesDesc}
            />
          ) : (
            <div className="grid sm:grid-cols-2 gap-4">
              {data.classes.map((c) => (
                <div
                  key={c.id}
                  className="p-4 rounded-[14px] border border-line bg-surface-subtle flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[14px] font-bold text-violet-ink">{c.code}</span>
                        <p className="text-[17px] font-bold text-ink">{c.name}</p>
                        <p className="text-[14px] text-ink-muted">{c.subjectName}</p>
                      </div>
                      <StatusBadge status={c.archived ? 'archived' : 'active'} />
                    </div>
                    <div className="text-[14px] text-ink-muted space-y-0.5">
                      <p>
                        {t.admin.lecturerLabel}: {c.lecturerName || t.common.unassigned}
                      </p>
                      <p>
                        {t.admin.monitorLabel}: {c.monitorName || t.common.unassigned}
                      </p>
                      <p className="tabular-nums">
                        {t.admin.lateThresholdLabel}: {c.lateThresholdMinutes} {t.attendance.minutes}
                      </p>
                    </div>
                  </div>
                  {!c.archived && (
                    <div className="pt-2 border-t border-line flex justify-end">
                      <Button variant="secondary" size="sm" onClick={() => openEditClass(c)}>
                        <Pencil className="w-3.5 h-3.5" />
                        <span>{t.extras.editClass}</span>
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </BentoCard>

        <Modal
          open={classOpen}
          onClose={() => {
            setClassOpen(false);
            setEditingClass(null);
          }}
          title={editingClass ? `${t.extras.editClass} — ${editingClass.code}` : t.admin.modalCreateClassTitle}
        >
          <form onSubmit={(e) => void handleSaveClass(e)} className="space-y-4">
            {!editingClass && (
              <>
                <div className="grid sm:grid-cols-2 gap-3">
                  <Input
                    label={t.admin.classCodeLabel}
                    required
                    placeholder="CS301-A"
                    value={classForm.code}
                    onChange={(e) => setClassForm({ ...classForm, code: e.target.value })}
                  />
                  <Input
                    label={t.admin.classNameLabel}
                    required
                    placeholder="CS301 Section A"
                    value={classForm.name}
                    onChange={(e) => setClassForm({ ...classForm, name: e.target.value })}
                  />
                </div>
                <Select
                  label={t.admin.subjectLabel}
                  required
                  value={classForm.subjectId}
                  onChange={(e) => setClassForm({ ...classForm, subjectId: e.target.value })}
                >
                  <option value="">{t.admin.selectSubject}</option>
                  {data.subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </Select>
                <Select
                  label={t.admin.semesterLabel}
                  value={classForm.semesterId}
                  onChange={(e) => setClassForm({ ...classForm, semesterId: e.target.value })}
                >
                  <option value="">{t.admin.selectSemester}</option>
                  {data.semesters
                    .filter((s) => !s.archived)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </Select>
              </>
            )}

            <Select
              label={t.admin.assignedLecturerLabel}
              value={classForm.lecturerUid}
              onChange={(e) => setClassForm({ ...classForm, lecturerUid: e.target.value })}
            >
              <option value="">{t.admin.selectLecturer}</option>
              {lecturers.map((l) => (
                <option key={l.uid} value={l.uid}>
                  {l.name} ({l.email})
                </option>
              ))}
            </Select>
            <Select
              label={t.admin.monitorOptionalLabel}
              value={classForm.monitorUid}
              onChange={(e) => setClassForm({ ...classForm, monitorUid: e.target.value })}
            >
              <option value="">{t.common.none}</option>
              {monitors.map((m) => (
                <option key={m.uid} value={m.uid}>
                  {m.name} ({m.email})
                </option>
              ))}
            </Select>
            <Input
              label={t.admin.lateThresholdInputLabel}
              type="number"
              min={0}
              max={180}
              value={classForm.lateThresholdMinutes}
              onChange={(e) => setClassForm({ ...classForm, lateThresholdMinutes: e.target.value })}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setClassOpen(false);
                  setEditingClass(null);
                }}
              >
                {t.common.cancel}
              </Button>
              <Button type="submit" disabled={busy}>
                {editingClass ? t.extras.saveChanges : t.common.create}
              </Button>
            </div>
          </form>
        </Modal>
      </>
    );
  }

  const totalEnrolPages = Math.max(1, Math.ceil(filteredEnrolments.length / ENROL_PAGE_SIZE));
  const pagedEnrolments = filteredEnrolments.slice(
    (enrolPage - 1) * ENROL_PAGE_SIZE,
    enrolPage * ENROL_PAGE_SIZE
  );

  return (
    <>
      <BentoCard className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-[19px] font-bold tabular-nums">
            {t.admin.enrolmentsTitle} ({filteredEnrolments.length})
          </h2>
          <Button onClick={() => setEnrolOpen(true)}>
            <Plus className="w-4 h-4" />
            <span>{t.admin.enrolStudent}</span>
          </Button>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" />
            <input
              type="search"
              value={enrolSearch}
              onChange={(e) => {
                setEnrolSearch(e.target.value);
                setEnrolPage(1);
              }}
              placeholder={t.extras.searchEnrolmentsPlaceholder}
              className="w-full min-h-[44px] pl-10 pr-4 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] placeholder:text-ink-muted/70"
            />
          </div>
          <Select
            aria-label={t.attendance.classLabel}
            value={enrolClassFilter}
            onChange={(e) => {
              setEnrolClassFilter(e.target.value);
              setEnrolPage(1);
            }}
            className="sm:w-64"
          >
            <option value="all">{t.extras.allClassesFilter}</option>
            {data.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.name}
              </option>
            ))}
          </Select>
        </div>

        {pagedEnrolments.length === 0 ? (
          <EmptyState
            icon={<UserCheck className="w-6 h-6" />}
            title={t.admin.noEnrolmentsTitle}
            description={t.admin.noEnrolmentsDesc}
          />
        ) : (
          <>
            <div className="space-y-2.5">
              {pagedEnrolments.map((en) => (
                <div
                  key={en.id}
                  className="p-3.5 rounded-[14px] border border-line bg-surface-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <AvatarChip name={en.studentName} seed={en.studentEmail} size="sm" />
                    <div className="min-w-0">
                      <p className="font-bold text-[15px] text-ink truncate">
                        {en.studentName}{' '}
                        {en.studentCode ? (
                          <span className="tabular-nums text-[13px] font-medium text-ink-muted">
                            ({en.studentCode})
                          </span>
                        ) : (
                          ''
                        )}
                      </p>
                      <p className="text-[14px] text-ink-muted truncate">
                        {en.studentEmail} · {en.className}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <StatusBadge status={en.active ? 'active' : 'inactive'} />
                    <Button
                      variant={en.active ? 'secondary' : 'success'}
                      size="sm"
                      disabled={busy}
                      onClick={() => void handleToggleEnrolment(en)}
                    >
                      {en.active ? t.admin.deactivate : t.admin.reactivate}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
            <PaginationBar
              page={enrolPage}
              totalPages={totalEnrolPages}
              totalItems={filteredEnrolments.length}
              onPageChange={setEnrolPage}
            />
          </>
        )}
      </BentoCard>

      <Modal open={enrolOpen} onClose={() => setEnrolOpen(false)} title={t.admin.modalEnrolTitle}>
        <form onSubmit={(e) => void handleCreateEnrolment(e)} className="space-y-4">
          <Select
            label={t.attendance.classLabel}
            required
            value={enrolForm.classId}
            onChange={(e) => setEnrolForm({ ...enrolForm, classId: e.target.value })}
          >
            <option value="">{t.attendance.selectClass}</option>
            {data.classes
              .filter((c) => !c.archived)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
          </Select>
          <Input
            label={t.admin.studentEmailLabel}
            type="email"
            required
            placeholder="student@college.edu.kh"
            value={enrolForm.studentEmail}
            onChange={(e) => setEnrolForm({ ...enrolForm, studentEmail: e.target.value })}
          />
          <Input
            label={t.admin.studentNameLabel}
            required
            placeholder="Sovann Pich"
            value={enrolForm.studentName}
            onChange={(e) => setEnrolForm({ ...enrolForm, studentName: e.target.value })}
          />
          <Input
            label={t.admin.studentIdLabel}
            placeholder="CS-2026-014"
            value={enrolForm.studentCode}
            onChange={(e) => setEnrolForm({ ...enrolForm, studentCode: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEnrolOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {t.admin.enrolStudent}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
};

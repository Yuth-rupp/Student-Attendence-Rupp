import React, { useMemo, useState } from 'react';
import { BookOpen, Building2, Plus } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { createSimpleDoc } from '../../lib/firestoreService';
import {
  BentoCard,
  Button,
  EmptyState,
  Input,
  Modal,
  Select,
  useToast,
} from '../ui/DesignSystem';

export const AcademicStructurePanel: React.FC<{
  mode: 'departments' | 'subjects';
  onError: (msg: string | null) => void;
}> = ({ mode, onError }) => {
  const { profile, isDemoMode } = useAuth();
  const { data, refresh, mutateDemo, serverTime } = useData();
  const { t } = useLanguage();
  const { pushToast } = useToast();

  const [busy, setBusy] = useState(false);
  const [deptOpen, setDeptOpen] = useState(false);
  const [deptForm, setDeptForm] = useState({ code: '', name: '', hodUid: '' });

  const [subjOpen, setSubjOpen] = useState(false);
  const [subjForm, setSubjForm] = useState({ code: '', name: '', departmentId: '', credits: '3' });

  const hods = useMemo(() => data.users.filter((u) => u.role === 'hod' && u.active), [data.users]);

  if (!profile) return null;

  const handleCreateDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    onError(null);
    setBusy(true);
    try {
      const hod = hods.find((h) => h.uid === deptForm.hodUid);
      const payload = {
        code: deptForm.code.trim().toUpperCase(),
        name: deptForm.name.trim(),
        hodUid: hod?.uid ?? '',
        hodName: hod?.name ?? '',
      };
      if (isDemoMode) {
        mutateDemo((prev) => ({
          ...prev,
          departments: [
            ...prev.departments,
            { id: `dept-${Date.now()}`, ...payload, createdAt: serverTime.iso, updatedAt: serverTime.iso },
          ],
        }));
      } else {
        await createSimpleDoc(profile, 'departments', payload, 'CREATE_DEPARTMENT');
        await refresh();
      }
      setDeptForm({ code: '', name: '', hodUid: '' });
      setDeptOpen(false);
      pushToast({
        message: t.admin.deptCreatedSuccess.replace('{name}', payload.name),
        tone: 'success',
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    onError(null);
    setBusy(true);
    try {
      const payload = {
        code: subjForm.code.trim().toUpperCase(),
        name: subjForm.name.trim(),
        departmentId: subjForm.departmentId,
        credits: Math.max(1, Number(subjForm.credits) || 3),
      };
      if (isDemoMode) {
        mutateDemo((prev) => ({
          ...prev,
          subjects: [
            ...prev.subjects,
            { id: `sub-${Date.now()}`, ...payload, createdAt: serverTime.iso, updatedAt: serverTime.iso },
          ],
        }));
      } else {
        await createSimpleDoc(profile, 'subjects', payload, 'CREATE_SUBJECT');
        await refresh();
      }
      setSubjForm({ code: '', name: '', departmentId: '', credits: '3' });
      setSubjOpen(false);
      pushToast({
        message: t.admin.subjCreatedSuccess.replace('{code}', payload.code),
        tone: 'success',
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  if (mode === 'departments') {
    return (
      <>
        <BentoCard className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-[19px] font-bold">{t.admin.departmentsTitle}</h2>
            <Button onClick={() => setDeptOpen(true)}>
              <Plus className="w-4 h-4" />
              <span>{t.admin.addDepartment}</span>
            </Button>
          </div>
          {data.departments.length === 0 ? (
            <EmptyState
              icon={<Building2 className="w-6 h-6" />}
              title={t.admin.noDepartmentsTitle}
              description={t.admin.noDepartmentsDesc}
            />
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {data.departments.map((d) => (
                <div key={d.id} className="p-4 rounded-[14px] border border-line bg-surface-subtle space-y-1">
                  <span className="text-[14px] font-bold text-violet-ink">{d.code}</span>
                  <p className="text-[17px] font-bold text-ink">{d.name}</p>
                  <p className="text-[14px] text-ink-muted">
                    {t.admin.hodLabel}: {d.hodName || t.common.unassigned}
                  </p>
                </div>
              ))}
            </div>
          )}
        </BentoCard>

        <Modal open={deptOpen} onClose={() => setDeptOpen(false)} title={t.admin.modalCreateDeptTitle}>
          <form onSubmit={(e) => void handleCreateDepartment(e)} className="space-y-4">
            <Input
              label={t.admin.deptCodeLabel}
              required
              placeholder="CS"
              value={deptForm.code}
              onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })}
            />
            <Input
              label={t.admin.deptNameLabel}
              required
              placeholder="Computer Science"
              value={deptForm.name}
              onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
            />
            <Select
              label={t.admin.hodOptionalLabel}
              value={deptForm.hodUid}
              onChange={(e) => setDeptForm({ ...deptForm, hodUid: e.target.value })}
            >
              <option value="">{t.common.unassigned}</option>
              {hods.map((h) => (
                <option key={h.uid} value={h.uid}>
                  {h.name} ({h.email})
                </option>
              ))}
            </Select>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setDeptOpen(false)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" disabled={busy}>
                {t.common.create}
              </Button>
            </div>
          </form>
        </Modal>
      </>
    );
  }

  return (
    <>
      <BentoCard className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-[19px] font-bold">{t.admin.subjectsTitle}</h2>
          <Button onClick={() => setSubjOpen(true)}>
            <Plus className="w-4 h-4" />
            <span>{t.admin.addSubject}</span>
          </Button>
        </div>
        {data.subjects.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="w-6 h-6" />}
            title={t.admin.noSubjectsTitle}
            description={t.admin.noSubjectsDesc}
          />
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.subjects.map((s) => {
              const dept = data.departments.find((d) => d.id === s.departmentId);
              return (
                <div key={s.id} className="p-4 rounded-[14px] border border-line bg-surface-subtle space-y-1">
                  <span className="text-[14px] font-bold text-violet-ink tabular-nums">
                    {s.code} · {s.credits} {t.admin.creditsLabel}
                  </span>
                  <p className="text-[17px] font-bold text-ink">{s.name}</p>
                  <p className="text-[14px] text-ink-muted">{dept?.name ?? t.admin.departmentLabel}</p>
                </div>
              );
            })}
          </div>
        )}
      </BentoCard>

      <Modal open={subjOpen} onClose={() => setSubjOpen(false)} title={t.admin.modalCreateSubjTitle}>
        <form onSubmit={(e) => void handleCreateSubject(e)} className="space-y-4">
          <Input
            label={t.admin.subjCodeLabel}
            required
            placeholder="CS301"
            value={subjForm.code}
            onChange={(e) => setSubjForm({ ...subjForm, code: e.target.value })}
          />
          <Input
            label={t.admin.subjNameLabel}
            required
            placeholder="Web Application Engineering"
            value={subjForm.name}
            onChange={(e) => setSubjForm({ ...subjForm, name: e.target.value })}
          />
          <Select
            label={t.admin.departmentLabel}
            required
            value={subjForm.departmentId}
            onChange={(e) => setSubjForm({ ...subjForm, departmentId: e.target.value })}
          >
            <option value="">{t.admin.selectDept}</option>
            {data.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
          <Input
            label={t.admin.creditsInputLabel}
            type="number"
            min={1}
            max={12}
            value={subjForm.credits}
            onChange={(e) => setSubjForm({ ...subjForm, credits: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setSubjOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {t.common.create}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
};

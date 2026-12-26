import React, { useState } from 'react';
import { AlertCircle, FileSpreadsheet, Upload } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { getAuthoritativeNow, previewStudentCsv, runInBatches, type CsvPreviewResult } from '../../lib/api';
import { saveInvite, upsertEnrolment } from '../../lib/firestoreService';
import { BentoCard, Button, Textarea, useToast } from '../ui/DesignSystem';

export const CsvImportPanel: React.FC<{
  onError: (msg: string | null) => void;
}> = ({ onError }) => {
  const { profile, isDemoMode } = useAuth();
  const { data, refreshScope, mutateDemo, serverTime } = useData();
  const { t } = useLanguage();
  const { pushToast } = useToast();

  const [busy, setBusy] = useState(false);
  const [csvText, setCsvText] = useState(
    'email,name,studentCode,departmentCode,classCode\nstudent1@college.edu.kh,Dara Sok,CS-2026-101,CS,CS301-A\nstudent2@college.edu.kh,Sreyneath Lim,CS-2026-102,CS,CS301-A'
  );
  const [csvPreview, setCsvPreview] = useState<CsvPreviewResult | null>(null);

  if (!profile) return null;

  const handlePreviewCsv = async () => {
    onError(null);
    setBusy(true);
    try {
      if (isDemoMode) {
        const lines = csvText.trim().split(/\r?\n/).filter(Boolean);
        const validRows: CsvPreviewResult['validRows'] = [];
        const errors: CsvPreviewResult['errors'] = [];
        for (let i = 1; i < lines.length; i++) {
          const [email = '', name = '', studentCode = '', departmentCode = '', classCode = ''] = lines[i]
            .split(',')
            .map((s) => s.trim());
          if (!email.includes('@')) {
            errors.push({ row: i + 1, field: 'email', message: 'Invalid email address', raw: lines[i] });
          } else if (name.length < 2) {
            errors.push({ row: i + 1, field: 'name', message: 'Name too short', raw: lines[i] });
          } else {
            validRows.push({ email: email.toLowerCase(), name, studentCode, departmentCode, classCode });
          }
        }
        setCsvPreview({ validRows, errors, totalRows: Math.max(0, lines.length - 1) });
      } else {
        const res = await previewStudentCsv(csvText);
        setCsvPreview(res);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  const handleCommitCsvImport = async () => {
    if (!csvPreview || csvPreview.validRows.length === 0) return;
    onError(null);
    setBusy(true);
    const clock = getAuthoritativeNow();
    try {
      if (isDemoMode) {
        mutateDemo((prev) => {
          const nextInvites = [...prev.invites];
          const nextEnrolments = [...prev.enrolments];
          for (const row of csvPreview.validRows) {
            const dept = data.departments.find((d) => d.code.toLowerCase() === row.departmentCode.toLowerCase());
            const cls = data.classes.find((c) => c.code.toLowerCase() === row.classCode.toLowerCase());
            const invIdx = nextInvites.findIndex((i) => i.email === row.email);
            const invObj = {
              id: row.email,
              email: row.email,
              name: row.name,
              role: 'student' as const,
              departmentId: dept?.id ?? cls?.departmentId ?? '',
              studentCode: row.studentCode,
              active: true,
              linkedUid: '',
              createdByUid: profile.uid,
              createdAt: serverTime.iso,
              updatedAt: serverTime.iso,
            };
            if (invIdx >= 0) nextInvites[invIdx] = invObj;
            else nextInvites.unshift(invObj);

            if (cls) {
              const enId = `${cls.id}__${row.email}`;
              const enIdx = nextEnrolments.findIndex((en) => en.id === enId);
              const enObj = {
                id: enId,
                classId: cls.id,
                className: cls.name,
                subjectName: cls.subjectName,
                departmentId: cls.departmentId,
                lecturerUid: cls.lecturerUid,
                monitorUid: cls.monitorUid,
                studentUid: '',
                studentEmail: row.email,
                studentName: row.name,
                studentCode: row.studentCode,
                active: true,
                createdAt: serverTime.iso,
                updatedAt: serverTime.iso,
              };
              if (enIdx >= 0) nextEnrolments[enIdx] = enObj;
              else nextEnrolments.unshift(enObj);
            }
          }
          return { ...prev, invites: nextInvites, enrolments: nextEnrolments };
        });
      } else {
        await runInBatches(
          csvPreview.validRows,
          async (row) => {
            const dept = data.departments.find((d) => d.code.toLowerCase() === row.departmentCode.toLowerCase());
            const cls = data.classes.find((c) => c.code.toLowerCase() === row.classCode.toLowerCase());
            await saveInvite(
              profile,
              {
                email: row.email,
                name: row.name,
                role: 'student',
                departmentId: dept?.id ?? cls?.departmentId ?? '',
                studentCode: row.studentCode,
                active: true,
              },
              clock
            );
            if (cls) {
              const linked = data.users.find((u) => u.email.toLowerCase() === row.email);
              await upsertEnrolment(
                profile,
                {
                  classId: cls.id,
                  className: cls.name,
                  subjectName: cls.subjectName,
                  departmentId: cls.departmentId,
                  lecturerUid: cls.lecturerUid,
                  monitorUid: cls.monitorUid,
                  studentUid: linked?.uid ?? '',
                  studentEmail: row.email,
                  studentName: row.name,
                  studentCode: row.studentCode,
                  active: true,
                },
                clock
              );
            }
          },
          8
        );
        await refreshScope(['invites', 'enrolments']);
      }
      const imported = csvPreview.validRows.length;
      setCsvPreview(null);
      pushToast({
        message: t.admin.csvImportedSuccess.replace('{count}', String(imported)),
        tone: 'success',
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  return (
    <BentoCard className="p-5 space-y-5">
      <div className="space-y-1">
        <h2 className="font-display text-[19px] font-bold">{t.admin.csvTitle}</h2>
        <p className="text-[15px] text-ink-muted">{t.admin.csvDesc}</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="min-h-[44px] px-4 py-2 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] font-semibold inline-flex items-center gap-2 cursor-pointer hover:bg-surface-subtle transition-colors">
          <Upload className="w-4 h-4" />
          <span>{t.admin.chooseCsvFile}</span>
          <input
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = () => setCsvText(String(reader.result ?? ''));
              reader.readAsText(file);
            }}
          />
        </label>
        <Button onClick={() => void handlePreviewCsv()} disabled={busy}>
          <FileSpreadsheet className="w-4 h-4" />
          <span>{t.admin.validatePreview}</span>
        </Button>
      </div>

      <Textarea
        label={t.admin.csvContentLabel}
        value={csvText}
        onChange={(e) => setCsvText(e.target.value)}
        rows={6}
        className="font-mono text-[14px]"
      />

      {csvPreview && (
        <div className="space-y-4 pt-3 border-t border-line">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-4 text-[15px] font-semibold tabular-nums">
              <span className="text-present-ink">
                {t.admin.validRows}: {csvPreview.validRows.length}
              </span>
              <span className="text-absent-ink">
                {t.admin.errorsLabel}: {csvPreview.errors.length}
              </span>
            </div>
            <Button
              variant="success"
              disabled={csvPreview.validRows.length === 0 || busy}
              onClick={() => void handleCommitCsvImport()}
            >
              {t.admin.importValidStudents.replace('{count}', String(csvPreview.validRows.length))}
            </Button>
          </div>

          {csvPreview.errors.length > 0 && (
            <div className="p-4 rounded-[14px] bg-absent-soft border border-absent/30 space-y-2">
              <p className="font-bold text-absent-ink flex items-center gap-2">
                <AlertCircle className="w-5 h-5 text-absent" />
                {t.admin.errorReport}
              </p>
              <ul className="space-y-1 text-[14px] text-absent-ink">
                {csvPreview.errors.map((err, idx) => (
                  <li key={idx}>
                    {t.admin.rowLabel} {err.row} ({err.field}): {err.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {csvPreview.validRows.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[14px]">
                <thead>
                  <tr className="border-b border-line text-ink-muted">
                    <th className="py-2 pr-3">{t.admin.colEmail}</th>
                    <th className="py-2 pr-3">{t.admin.fullNameLabel}</th>
                    <th className="py-2 pr-3">{t.admin.studentIdLabel}</th>
                    <th className="py-2 pr-3">{t.admin.deptShort}</th>
                    <th className="py-2">{t.attendance.classLabel}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {csvPreview.validRows.map((r) => (
                    <tr key={r.email}>
                      <td className="py-2 pr-3">{r.email}</td>
                      <td className="py-2 pr-3 font-semibold">{r.name}</td>
                      <td className="py-2 pr-3 tabular-nums">{r.studentCode}</td>
                      <td className="py-2 pr-3">{r.departmentCode || '—'}</td>
                      <td className="py-2">{r.classCode || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </BentoCard>
  );
};

import { z } from 'zod';

export const PHNOM_PENH_TZ = 'Asia/Phnom_Penh';

export interface PhnomPenhClock {
  iso: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm:ss
  hm: string; // HH:mm
  dayOfWeek: number; // 1 = Mon .. 7 = Sun
  epochMs: number;
  timezone: string;
}

export function getPhnomPenhNow(now: Date = new Date()): PhnomPenhClock {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: PHNOM_PENH_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    weekday: 'short',
  });

  const parts = formatter.formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const hour = get('hour') === '24' ? '00' : get('hour');
  const minute = get('minute');
  const second = get('second');
  const weekdayStr = get('weekday');

  const weekdayMap: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };

  const date = `${year}-${month}-${day}`;
  const time = `${hour}:${minute}:${second}`;
  const hm = `${hour}:${minute}`;
  const iso = `${date}T${time}+07:00`;

  return {
    iso,
    date,
    time,
    hm,
    dayOfWeek: weekdayMap[weekdayStr] ?? 1,
    epochMs: now.getTime(),
    timezone: PHNOM_PENH_TZ,
  };
}

/**
 * Neutralize spreadsheet formula injection (=, +, -, @, tab, CR) and quote safely per RFC 4180.
 */
export function sanitizeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const trimmedStart = raw.replace(/^[\uFEFF]+/, '');
  const dangerous = /^[=+\-@\t\r]/.test(trimmedStart);
  const neutralized = dangerous ? `'${trimmedStart}` : trimmedStart;
  const escaped = neutralized.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function buildSafeCsv(headers: string[], rows: Array<Record<string, unknown>>): string {
  const headerLine = headers.map((h) => sanitizeCsvCell(h)).join(',');
  const dataLines = rows.map((row) => headers.map((h) => sanitizeCsvCell(row[h])).join(','));
  return [headerLine, ...dataLines].join('\r\n');
}

export const studentCsvRowSchema = z.object({
  email: z.string().trim().toLowerCase().email('Invalid email address'),
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  studentCode: z.string().trim().min(2, 'Student ID is required').max(40),
  departmentCode: z.string().trim().max(40).optional().default(''),
  classCode: z.string().trim().max(40).optional().default(''),
});

export type StudentCsvRow = z.infer<typeof studentCsvRowSchema>;

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseAndValidateStudentCsv(csvText: string): {
  validRows: StudentCsvRow[];
  errors: Array<{ row: number; field: string; message: string; raw: string }>;
  totalRows: number;
} {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return {
      validRows: [],
      errors: [{ row: 1, field: 'file', message: 'CSV must include a header row and at least one student row.', raw: lines[0] ?? '' }],
      totalRows: 0,
    };
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const emailIdx = headers.findIndex((h) => ['email', 'studentemail', 'mail'].includes(h));
  const nameIdx = headers.findIndex((h) => ['name', 'fullname', 'studentname'].includes(h));
  const codeIdx = headers.findIndex((h) => ['studentcode', 'studentid', 'id', 'code'].includes(h));
  const deptIdx = headers.findIndex((h) => ['departmentcode', 'department', 'dept'].includes(h));
  const classIdx = headers.findIndex((h) => ['classcode', 'class', 'section'].includes(h));

  if (emailIdx === -1 || nameIdx === -1 || codeIdx === -1) {
    return {
      validRows: [],
      errors: [
        {
          row: 1,
          field: 'header',
          message: 'Required headers missing: email, name, studentCode (optional: departmentCode, classCode).',
          raw: lines[0],
        },
      ],
      totalRows: lines.length - 1,
    };
  }

  const validRows: StudentCsvRow[] = [];
  const errors: Array<{ row: number; field: string; message: string; raw: string }> = [];
  const seenEmails = new Set<string>();

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const candidate = {
      email: cols[emailIdx] ?? '',
      name: cols[nameIdx] ?? '',
      studentCode: cols[codeIdx] ?? '',
      departmentCode: deptIdx >= 0 ? cols[deptIdx] ?? '' : '',
      classCode: classIdx >= 0 ? cols[classIdx] ?? '' : '',
    };

    const parsed = studentCsvRowSchema.safeParse(candidate);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        errors.push({
          row: i + 1,
          field: String(issue.path[0] ?? 'row'),
          message: issue.message,
          raw: lines[i],
        });
      }
      continue;
    }

    if (seenEmails.has(parsed.data.email)) {
      errors.push({
        row: i + 1,
        field: 'email',
        message: `Duplicate email in CSV: ${parsed.data.email}`,
        raw: lines[i],
      });
      continue;
    }

    seenEmails.add(parsed.data.email);
    validRows.push(parsed.data);
  }

  return { validRows, errors, totalRows: lines.length - 1 };
}

export interface TimetableSlotCandidate {
  id?: string;
  classId: string;
  lecturerUid: string;
  roomId: string;
  dayOfWeek: number;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  semesterId?: string;
  archived?: boolean;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function detectTimetableClashes(
  candidate: TimetableSlotCandidate,
  existing: TimetableSlotCandidate[]
): Array<{ type: 'lecturer' | 'room' | 'class'; conflictingId: string; message: string }> {
  const clashes: Array<{ type: 'lecturer' | 'room' | 'class'; conflictingId: string; message: string }> = [];
  const cStart = toMinutes(candidate.startTime);
  const cEnd = toMinutes(candidate.endTime);

  if (Number.isNaN(cStart) || Number.isNaN(cEnd) || cEnd <= cStart) {
    return [{ type: 'class', conflictingId: 'invalid-time', message: 'End time must be after start time.' }];
  }

  for (const slot of existing) {
    if (slot.archived) continue;
    if (candidate.id && slot.id === candidate.id) continue;
    if (candidate.semesterId && slot.semesterId && candidate.semesterId !== slot.semesterId) continue;
    if (slot.dayOfWeek !== candidate.dayOfWeek) continue;

    const sStart = toMinutes(slot.startTime);
    const sEnd = toMinutes(slot.endTime);
    const overlaps = cStart < sEnd && cEnd > sStart;
    if (!overlaps) continue;

    if (candidate.lecturerUid && slot.lecturerUid === candidate.lecturerUid) {
      clashes.push({
        type: 'lecturer',
        conflictingId: slot.id ?? 'unknown',
        message: `Lecturer already has a class from ${slot.startTime} to ${slot.endTime}.`,
      });
    }
    if (candidate.roomId && slot.roomId === candidate.roomId) {
      clashes.push({
        type: 'room',
        conflictingId: slot.id ?? 'unknown',
        message: `Room is already booked from ${slot.startTime} to ${slot.endTime}.`,
      });
    }
    if (candidate.classId && slot.classId === candidate.classId) {
      clashes.push({
        type: 'class',
        conflictingId: slot.id ?? 'unknown',
        message: `Class already has a scheduled session from ${slot.startTime} to ${slot.endTime}.`,
      });
    }
  }

  return clashes;
}

export function scrubPii(input: string): string {
  return input
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[redacted-email]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [redacted-token]')
    .replace(/\b\d{8,15}\b/g, '[redacted-number]');
}

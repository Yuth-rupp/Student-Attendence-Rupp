import { describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import { createServerApp } from '../server.ts';
import {
  buildSafeCsv,
  detectTimetableClashes,
  getPhnomPenhNow,
  parseAndValidateStudentCsv,
  sanitizeCsvCell,
  scrubPii,
} from '../server/securityUtils.ts';

async function withTestServer(
  fn: (baseUrl: string) => Promise<void>,
  options?: {
    verifiedEmail?: string;
    emailVerified?: boolean;
    getUserRole?: (uid: string) => Promise<string | null>;
  }
) {
  const app = await createServerApp({
    bootstrapAdminEmail: 'admin@college.edu.kh',
    getUserRole: options?.getUserRole,
    verifyToken: async (token: string) => {
      if (token === 'valid-student-token') {
        return {
          uid: 'stu-1',
          email: options?.verifiedEmail ?? 'student@college.edu.kh',
          emailVerified: options?.emailVerified ?? true,
        };
      }
      if (token === 'valid-lecturer-token') {
        return {
          uid: 'lec-1',
          email: 'lecturer@college.edu.kh',
          emailVerified: true,
        };
      }
      if (token === 'valid-admin-token') {
        return {
          uid: 'adm-1',
          email: 'admin@college.edu.kh',
          emailVerified: true,
        };
      }
      if (token === 'unverified-token') {
        return {
          uid: 'unv-1',
          email: 'unverified@college.edu.kh',
          emailVerified: false,
        };
      }
      throw new Error('Invalid token');
    },
  });

  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe('Smart Attendance — Express API & Utility Security Tests', () => {
  it('1. Rejects missing or invalid Firebase ID tokens with 401 and unverified email with 403', async () => {
    await withTestServer(async (baseUrl) => {
      const noToken = await fetch(`${baseUrl}/api/bootstrap/status`);
      expect(noToken.status).toBe(401);

      const badToken = await fetch(`${baseUrl}/api/export/csv`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer forged-token',
        },
        body: JSON.stringify({ headers: ['Name'], rows: [{ Name: 'Alice' }] }),
      });
      expect(badToken.status).toBe(401);

      const unverified = await fetch(`${baseUrl}/api/bootstrap/status`, {
        headers: { Authorization: 'Bearer unverified-token' },
      });
      expect(unverified.status).toBe(403);
    });
  });

  it('2. Confirms legacy /api/qr/sign and /api/qr/verify endpoints are removed (404)', async () => {
    await withTestServer(async (baseUrl) => {
      const signRes = await fetch(`${baseUrl}/api/qr/sign`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid-lecturer-token',
        },
        body: JSON.stringify({ sessionId: 's1', classId: 'c1', openedAtMs: Date.now(), lateThresholdMinutes: 15 }),
      });
      expect(signRes.status).toBe(404);

      const verifyRes = await fetch(`${baseUrl}/api/qr/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid-student-token',
        },
        body: JSON.stringify({ token: 'abc' }),
      });
      expect(verifyRes.status).toBe(404);
    });
  });

  it('3. Rejects tampered role claims smuggled in /api/export/csv payloads', async () => {
    await withTestServer(async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/export/csv`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid-student-token',
        },
        body: JSON.stringify({
          filename: 'report',
          role: 'admin',
          headers: ['Name'],
          rows: [{ Name: 'Alice' }],
        }),
      });
      expect(res.status).toBe(403);
    });
  });

  it('4. Enforces optional server-side role check on /api/export/csv when getUserRole is configured', async () => {
    const roles: Record<string, string> = {
      'stu-1': 'student',
      'lec-1': 'lecturer',
      'adm-1': 'admin',
    };
    await withTestServer(
      async (baseUrl) => {
        const studentRes = await fetch(`${baseUrl}/api/export/csv`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer valid-student-token',
          },
          body: JSON.stringify({
            filename: 'report',
            headers: ['Name'],
            rows: [{ Name: 'Alice' }],
          }),
        });
        expect(studentRes.status).toBe(403);

        const lecturerRes = await fetch(`${baseUrl}/api/export/csv`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer valid-lecturer-token',
          },
          body: JSON.stringify({
            filename: 'report',
            headers: ['Name', 'Formula'],
            rows: [{ Name: 'Alice', Formula: '=SUM(A1:A2)' }],
          }),
        });
        expect(lecturerRes.status).toBe(200);
        const body = await lecturerRes.text();
        expect(body).toContain('"\'=SUM(A1:A2)"');

        const adminRes = await fetch(`${baseUrl}/api/export/csv`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer valid-admin-token',
          },
          body: JSON.stringify({
            filename: 'report',
            headers: ['Name'],
            rows: [{ Name: 'Bob' }],
          }),
        });
        expect(adminRes.status).toBe(200);
      },
      { getUserRole: async (uid) => roles[uid] ?? null }
    );
  });

  it('5. Neutralizes CSV formula injection payloads (=, +, -, @, tab)', () => {
    expect(sanitizeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(sanitizeCsvCell('+1+1')).toBe('"\'+1+1"');
    expect(sanitizeCsvCell('-2+3')).toBe('"\'-2+3"');
    expect(sanitizeCsvCell('@SUM(A1:A5)')).toBe('"\'@SUM(A1:A5)"');
    expect(sanitizeCsvCell('Normal Name')).toBe('"Normal Name"');

    const csv = buildSafeCsv(['Name', 'Reason'], [{ Name: 'Sokha', Reason: '=HYPERLINK("http://evil")' }]);
    expect(csv).toContain('"\'=HYPERLINK');
  });

  it('6. Blocks lecturer, room, and class timetable clashes while allowing archived/non-overlapping slots', () => {
    const existing = [
      { id: 'slot-1', classId: 'cls-a', lecturerUid: 'lec-1', roomId: 'room-1', dayOfWeek: 1, startTime: '08:00', endTime: '10:00', semesterId: 'sem-1', archived: false },
      { id: 'slot-arch', classId: 'cls-old', lecturerUid: 'lec-1', roomId: 'room-1', dayOfWeek: 2, startTime: '08:00', endTime: '10:00', semesterId: 'sem-1', archived: true },
    ];

    const clash = detectTimetableClashes(
      { classId: 'cls-a', lecturerUid: 'lec-1', roomId: 'room-1', dayOfWeek: 1, startTime: '09:00', endTime: '11:00', semesterId: 'sem-1' },
      existing
    );
    expect(clash.map((c) => c.type).sort()).toEqual(['class', 'lecturer', 'room']);

    const noClash = detectTimetableClashes(
      { classId: 'cls-b', lecturerUid: 'lec-1', roomId: 'room-1', dayOfWeek: 2, startTime: '08:00', endTime: '10:00', semesterId: 'sem-1' },
      existing
    );
    expect(noClash).toHaveLength(0);
  });

  it('7. Validates CSV student imports with row-level error reports and duplicate email detection', () => {
    const csv = [
      'email,name,studentCode,departmentCode,classCode',
      'valid@college.edu.kh,Sovann Pich,CS-001,CS,CS301-A',
      'bad-email,No Email,CS-002,CS,CS301-A',
      'valid@college.edu.kh,Duplicate Student,CS-003,CS,CS301-A',
    ].join('\n');
    const result = parseAndValidateStudentCsv(csv);
    expect(result.validRows).toHaveLength(1);
    expect(result.errors).toHaveLength(2);
    expect(result.errors[0].row).toBe(3);
    expect(result.errors[1].row).toBe(4);
  });

  it('8. Formats authoritative server time in Asia/Phnom_Penh (+07:00) and scrubs PII from error logs', () => {
    const clock = getPhnomPenhNow(new Date('2026-05-10T01:30:00Z'));
    expect(clock.timezone).toBe('Asia/Phnom_Penh');
    expect(clock.date).toBe('2026-05-10');
    expect(clock.hm).toBe('08:30');
    expect(clock.iso.endsWith('+07:00')).toBe(true);

    const scrubbed = scrubPii('Failed for user alice@college.edu.kh with Bearer abc.def.ghi and phone 0123456789');
    expect(scrubbed).not.toContain('alice@college.edu.kh');
    expect(scrubbed).not.toContain('abc.def.ghi');
    expect(scrubbed).not.toContain('0123456789');
  });

  it('9. Does not grant bootstrap admin when INITIAL_ADMIN_EMAIL is unset', async () => {
    const prevEnv = process.env.INITIAL_ADMIN_EMAIL;
    delete process.env.INITIAL_ADMIN_EMAIL;
    try {
      const app = await createServerApp({
        verifyToken: async () => ({
          uid: 'u-any',
          email: 'anyone@example.com',
          emailVerified: true,
        }),
      });
      const server = app.listen(0);
      const { port } = server.address() as AddressInfo;
      try {
        const res = await fetch(`http://127.0.0.1:${port}/api/bootstrap/status`, {
          headers: { Authorization: 'Bearer any-valid-token' },
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { isBootstrapAdmin: boolean };
        expect(body.isBootstrapAdmin).toBe(false);
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    } finally {
      if (prevEnv !== undefined) process.env.INITIAL_ADMIN_EMAIL = prevEnv;
    }
  });
});

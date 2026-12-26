import { describe, expect, it } from 'vitest';
import {
  MAX_ATOMIC_LEAVE_SESSIONS,
  SUBMIT_BATCH_CHUNK_SIZE,
  assertAtomicLeaveSize,
  assertNoRecordConflict,
  assertNoSessionConflict,
  buildSubmitChunks,
  executeChunkedSessionSubmit,
  runNotificationsSafely,
  slicePageResult,
  type PendingRecordWrite,
} from '../src/lib/reliability';
import type { AttendanceStatus } from '../src/types/models';

function makeWrite(idx: number, status: AttendanceStatus = 'present'): PendingRecordWrite {
  return {
    recordId: `sess1__s${idx}@edu.kh`,
    studentUid: `uid-${idx}`,
    studentEmail: `s${idx}@edu.kh`,
    studentName: `Student ${idx}`,
    studentCode: `S${String(idx).padStart(3, '0')}`,
    status,
    method: 'manual',
    correctionReason: '',
    expectedBaseVersion: 0,
  };
}

describe('Phase 2 reliability: chunked session submit & idempotent retry', () => {
  it('splits large rosters into chunks and marks only the final chunk as final', () => {
    const items = Array.from({ length: 27 }, (_, i) => makeWrite(i + 1));
    const chunks = buildSubmitChunks(items, SUBMIT_BATCH_CHUNK_SIZE);

    expect(chunks.length).toBe(3);
    expect(chunks[0].items.length).toBe(12);
    expect(chunks[0].isFinalChunk).toBe(false);
    expect(chunks[1].items.length).toBe(12);
    expect(chunks[1].isFinalChunk).toBe(false);
    expect(chunks[2].items.length).toBe(3);
    expect(chunks[2].isFinalChunk).toBe(true);
  });

  it('always emits one empty final chunk for zero-delta submissions', () => {
    const chunks = buildSubmitChunks([]);
    expect(chunks).toEqual([{ items: [], isFinalChunk: true }]);
  });

  it('leaves session unsubmitted on mid-submit failure and skips already-applied writes on retry', async () => {
    const writes = Array.from({ length: 20 }, (_, i) => makeWrite(i + 1));
    const serverRecords = new Map<
      string,
      { version: number; status: AttendanceStatus; method: 'manual' | 'qr' | 'auto' | 'leave' }
    >();
    let serverSessionStatus: 'open' | 'submitted' = 'open';
    let serverSessionVersion = 1;
    let failOnChunk = 2;
    let chunkCalls = 0;

    // Attempt 1: chunk 1 commits, chunk 2 throws network error
    await expect(
      executeChunkedSessionSubmit({
        writes,
        expectedSessionVersion: 1,
        liveSessionVersion: serverSessionVersion,
        liveRecordsById: serverRecords,
        finalizeStatus: 'submitted',
        chunkSize: 12,
        commitChunk: async (chunk, nextSessionVersion) => {
          chunkCalls++;
          if (chunkCalls === failOnChunk) {
            throw new Error('network-request-failed');
          }
          for (const w of chunk.items) {
            serverRecords.set(w.recordId, { version: 1, status: w.status, method: w.method });
          }
          if (chunk.isFinalChunk) {
            serverSessionStatus = 'submitted';
            serverSessionVersion = nextSessionVersion;
          }
        },
      })
    ).rejects.toThrow('network-request-failed');

    // Session MUST still be open after partial failure
    expect(serverSessionStatus).toBe('open');
    expect(serverSessionVersion).toBe(1);
    expect(serverRecords.size).toBe(12);

    // Attempt 2: retry succeeds, skips the 12 already-written records, writes remaining 8, submits session
    failOnChunk = -1;
    const retryResult = await executeChunkedSessionSubmit({
      writes,
      expectedSessionVersion: 1,
      liveSessionVersion: serverSessionVersion,
      liveRecordsById: serverRecords,
      finalizeStatus: 'submitted',
      chunkSize: 12,
      commitChunk: async (chunk, nextSessionVersion) => {
        for (const w of chunk.items) {
          serverRecords.set(w.recordId, { version: 1, status: w.status, method: w.method });
        }
        if (chunk.isFinalChunk) {
          serverSessionStatus = 'submitted';
          serverSessionVersion = nextSessionVersion;
        }
      },
    });

    expect(retryResult.skippedAlreadyApplied).toBe(12);
    expect(retryResult.writtenRecords).toBe(8);
    expect(retryResult.committedChunks).toBe(1);
    expect(retryResult.sessionSubmitted).toBe(true);
    expect(retryResult.sessionVersion).toBe(2);
    expect(serverSessionStatus).toBe('submitted');
    expect(serverSessionVersion).toBe(2);
    expect(serverRecords.size).toBe(20);
  });
});

describe('Phase 2 reliability: optimistic concurrency conflicts', () => {
  it('throws CONFLICT when another user updated a student record version', () => {
    expect(() => assertNoRecordConflict('Sokha Chan', true, 3, 2)).toThrow(/CONFLICT/);
    expect(() => assertNoRecordConflict('Sokha Chan', true, 2, 2)).not.toThrow();
    expect(() => assertNoRecordConflict('Sokha Chan', false, 0, 0)).not.toThrow();
  });

  it('throws CONFLICT when another user updated the session version', () => {
    expect(() => assertNoSessionConflict(4, 3)).toThrow(/CONFLICT/);
    expect(() => assertNoSessionConflict(3, 3)).not.toThrow();
  });

  it('blocks submit when live record has conflicting newer status from another user', async () => {
    const writes = [makeWrite(1, 'absent')];
    const liveRecords = new Map([
      [
        writes[0].recordId,
        { version: 2, status: 'present' as const, method: 'qr' as const },
      ],
    ]);

    await expect(
      executeChunkedSessionSubmit({
        writes,
        expectedSessionVersion: 1,
        liveSessionVersion: 1,
        liveRecordsById: liveRecords,
        finalizeStatus: 'submitted',
        commitChunk: async () => {},
      })
    ).rejects.toThrow(/CONFLICT/);
  });

  it('blocks submit when live session version moved ahead', async () => {
    await expect(
      executeChunkedSessionSubmit({
        writes: [makeWrite(1, 'present')],
        expectedSessionVersion: 1,
        liveSessionVersion: 2,
        liveRecordsById: new Map(),
        finalizeStatus: 'submitted',
        commitChunk: async () => {},
      })
    ).rejects.toThrow(/CONFLICT/);
  });
});

describe('Phase 2 reliability: pagination & atomic leave sizing & notifications', () => {
  it('deterministically slices pageSize + 1 results and sets hasMore', () => {
    const overPage = Array.from({ length: 101 }, (_, i) => i);
    const firstPage = slicePageResult(overPage, 100);
    expect(firstPage.items.length).toBe(100);
    expect(firstPage.hasMore).toBe(true);

    const exactPage = Array.from({ length: 100 }, (_, i) => i);
    const lastPage = slicePageResult(exactPage, 100);
    expect(lastPage.items.length).toBe(100);
    expect(lastPage.hasMore).toBe(false);
  });

  it('enforces the atomic leave session cap', () => {
    expect(() => assertAtomicLeaveSize(MAX_ATOMIC_LEAVE_SESSIONS)).not.toThrow();
    expect(() => assertAtomicLeaveSize(MAX_ATOMIC_LEAVE_SESSIONS + 1)).toThrow(/atomic/i);
  });

  it('isolates notification failures so primary writes stay successful', async () => {
    const result = await runNotificationsSafely(['u1', 'u2', 'u3'], async (uid) => {
      if (uid === 'u2') throw new Error('permission-denied');
    });
    expect(result).toEqual({ sent: 2, failed: 1 });
  });
});

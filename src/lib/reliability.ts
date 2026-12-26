import type { AttendanceRecord, AttendanceStatus } from '../types/models';

/**
 * Maximum attendanceRecord writes per Firestore writeBatch during session submission.
 *
 * Each attendanceRecord write in firestore.rules accesses:
 *   users/{actor} (1) + sessions/{sessionId} (1) + enrolments/{classId__email} (1)
 * Keeping chunks at <= 12 unique records ensures <= 14 unique doc lookups per batch,
 * safely beneath Firestore's 20-document lookup limit for multi-document batches.
 */
export const SUBMIT_BATCH_CHUNK_SIZE = 12;

/**
 * Maximum matching sessions allowed in a single atomic leave-approval batch.
 * Lookups: users/{actor} (1) + enrolments/{classId__email} (1) + N sessions <= 18 (< 20).
 */
export const MAX_ATOMIC_LEAVE_SESSIONS = 16;

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'saved_local' | 'failed';

export interface PendingRecordWrite {
  recordId: string;
  studentUid: string;
  studentEmail: string;
  studentName: string;
  studentCode: string;
  status: AttendanceStatus;
  method: AttendanceRecord['method'];
  correctionReason: string;
  expectedBaseVersion?: number;
  existing?: AttendanceRecord;
}

export interface ChunkPlan<T> {
  items: T[];
  isFinalChunk: boolean;
}

/**
 * Splits items into fixed-size chunks, marking the final chunk (which carries
 * the atomic session status='submitted' update and audit log write).
 * Always returns at least one chunk (empty final chunk) so zero-delta submissions
 * still transition the session atomically.
 */
export function buildSubmitChunks<T>(
  items: T[],
  chunkSize: number = SUBMIT_BATCH_CHUNK_SIZE
): ChunkPlan<T>[] {
  const safeSize = Math.max(1, Math.floor(chunkSize));
  if (items.length === 0) {
    return [{ items: [], isFinalChunk: true }];
  }
  const chunks: ChunkPlan<T>[] = [];
  for (let i = 0; i < items.length; i += safeSize) {
    chunks.push({
      items: items.slice(i, i + safeSize),
      isFinalChunk: i + safeSize >= items.length,
    });
  }
  return chunks;
}

/**
 * Checks whether a live server record has moved ahead of the caller's expected base version.
 * Throws a structured CONFLICT error if another user saved a newer edit first.
 */
export function assertNoRecordConflict(
  studentName: string,
  liveExists: boolean,
  liveVersion: number,
  expectedBaseVersion?: number
): void {
  if (
    typeof expectedBaseVersion === 'number' &&
    liveExists &&
    liveVersion > expectedBaseVersion
  ) {
    throw new Error(
      `CONFLICT: A newer attendance record (v${liveVersion}) exists for ${studentName}. Please refresh before saving.`
    );
  }
}

/**
 * Checks whether a live session document has moved ahead of the caller's expected version.
 */
export function assertNoSessionConflict(
  liveVersion: number,
  expectedSessionVersion: number
): void {
  if (liveVersion !== expectedSessionVersion) {
    throw new Error(
      `CONFLICT: This session was updated by someone else (v${liveVersion} vs v${expectedSessionVersion}). Please refresh and retry.`
    );
  }
}

/**
 * Filters out records that already match the target status & method on the live server,
 * making retried chunked submissions idempotent after a partial network failure.
 */
export function filterUnappliedWrites(
  writes: PendingRecordWrite[],
  liveRecordsById: Map<string, { version: number; status: AttendanceStatus; method: AttendanceRecord['method'] }>
): PendingRecordWrite[] {
  const remaining: PendingRecordWrite[] = [];
  for (const w of writes) {
    const live = liveRecordsById.get(w.recordId);
    if (!live) {
      remaining.push(w);
      continue;
    }
    // If live already matches the exact desired state (e.g. written by a succeeded chunk before disconnect), skip
    if (live.status === w.status && (live.method === w.method || w.method === 'auto')) {
      continue;
    }
    // Otherwise ensure no concurrent user advanced the record beyond what we loaded
    assertNoRecordConflict(w.studentName, true, live.version, w.expectedBaseVersion);
    remaining.push({
      ...w,
      existing: w.existing ? { ...w.existing, version: live.version } : undefined,
    });
  }
  return remaining;
}

export interface SubmitOrchestrationResult {
  committedChunks: number;
  writtenRecords: number;
  skippedAlreadyApplied: number;
  sessionVersion: number;
  sessionSubmitted: boolean;
}

/**
 * Pure orchestration helper for safe chunked session submission (used by
 * submitSessionAtomically and exercised directly in tests/reliability.test.ts).
 */
export async function executeChunkedSessionSubmit(params: {
  writes: PendingRecordWrite[];
  expectedSessionVersion: number;
  liveSessionVersion: number;
  liveRecordsById: Map<string, { version: number; status: AttendanceStatus; method: AttendanceRecord['method'] }>;
  finalizeStatus?: 'draft' | 'submitted';
  chunkSize?: number;
  commitChunk: (chunk: ChunkPlan<PendingRecordWrite>, nextSessionVersion: number) => Promise<void>;
}): Promise<SubmitOrchestrationResult> {
  if (params.finalizeStatus === 'submitted') {
    assertNoSessionConflict(params.liveSessionVersion, params.expectedSessionVersion);
  }

  const remaining = filterUnappliedWrites(params.writes, params.liveRecordsById);
  const skippedAlreadyApplied = params.writes.length - remaining.length;
  const chunks = buildSubmitChunks(remaining, params.chunkSize ?? SUBMIT_BATCH_CHUNK_SIZE);
  const nextSessionVersion = params.expectedSessionVersion + 1;

  let committedChunks = 0;
  let writtenRecords = 0;
  let sessionSubmitted = false;

  for (const chunk of chunks) {
    // Only commit the final chunk (with session submitted status) if it is truly the last chunk
    if (chunk.items.length === 0 && !(chunk.isFinalChunk && params.finalizeStatus === 'submitted')) {
      continue;
    }
    await params.commitChunk(chunk, nextSessionVersion);
    committedChunks++;
    writtenRecords += chunk.items.length;
    if (chunk.isFinalChunk && params.finalizeStatus === 'submitted') {
      sessionSubmitted = true;
    }
  }

  return {
    committedChunks,
    writtenRecords,
    skippedAlreadyApplied,
    sessionVersion: sessionSubmitted ? nextSessionVersion : params.expectedSessionVersion,
    sessionSubmitted,
  };
}

/**
 * Validates that an atomic leave approval fits inside Firestore's single-batch
 * rules lookup budget so the leave request and attendance updates succeed or fail together.
 */
export function assertAtomicLeaveSize(matchingSessionCount: number): void {
  if (matchingSessionCount > MAX_ATOMIC_LEAVE_SESSIONS) {
    throw new Error(
      `This leave request spans ${matchingSessionCount} sessions, which exceeds the ${MAX_ATOMIC_LEAVE_SESSIONS}-session atomic approval limit. Please split it into shorter date ranges.`
    );
  }
}

export interface PageResult<T> {
  items: T[];
  hasMore: boolean;
}

/**
 * Given docs fetched with limit(pageSize + 1), trims to exact pageSize and
 * deterministically computes hasMore without extra count queries.
 */
export function slicePageResult<T>(fetched: T[], pageSize: number): PageResult<T> {
  const safePageSize = Math.max(1, pageSize);
  if (fetched.length > safePageSize) {
    return {
      items: fetched.slice(0, safePageSize),
      hasMore: true,
    };
  }
  return {
    items: fetched,
    hasMore: false,
  };
}

export interface NonFatalBatchResult {
  sent: number;
  failed: number;
}

/**
 * Runs post-commit notification tasks so failures never throw or make a
 * successful primary database write appear failed.
 */
export async function runNotificationsSafely<T>(
  targets: T[],
  sender: (target: T) => Promise<void>
): Promise<NonFatalBatchResult> {
  let sent = 0;
  let failed = 0;
  const results = await Promise.allSettled(targets.map((t) => sender(t)));
  for (const r of results) {
    if (r.status === 'fulfilled') sent++;
    else failed++;
  }
  return { sent, failed };
}

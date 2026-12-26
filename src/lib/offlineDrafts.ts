import type { AttendanceStatus } from '../types/models';

export interface LocalDraftMark {
  status: AttendanceStatus;
  correctionReason?: string;
  baseVersion: number;
  updatedAt: string;
}

export const DRAFT_PREFIX = 'rollcall_offline_draft_';

export function getDraftKey(sessionId: string): string {
  return `${DRAFT_PREFIX}${sessionId}`;
}

export function loadOfflineDraft(sessionId: string): Record<string, LocalDraftMark> {
  try {
    const raw = localStorage.getItem(getDraftKey(sessionId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, LocalDraftMark>;
    }
    return {};
  } catch {
    return {};
  }
}

export function saveOfflineDraft(sessionId: string, draft: Record<string, LocalDraftMark>): void {
  try {
    localStorage.setItem(getDraftKey(sessionId), JSON.stringify(draft));
  } catch {
    // Storage quota or private browsing restriction
  }
}

export function clearOfflineDraft(sessionId: string): void {
  try {
    localStorage.removeItem(getDraftKey(sessionId));
  } catch {
    // Ignore cleanup errors
  }
}

export function hasOfflineDraft(sessionId: string): boolean {
  const draft = loadOfflineDraft(sessionId);
  return Object.keys(draft).length > 0;
}

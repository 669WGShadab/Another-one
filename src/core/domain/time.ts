import type { ReadingSession, StudySession, StudySessionSegment } from '../types';

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function nowISO(): string {
  return new Date().toISOString();
}

/** Date-only string YYYY-MM-DD in local time (never shifts across timezone boundaries). */
export function localDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return localDateKey(dt);
}

export function dateKeyFromISO(iso: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return localDateKey();
  return localDateKey(d);
}

export function formatDateDisplay(dateKey?: string): string {
  if (!dateKey) return 'No date';
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const today = localDateKey();
  if (dateKey === today) return 'Today';
  if (dateKey === addDaysToDateKey(today, 1)) return 'Tomorrow';
  if (dateKey === addDaysToDateKey(today, -1)) return 'Yesterday';
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: y !== new Date().getFullYear() ? 'numeric' : undefined,
  });
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

export function formatDurationShort(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const mins = Math.round(s / 60);
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function toLocalDateTimeInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Merge overlapping [startMs, endMs] intervals so multitasking never inflates totals. */
export function mergeIntervalsMs(intervals: [number, number][]): number {
  const valid = intervals
    .filter(([s, e]) => Number.isFinite(s) && Number.isFinite(e) && e > s)
    .sort((a, b) => a[0] - b[0]);
  if (valid.length === 0) return 0;

  let total = 0;
  let [curStart, curEnd] = valid[0];
  for (let i = 1; i < valid.length; i++) {
    const [s, e] = valid[i];
    if (s <= curEnd) {
      curEnd = Math.max(curEnd, e);
    } else {
      total += curEnd - curStart;
      curStart = s;
      curEnd = e;
    }
  }
  total += curEnd - curStart;
  return Math.round(total / 1000);
}

/**
 * Overlap-safe & double-count-safe total study time calculator per DATA_MODEL.md §6.5:
 * 1. Segment durations are primary when a session has segments.
 * 2. Parent StudySession duration is NEVER added on top of its segments.
 * 3. Overlapping segment intervals are merged.
 * 4. Linked ReadingSessions (with studySessionId) are NOT added again.
 */
export function computeStudyTotals(
  sessions: StudySession[],
  segments: StudySessionSegment[],
  readingSessions: ReadingSession[],
  dateFilter?: (dateKey: string) => boolean
): {
  totalSeconds: number;
  segmentSeconds: number;
  standaloneReadingSeconds: number;
  bySubjectSeconds: Record<string, number>;
  byActivitySeconds: Record<string, number>;
  byDaySeconds: Record<string, number>;
} {
  const segmentsBySession = new Map<string, StudySessionSegment[]>();
  for (const seg of segments) {
    const list = segmentsBySession.get(seg.studySessionId) ?? [];
    list.push(seg);
    segmentsBySession.set(seg.studySessionId, list);
  }

  const byDayIntervals = new Map<string, [number, number][]>();
  const byDayFallbackSeconds = new Map<string, number>();
  const bySubjectSeconds: Record<string, number> = {};
  const byActivitySeconds: Record<string, number> = {};

  const pushInterval = (dayKey: string, startIso: string, endIso: string) => {
    const s = new Date(startIso).getTime();
    const e = new Date(endIso).getTime();
    if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return false;
    const list = byDayIntervals.get(dayKey) ?? [];
    list.push([s, e]);
    byDayIntervals.set(dayKey, list);
    return true;
  };

  let segmentSeconds = 0;

  for (const session of sessions) {
    if (session.status !== 'completed') continue;
    const segs = segmentsBySession.get(session.id) ?? [];
    if (segs.length > 0) {
      for (const seg of segs) {
        const dayKey = dateKeyFromISO(seg.startTime || session.startTime);
        if (dateFilter && !dateFilter(dayKey)) continue;
        const dur = Math.max(0, Math.round(seg.durationSeconds));
        segmentSeconds += dur;
        const ok = pushInterval(dayKey, seg.startTime, seg.endTime);
        if (!ok) {
          byDayFallbackSeconds.set(dayKey, (byDayFallbackSeconds.get(dayKey) ?? 0) + dur);
        }
        const subKey = seg.subjectId ?? '__unassigned';
        bySubjectSeconds[subKey] = (bySubjectSeconds[subKey] ?? 0) + dur;
        byActivitySeconds[seg.activityType] = (byActivitySeconds[seg.activityType] ?? 0) + dur;
      }
    } else {
      const dayKey = dateKeyFromISO(session.startTime);
      if (dateFilter && !dateFilter(dayKey)) continue;
      const dur = Math.max(0, Math.round(session.durationSeconds));
      const ok = session.endTime ? pushInterval(dayKey, session.startTime, session.endTime) : false;
      if (!ok) {
        byDayFallbackSeconds.set(dayKey, (byDayFallbackSeconds.get(dayKey) ?? 0) + dur);
      }
      bySubjectSeconds['__unassigned'] = (bySubjectSeconds['__unassigned'] ?? 0) + dur;
      byActivitySeconds['Other'] = (byActivitySeconds['Other'] ?? 0) + dur;
    }
  }

  let standaloneReadingSeconds = 0;
  for (const rs of readingSessions) {
    // Explicit anti-double-count rule: linked reading sessions already live inside their StudySession.
    if (rs.studySessionId) continue;
    const dayKey = dateKeyFromISO(rs.startTime);
    if (dateFilter && !dateFilter(dayKey)) continue;
    const dur = Math.max(0, Math.round(rs.durationSeconds));
    standaloneReadingSeconds += dur;
    const ok = pushInterval(dayKey, rs.startTime, rs.endTime);
    if (!ok) {
      byDayFallbackSeconds.set(dayKey, (byDayFallbackSeconds.get(dayKey) ?? 0) + dur);
    }
    byActivitySeconds['Reading'] = (byActivitySeconds['Reading'] ?? 0) + dur;
  }

  const allDays = new Set<string>([...byDayIntervals.keys(), ...byDayFallbackSeconds.keys()]);
  const byDaySeconds: Record<string, number> = {};
  let totalSeconds = 0;

  for (const dk of allDays) {
    const merged = mergeIntervalsMs(byDayIntervals.get(dk) ?? []);
    const fallback = byDayFallbackSeconds.get(dk) ?? 0;
    const dayTotal = merged + fallback;
    byDaySeconds[dk] = dayTotal;
    totalSeconds += dayTotal;
  }

  return {
    totalSeconds,
    segmentSeconds,
    standaloneReadingSeconds,
    bySubjectSeconds,
    byActivitySeconds,
    byDaySeconds,
  };
}

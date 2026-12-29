import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download } from 'lucide-react';
import { db } from '../core/db';
import { summarizeProgress } from '../core/domain/progress';
import { addDaysToDateKey, computeStudyTotals, formatDurationShort, localDateKey } from '../core/domain/time';
import { exportTableCSV } from '../core/services/backup';
import { btnSecondary, EmptyState, PageHeader, panelCls, ProgressBar } from '../shared/ui';

export function AnalyticsPage() {
  const subjects = useLiveQuery(() => db.subjects.where('status').equals('active').toArray(), []) ?? [];
  const topics = useLiveQuery(() => db.topics.where('status').equals('active').toArray(), []) ?? [];
  const progressRows = useLiveQuery(() => db.topicProgress.toArray(), []) ?? [];
  const sessions = useLiveQuery(() => db.studySessions.toArray(), []) ?? [];
  const segments = useLiveQuery(() => db.studySessionSegments.toArray(), []) ?? [];
  const readingSessions = useLiveQuery(() => db.readingSessions.toArray(), []) ?? [];
  const attempts = useLiveQuery(() => db.questionAttempts.toArray(), []) ?? [];

  const [range, setRange] = useState<7 | 30>(7);
  const todayKey = localDateKey();

  const days = useMemo(() => {
    return Array.from({ length: range }, (_, i) => addDaysToDateKey(todayKey, -(range - 1 - i)));
  }, [range, todayKey]);

  const daySet = useMemo(() => new Set(days), [days]);

  const totals = useMemo(
    () => computeStudyTotals(sessions, segments, readingSessions, (dk) => daySet.has(dk)),
    [sessions, segments, readingSessions, daySet]
  );

  const maxDaySec = useMemo(
    () => Math.max(60, ...days.map((dk) => totals.byDaySeconds[dk] ?? 0)),
    [days, totals]
  );

  const progressByTopic = useMemo(
    () => new Map(progressRows.map((p) => [p.topicId, p])),
    [progressRows]
  );

  const activityEntries = useMemo(
    () =>
      Object.entries(totals.byActivitySeconds).sort((a, b) => b[1] - a[1]),
    [totals.byActivitySeconds]
  );

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const subjectEntries = useMemo(
    () => Object.entries(totals.bySubjectSeconds).sort((a, b) => b[1] - a[1]),
    [totals.bySubjectSeconds]
  );

  const practiceStats = useMemo(() => {
    const total = attempts.length;
    const correct = attempts.filter((a) => a.correctness === 'correct').length;
    const incorrect = attempts.filter((a) => a.correctness === 'incorrect').length;
    return {
      total,
      correct,
      incorrect,
      accuracy: total > 0 ? Math.round((correct / total) * 100) : 0,
    };
  }, [attempts]);

  const hasAnyData =
    sessions.length > 0 || readingSessions.length > 0 || attempts.length > 0 || topics.length > 0;

  return (
    <div>
      <PageHeader
        title="Analytics"
        subtitle="Overlap-safe study time, activity breakdown, 5-dimension syllabus progress, and practice accuracy."
        actions={
          <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5">
            {([7, 30] as const).map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={range === r}
                onClick={() => setRange(r)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  range === r
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                Last {r} days
              </button>
            ))}
          </div>
        }
      />

      {!hasAnyData ? (
        <EmptyState
          title="No analytics data yet"
          description="Log study sessions, reading logs, or question attempts to see your real trends here."
        />
      ) : (
        <div className="space-y-6">
          {/* Summary metrics */}
          <div className={`${panelCls} grid grid-cols-2 lg:grid-cols-4 divide-x divide-y lg:divide-y-0 divide-[var(--border)]`}>
            <div className="p-5">
              <p className="text-xs text-[var(--muted)]">Total ({range}d, overlap-safe)</p>
              <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[var(--text)]">
                {formatDurationShort(totals.totalSeconds)}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-[var(--muted)]">Standalone reading</p>
              <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[var(--text)]">
                {formatDurationShort(totals.standaloneReadingSeconds)}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-[var(--muted)]">Practice accuracy</p>
              <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[var(--text)]">
                {practiceStats.total > 0 ? `${practiceStats.accuracy}%` : '—'}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-[var(--muted)]">Total attempts</p>
              <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[var(--text)]">
                {practiceStats.total}
              </p>
            </div>
          </div>

          {/* Daily study bar chart */}
          <div className={`${panelCls} p-5`}>
            <h2 className="text-sm font-semibold text-[var(--text)] mb-4">
              Daily study time (last {range} days)
            </h2>
            <div className="flex items-end gap-1.5 h-44">
              {days.map((dk) => {
                const sec = totals.byDaySeconds[dk] ?? 0;
                const heightPct = Math.round((sec / maxDaySec) * 100);
                const shortLabel = dk.slice(5);
                return (
                  <div key={dk} className="flex-1 flex flex-col items-center gap-1 min-w-0 h-full justify-end">
                    <div
                      title={`${dk}: ${formatDurationShort(sec)}`}
                      className="w-full rounded-t bg-[var(--accent)] transition-all duration-200 min-h-[2px]"
                      style={{
                        height: `${sec > 0 ? Math.max(6, heightPct) : 2}%`,
                        opacity: sec > 0 ? 1 : 0.2,
                      }}
                    />
                    {(range === 7 || Number(dk.slice(8)) % 5 === 0 || dk === todayKey) && (
                      <span className="text-[10px] font-mono tabular-nums text-[var(--muted)] truncate">
                        {shortLabel}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* By activity */}
            <div className={`${panelCls} p-5 space-y-3`}>
              <h2 className="text-sm font-semibold text-[var(--text)]">By activity type</h2>
              {activityEntries.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">No activity segments in this period.</p>
              ) : (
                activityEntries.map(([act, sec]) => (
                  <ProgressBar
                    key={act}
                    label={act}
                    value={sec}
                    max={Math.max(1, totals.segmentSeconds + totals.standaloneReadingSeconds)}
                    rightText={formatDurationShort(sec)}
                  />
                ))
              )}
            </div>

            {/* By subject */}
            <div className={`${panelCls} p-5 space-y-3`}>
              <h2 className="text-sm font-semibold text-[var(--text)]">By subject</h2>
              {subjectEntries.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">No subject study time in this period.</p>
              ) : (
                subjectEntries.map(([subId, sec]) => {
                  const sub = subjectMap.get(subId);
                  return (
                    <ProgressBar
                      key={subId}
                      label={sub?.name ?? 'Unassigned'}
                      value={sec}
                      max={Math.max(1, totals.totalSeconds)}
                      color={sub?.color ?? 'var(--accent)'}
                      rightText={formatDurationShort(sec)}
                    />
                  );
                })
              )}
            </div>
          </div>

          {/* 5-dimension syllabus progress per subject */}
          {subjects.length > 0 && (
            <div className={`${panelCls} p-5`}>
              <h2 className="text-sm font-semibold text-[var(--text)] mb-4">
                5-dimension progress by subject
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {subjects.map((sub) => {
                  const topicIds = topics.filter((t) => t.subjectId === sub.id).map((t) => t.id);
                  const dims = summarizeProgress(topicIds, progressByTopic);
                  return (
                    <div key={sub.id} className="space-y-2.5 pb-4 border-b border-[var(--border)] last:border-b-0">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-[var(--text)]">{sub.name}</h3>
                        <span className="text-xs font-mono tabular-nums text-[var(--muted)]">
                          {topicIds.length} topics
                        </span>
                      </div>
                      {dims.map((d) => (
                        <ProgressBar
                          key={d.dimension.key}
                          label={d.dimension.label}
                          value={d.met}
                          max={d.total}
                          color={sub.color}
                        />
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* CSV exports */}
          <div className={`${panelCls} p-5`}>
            <h2 className="text-sm font-semibold text-[var(--text)] mb-3">Export CSV datasets</h2>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ['studySessions', 'Sessions'],
                  ['studySessionSegments', 'Segments'],
                  ['readingSessions', 'Reading logs'],
                  ['revisionResults', 'Revision history'],
                  ['questionAttempts', 'Question attempts'],
                  ['subjects', 'Subjects'],
                  ['topics', 'Topics'],
                ] as const
              ).map(([table, label]) => (
                <button
                  key={table}
                  type="button"
                  onClick={() => exportTableCSV(table)}
                  className={btnSecondary}
                >
                  <Download className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

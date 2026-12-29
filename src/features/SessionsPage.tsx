import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Pause, Pencil, Play, Plus, Square, Trash2 } from 'lucide-react';
import { db } from '../core/db';
import {
  deleteStudySessionCascade,
  saveStudySessionWithSegments,
  type SegmentDraft,
} from '../core/services/studyActions';
import {
  computeStudyTotals,
  dateKeyFromISO,
  formatClock,
  formatDateDisplay,
  formatDurationShort,
  localDateKey,
  toLocalDateTimeInput,
} from '../core/domain/time';
import type { ActivityType, StudySession, StudySessionSegment } from '../core/types';
import {
  btnDanger,
  btnPrimary,
  btnSecondary,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  inputCls,
  labelCls,
  Modal,
  PageHeader,
  panelCls,
  TabBar,
} from '../shared/ui';

const ACTIVITIES: ActivityType[] = [
  'Lecture',
  'Reading',
  'NoteTaking',
  'Practice',
  'Revision',
  'ProblemSolving',
  'Research',
  'Memorization',
  'Other',
];

const TIMER_STORAGE_KEY = 'studyos-active-timer-v1';

interface ActiveTimerState {
  running: boolean;
  sessionTitle: string;
  sessionStartIso: string;
  activeStartedAtMs: number | null;
  activeAccumulatedSec: number;
  subjectId: string;
  topicId: string;
  resourceId: string;
  resourceItemId: string;
  activityType: ActivityType;
  segNotes: string;
  segOutcome: string;
  segments: SegmentDraft[];
}

function loadTimerState(): ActiveTimerState | null {
  try {
    const raw = localStorage.getItem(TIMER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveTimerState;
    if (!parsed || typeof parsed !== 'object' || !parsed.sessionStartIso) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveTimerState(state: ActiveTimerState | null) {
  try {
    if (!state) localStorage.removeItem(TIMER_STORAGE_KEY);
    else localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function createEmptyTimer(): ActiveTimerState {
  return {
    running: false,
    sessionTitle: '',
    sessionStartIso: '',
    activeStartedAtMs: null,
    activeAccumulatedSec: 0,
    subjectId: '',
    topicId: '',
    resourceId: '',
    resourceItemId: '',
    activityType: 'Reading',
    segNotes: '',
    segOutcome: '',
    segments: [],
  };
}

export function SessionsPage() {
  const subjects = useLiveQuery(() => db.subjects.where('status').equals('active').toArray(), []) ?? [];
  const topics = useLiveQuery(() => db.topics.where('status').equals('active').toArray(), []) ?? [];
  const resources = useLiveQuery(() => db.resources.toArray(), []) ?? [];
  const resourceItems = useLiveQuery(() => db.resourceItems.toArray(), []) ?? [];
  const sessions = useLiveQuery(() => db.studySessions.orderBy('startTime').reverse().toArray(), []) ?? [];
  const allSegments = useLiveQuery(() => db.studySessionSegments.toArray(), []) ?? [];
  const readingSessions = useLiveQuery(() => db.readingSessions.toArray(), []) ?? [];

  const [histSubjectFilter, setHistSubjectFilter] = useState('');
  const [histActivityFilter, setHistActivityFilter] = useState('');
  const [editSessionTarget, setEditSessionTarget] = useState<StudySession | null>(null);
  const [esTitle, setEsTitle] = useState('');
  const [esNotes, setEsNotes] = useState('');

  const [tab, setTab] = useState<'timer' | 'manual' | 'history'>('timer');
  const [timer, setTimer] = useState<ActiveTimerState>(() => loadTimerState() ?? createEmptyTimer());
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Manual entry form
  const [manualTitle, setManualTitle] = useState('');
  const [manualStart, setManualStart] = useState(() => {
    const start = new Date(Date.now() - 45 * 60 * 1000);
    return toLocalDateTimeInput(start.toISOString());
  });
  const [manualNotes, setManualNotes] = useState('');
  const [manualSegments, setManualSegments] = useState<
    {
      subjectId: string;
      topicId: string;
      resourceId: string;
      resourceItemId: string;
      activityType: ActivityType;
      minutes: string;
      notes: string;
      outcome: string;
    }[]
  >([
    {
      subjectId: '',
      topicId: '',
      resourceId: '',
      resourceItemId: '',
      activityType: 'Reading',
      minutes: '45',
      notes: '',
      outcome: '',
    },
  ]);

  const [deleteTarget, setDeleteTarget] = useState<StudySession | null>(null);

  useEffect(() => {
    if (!timer.running) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [timer.running]);

  useEffect(() => {
    if (timer.sessionStartIso || timer.segments.length > 0 || timer.activeAccumulatedSec > 0) {
      saveTimerState(timer);
    } else {
      saveTimerState(null);
    }
  }, [timer]);

  const currentSegmentElapsedSec = useMemo(() => {
    if (!timer.running || !timer.activeStartedAtMs) return timer.activeAccumulatedSec;
    return timer.activeAccumulatedSec + Math.max(0, Math.floor((nowMs - timer.activeStartedAtMs) / 1000));
  }, [timer.running, timer.activeStartedAtMs, timer.activeAccumulatedSec, nowMs]);

  const completedSegmentsTotalSec = useMemo(
    () => timer.segments.reduce((acc, s) => acc + s.durationSeconds, 0),
    [timer.segments]
  );

  const sessionTotalElapsedSec = completedSegmentsTotalSec + currentSegmentElapsedSec;

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const topicMap = useMemo(() => new Map(topics.map((t) => [t.id, t])), [topics]);
  const resourceMap = useMemo(() => new Map(resources.map((r) => [r.id, r])), [resources]);

  const segmentsBySession = useMemo(() => {
    const map = new Map<string, StudySessionSegment[]>();
    for (const seg of allSegments) {
      const list = map.get(seg.studySessionId) ?? [];
      list.push(seg);
      map.set(seg.studySessionId, list);
    }
    return map;
  }, [allSegments]);

  const todayKey = localDateKey();
  const todayTotals = useMemo(
    () => computeStudyTotals(sessions, allSegments, readingSessions, (dk) => dk === todayKey),
    [sessions, allSegments, readingSessions, todayKey]
  );

  const filteredTimerTopics = topics.filter(
    (t) => !timer.subjectId || t.subjectId === timer.subjectId
  );

  const handleStartOrResume = () => {
    setError('');
    setNotice('');
    const now = Date.now();
    setNowMs(now);
    setTimer((prev) => ({
      ...prev,
      running: true,
      sessionStartIso: prev.sessionStartIso || new Date(now).toISOString(),
      activeStartedAtMs: now,
    }));
  };

  const handlePause = () => {
    const now = Date.now();
    setTimer((prev) => {
      if (!prev.running || !prev.activeStartedAtMs) return prev;
      const add = Math.max(0, Math.floor((now - prev.activeStartedAtMs) / 1000));
      return {
        ...prev,
        running: false,
        activeStartedAtMs: null,
        activeAccumulatedSec: prev.activeAccumulatedSec + add,
      };
    });
  };

  const commitCurrentSegment = (state: ActiveTimerState, now: number): SegmentDraft | null => {
    const live =
      state.running && state.activeStartedAtMs
        ? state.activeAccumulatedSec + Math.max(0, Math.floor((now - state.activeStartedAtMs) / 1000))
        : state.activeAccumulatedSec;
    if (live < 1) return null;
    const endIso = new Date(now).toISOString();
    const startIso = new Date(now - live * 1000).toISOString();
    return {
      subjectId: state.subjectId || undefined,
      topicId: state.topicId || undefined,
      resourceId: state.resourceId || undefined,
      resourceItemId: state.resourceItemId || undefined,
      activityType: state.activityType,
      startTime: startIso,
      endTime: endIso,
      durationSeconds: live,
      notes: state.segNotes.trim(),
      outcome: state.segOutcome.trim(),
    };
  };

  const handleSplitSegment = () => {
    setError('');
    const now = Date.now();
    const draft = commitCurrentSegment(timer, now);
    if (!draft) {
      setError('Run the timer for at least 1 second before logging a segment.');
      return;
    }
    setNowMs(now);
    setTimer((prev) => ({
      ...prev,
      segments: [...prev.segments, draft],
      activeStartedAtMs: prev.running ? now : null,
      activeAccumulatedSec: 0,
      segNotes: '',
      segOutcome: '',
    }));
    setNotice(`Segment ${timer.segments.length + 1} added (${formatClock(draft.durationSeconds)}).`);
  };

  const handleFinishSession = async () => {
    setError('');
    const now = Date.now();
    const pendingDraft = commitCurrentSegment(timer, now);
    const allSegs = pendingDraft ? [...timer.segments, pendingDraft] : timer.segments;
    if (allSegs.length === 0) {
      setError('No study time recorded yet. Start the timer first.');
      return;
    }
    const startIso = allSegs[0].startTime;
    const endIso = allSegs[allSegs.length - 1].endTime;
    const totalSec = allSegs.reduce((acc, s) => acc + s.durationSeconds, 0);
    const primarySub = allSegs[0].subjectId ? subjectMap.get(allSegs[0].subjectId)?.name : '';
    const title =
      timer.sessionTitle.trim() ||
      (primarySub ? `${primarySub} study session` : 'Study session');

    await saveStudySessionWithSegments(
      {
        title,
        startTime: startIso,
        endTime: endIso,
        durationSeconds: totalSec,
        recordingMethod: 'Timer',
        status: 'completed',
        notes: allSegs
          .map((s) => s.notes)
          .filter(Boolean)
          .join('\n'),
      },
      allSegs
    );
    saveTimerState(null);
    setTimer(createEmptyTimer());
    setNotice(
      `Saved “${title}” (${formatDurationShort(totalSec)}, ${allSegs.length} segment${
        allSegs.length === 1 ? '' : 's'
      }). Progress suggestions added where applicable.`
    );
  };

  const handleDiscardTimer = () => {
    saveTimerState(null);
    setTimer(createEmptyTimer());
    setNotice('Active timer discarded.');
    setError('');
  };

  const handleRemoveDraftSegment = (index: number) => {
    setTimer((prev) => ({
      ...prev,
      segments: prev.segments.filter((_, i) => i !== index),
    }));
  };

  const handleSaveManual = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const startDate = new Date(manualStart);
    if (Number.isNaN(startDate.getTime())) {
      setError('Enter a valid start date and time.');
      return;
    }
    let cursorMs = startDate.getTime();
    const drafts: SegmentDraft[] = [];
    for (const row of manualSegments) {
      const mins = Number(row.minutes);
      if (!Number.isFinite(mins) || mins <= 0) {
        setError('Each segment must have a duration greater than 0 minutes.');
        return;
      }
      const durSec = Math.round(mins * 60);
      const segStart = new Date(cursorMs).toISOString();
      cursorMs += durSec * 1000;
      const segEnd = new Date(cursorMs).toISOString();
      drafts.push({
        subjectId: row.subjectId || undefined,
        topicId: row.topicId || undefined,
        resourceId: row.resourceId || undefined,
        resourceItemId: row.resourceItemId || undefined,
        activityType: row.activityType,
        startTime: segStart,
        endTime: segEnd,
        durationSeconds: durSec,
        notes: row.notes.trim(),
        outcome: row.outcome.trim(),
      });
    }
    const totalSec = drafts.reduce((a, b) => a + b.durationSeconds, 0);
    const title = manualTitle.trim() || 'Manual study session';

    await saveStudySessionWithSegments(
      {
        title,
        startTime: startDate.toISOString(),
        endTime: new Date(cursorMs).toISOString(),
        durationSeconds: totalSec,
        recordingMethod: 'Manual',
        status: 'completed',
        notes: manualNotes.trim(),
      },
      drafts
    );
    setManualTitle('');
    setManualNotes('');
    setManualSegments([
      {
        subjectId: '',
        topicId: '',
        resourceId: '',
        resourceItemId: '',
        activityType: 'Reading',
        minutes: '45',
        notes: '',
        outcome: '',
      },
    ]);
    setNotice(`Logged manual session “${title}” (${formatDurationShort(totalSec)}).`);
    setTab('history');
  };

  return (
    <div>
      <PageHeader
        title="Study sessions"
        subtitle={`Studied today: ${formatDurationShort(todayTotals.totalSeconds)} (overlap-safe, segment-based tracking)`}
      />

      <TabBar
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'timer', label: 'Live timer' },
          { id: 'manual', label: 'Log manual session' },
          { id: 'history', label: `History (${sessions.length})` },
        ]}
      />

      <ErrorBanner message={error} />
      {notice && (
        <div
          role="status"
          className="mb-4 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)] px-4 py-3 text-sm"
        >
          {notice}
        </div>
      )}

      {tab === 'timer' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <div className={`${panelCls} p-6 lg:col-span-3 flex flex-col justify-between`}>
            <div>
              <div className="flex items-center justify-between gap-3 mb-2">
                <span className="text-xs font-medium text-[var(--muted)]">
                  {timer.running ? 'Recording active segment' : timer.sessionStartIso ? 'Paused (recoverable checkpoint saved)' : 'Ready to start'}
                </span>
                <span className="text-xs font-mono tabular-nums text-[var(--muted)]">
                  Session total: {formatClock(sessionTotalElapsedSec)}
                </span>
              </div>

              <div className="my-6 text-center">
                <div className="font-mono tabular-nums text-5xl sm:text-6xl font-bold tracking-tight text-[var(--text)]">
                  {formatClock(currentSegmentElapsedSec)}
                </div>
                <p className="mt-2 text-xs text-[var(--muted)]">
                  {timer.activityType}
                  {timer.subjectId && subjectMap.get(timer.subjectId)
                    ? ` · ${subjectMap.get(timer.subjectId)!.name}`
                    : ''}
                  {timer.topicId && topicMap.get(timer.topicId)
                    ? ` · ${topicMap.get(timer.topicId)!.title}`
                    : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5 mb-6">
                {!timer.running ? (
                  <button type="button" onClick={handleStartOrResume} className={btnPrimary}>
                    <Play className="w-4 h-4" />
                    {timer.activeAccumulatedSec > 0 || timer.sessionStartIso ? 'Resume' : 'Start session'}
                  </button>
                ) : (
                  <button type="button" onClick={handlePause} className={btnSecondary}>
                    <Pause className="w-4 h-4" />
                    Pause
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleSplitSegment}
                  disabled={currentSegmentElapsedSec < 1}
                  className={btnSecondary}
                >
                  <Plus className="w-4 h-4" />
                  Save segment & switch
                </button>

                <button
                  type="button"
                  onClick={handleFinishSession}
                  disabled={sessionTotalElapsedSec < 1}
                  className={btnPrimary}
                >
                  <Square className="w-3.5 h-3.5" />
                  Finish & save session
                </button>

                {(timer.sessionStartIso || timer.segments.length > 0) && (
                  <button type="button" onClick={handleDiscardTimer} className={btnDanger}>
                    Discard
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-[var(--border)]">
              <div>
                <label className={labelCls}>Session title (optional)</label>
                <input
                  value={timer.sessionTitle}
                  onChange={(e) => setTimer((prev) => ({ ...prev, sessionTitle: e.target.value }))}
                  placeholder="e.g., Evening Physics & Calculus block"
                  className={inputCls}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Activity type</label>
                  <select
                    value={timer.activityType}
                    onChange={(e) =>
                      setTimer((prev) => ({ ...prev, activityType: e.target.value as ActivityType }))
                    }
                    className={inputCls}
                  >
                    {ACTIVITIES.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Subject</label>
                  <select
                    value={timer.subjectId}
                    onChange={(e) =>
                      setTimer((prev) => ({ ...prev, subjectId: e.target.value, topicId: '' }))
                    }
                    className={inputCls}
                  >
                    <option value="">Unassigned</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Topic</label>
                  <select
                    value={timer.topicId}
                    onChange={(e) => setTimer((prev) => ({ ...prev, topicId: e.target.value }))}
                    className={inputCls}
                  >
                    <option value="">Optional topic</option>
                    {filteredTimerTopics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Resource</label>
                  <select
                    value={timer.resourceId}
                    onChange={(e) =>
                      setTimer((prev) => ({
                        ...prev,
                        resourceId: e.target.value,
                        resourceItemId: '',
                      }))
                    }
                    className={inputCls}
                  >
                    <option value="">Optional resource</option>
                    {resources.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {timer.resourceId &&
                resourceItems.some((ri) => ri.resourceId === timer.resourceId) && (
                  <div>
                    <label className={labelCls}>Resource chapter / item (optional)</label>
                    <select
                      value={timer.resourceItemId ?? ''}
                      onChange={(e) =>
                        setTimer((prev) => ({ ...prev, resourceItemId: e.target.value }))
                      }
                      className={inputCls}
                    >
                      <option value="">None</option>
                      {resourceItems
                        .filter((ri) => ri.resourceId === timer.resourceId)
                        .map((ri) => (
                          <option key={ri.id} value={ri.id}>
                            {ri.title}
                          </option>
                        ))}
                    </select>
                  </div>
                )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Segment notes</label>
                  <input
                    value={timer.segNotes}
                    onChange={(e) => setTimer((prev) => ({ ...prev, segNotes: e.target.value }))}
                    placeholder="What you studied"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Outcome</label>
                  <input
                    value={timer.segOutcome}
                    onChange={(e) => setTimer((prev) => ({ ...prev, segOutcome: e.target.value }))}
                    placeholder="e.g., Solved 12 problems"
                    className={inputCls}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className={`${panelCls} p-5 lg:col-span-2`}>
            <h2 className="text-sm font-semibold text-[var(--text)] mb-1">
              Queued segments in this session
            </h2>
            <p className="text-xs text-[var(--muted)] mb-4">
              Switch subjects or activities inside one continuous session. Total study time uses
              segment durations without double-counting.
            </p>

            {timer.segments.length === 0 ? (
              <p className="text-sm text-[var(--muted)] py-8 text-center border-t border-[var(--border)]">
                No completed segments yet. Click “Save segment & switch” to split your session.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
                {timer.segments.map((seg, idx) => (
                  <li key={idx} className="py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--text)]">
                        {seg.activityType}
                        {seg.subjectId && subjectMap.get(seg.subjectId)
                          ? ` · ${subjectMap.get(seg.subjectId)!.name}`
                          : ''}
                      </p>
                      <p className="text-xs text-[var(--muted)]">
                        {seg.topicId && topicMap.get(seg.topicId)
                          ? `${topicMap.get(seg.topicId)!.title} · `
                          : ''}
                        <span className="font-mono tabular-nums">{formatClock(seg.durationSeconds)}</span>
                      </p>
                      {(seg.outcome || seg.notes) && (
                        <p className="mt-1 text-xs text-[var(--muted)]">
                          {seg.outcome || seg.notes}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveDraftSegment(idx)}
                      aria-label={`Remove segment ${idx + 1}`}
                      className="p-1 text-[var(--muted)] hover:text-[var(--danger)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {tab === 'manual' && (
        <form onSubmit={handleSaveManual} className={`${panelCls} p-5 sm:p-6 space-y-5 max-w-3xl`}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={labelCls}>Session title</label>
              <input
                value={manualTitle}
                onChange={(e) => setManualTitle(e.target.value)}
                placeholder="e.g., Morning revision"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Start date & time</label>
              <input
                type="datetime-local"
                required
                value={manualStart}
                onChange={(e) => setManualStart(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--text)]">Segments</h2>
              <button
                type="button"
                onClick={() =>
                  setManualSegments((prev) => [
                    ...prev,
                    {
                      subjectId: '',
                      topicId: '',
                      resourceId: '',
                      resourceItemId: '',
                      activityType: 'Practice',
                      minutes: '30',
                      notes: '',
                      outcome: '',
                    },
                  ])
                }
                className={btnSecondary}
              >
                <Plus className="w-3.5 h-3.5" />
                Add segment
              </button>
            </div>

            <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
              {manualSegments.map((seg, idx) => {
                const segTopics = topics.filter(
                  (t) => !seg.subjectId || t.subjectId === seg.subjectId
                );
                return (
                  <div key={idx} className="py-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[var(--muted)]">
                        Segment {idx + 1}
                      </span>
                      {manualSegments.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setManualSegments((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-xs text-[var(--danger)] hover:underline"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className={labelCls}>Activity</label>
                        <select
                          value={seg.activityType}
                          onChange={(e) =>
                            setManualSegments((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, activityType: e.target.value as ActivityType }
                                  : row
                              )
                            )
                          }
                          className={inputCls}
                        >
                          {ACTIVITIES.map((a) => (
                            <option key={a} value={a}>
                              {a}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className={labelCls}>Duration (minutes)</label>
                        <input
                          type="number"
                          min={1}
                          required
                          value={seg.minutes}
                          onChange={(e) =>
                            setManualSegments((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, minutes: e.target.value } : row
                              )
                            )
                          }
                          className={`${inputCls} font-mono tabular-nums`}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Subject</label>
                        <select
                          value={seg.subjectId}
                          onChange={(e) =>
                            setManualSegments((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, subjectId: e.target.value, topicId: '' } : row
                              )
                            )
                          }
                          className={inputCls}
                        >
                          <option value="">Unassigned</option>
                          {subjects.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={labelCls}>Topic</label>
                        <select
                          value={seg.topicId}
                          onChange={(e) =>
                            setManualSegments((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, topicId: e.target.value } : row
                              )
                            )
                          }
                          className={inputCls}
                        >
                          <option value="">Optional topic</option>
                          {segTopics.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.title}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className={labelCls}>Resource</label>
                        <select
                          value={seg.resourceId}
                          onChange={(e) =>
                            setManualSegments((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, resourceId: e.target.value, resourceItemId: '' }
                                  : row
                              )
                            )
                          }
                          className={inputCls}
                        >
                          <option value="">Optional resource</option>
                          {resources.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    {seg.resourceId &&
                      resourceItems.some((ri) => ri.resourceId === seg.resourceId) && (
                        <div>
                          <label className={labelCls}>Resource chapter / item (optional)</label>
                          <select
                            value={seg.resourceItemId}
                            onChange={(e) =>
                              setManualSegments((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, resourceItemId: e.target.value } : row
                                )
                              )
                            }
                            className={inputCls}
                          >
                            <option value="">None</option>
                            {resourceItems
                              .filter((ri) => ri.resourceId === seg.resourceId)
                              .map((ri) => (
                                <option key={ri.id} value={ri.id}>
                                  {ri.title}
                                </option>
                              ))}
                          </select>
                        </div>
                      )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        value={seg.notes}
                        onChange={(e) =>
                          setManualSegments((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, notes: e.target.value } : row))
                          )
                        }
                        placeholder="Segment notes (optional)"
                        className={inputCls}
                      />
                      <input
                        value={seg.outcome}
                        onChange={(e) =>
                          setManualSegments((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, outcome: e.target.value } : row
                            )
                          )
                        }
                        placeholder="Outcome (optional)"
                        className={inputCls}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <label className={labelCls}>Overall session notes</label>
            <textarea
              rows={2}
              value={manualNotes}
              onChange={(e) => setManualNotes(e.target.value)}
              className={inputCls}
            />
          </div>

          <div className="flex justify-end">
            <button type="submit" className={btnPrimary}>
              Save manual session
            </button>
          </div>
        </form>
      )}

      {tab === 'history' && (
        <>
          {sessions.length > 0 && (
            <div className="flex flex-wrap gap-2.5 mb-4">
              <select
                value={histSubjectFilter}
                onChange={(e) => setHistSubjectFilter(e.target.value)}
                aria-label="Filter history by subject"
                className={`${inputCls} max-w-[200px]`}
              >
                <option value="">All subjects</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <select
                value={histActivityFilter}
                onChange={(e) => setHistActivityFilter(e.target.value)}
                aria-label="Filter history by activity"
                className={`${inputCls} max-w-[180px]`}
              >
                <option value="">All activities</option>
                {ACTIVITIES.map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </div>
          )}

          {sessions.length === 0 ? (
            <EmptyState
              title="No study sessions logged yet"
              description="Start the live timer or record a manual session to build your history."
              action={
                <button type="button" onClick={() => setTab('timer')} className={btnPrimary}>
                  Open live timer
                </button>
              }
            />
          ) : (
            <div className={`${panelCls} divide-y divide-[var(--border)]`}>
              {sessions
                .filter((ses) => {
                  const segs = segmentsBySession.get(ses.id) ?? [];
                  if (histSubjectFilter && !segs.some((g) => g.subjectId === histSubjectFilter)) return false;
                  if (histActivityFilter && !segs.some((g) => g.activityType === histActivityFilter)) return false;
                  return true;
                })
                .map((ses) => {
                  const segs = segmentsBySession.get(ses.id) ?? [];
                  const totalDisplay =
                    segs.length > 0
                      ? segs.reduce((a, b) => a + b.durationSeconds, 0)
                      : ses.durationSeconds;
                  return (
                    <div key={ses.id} className="p-4 sm:p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="text-[15px] font-semibold text-[var(--text)]">
                            {ses.title}
                          </h3>
                          <p className="mt-0.5 text-xs text-[var(--muted)]">
                            {formatDateDisplay(dateKeyFromISO(ses.startTime))}
                            {' · '}
                            <span className="font-mono tabular-nums">
                              {formatDurationShort(totalDisplay)}
                            </span>
                            {' · '}
                            {ses.recordingMethod}
                            {segs.length > 0 ? ` · ${segs.length} segment${segs.length === 1 ? '' : 's'}` : ''}
                          </p>
                          {ses.notes && <p className="mt-1 text-xs text-[var(--muted)]">{ses.notes}</p>}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditSessionTarget(ses);
                              setEsTitle(ses.title);
                              setEsNotes(ses.notes);
                            }}
                            aria-label={`Edit ${ses.title}`}
                            className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)]"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(ses)}
                            aria-label={`Delete ${ses.title}`}
                            className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {segs.length > 0 && (
                        <ul className="mt-3 pt-3 border-t border-[var(--border)] space-y-1.5">
                          {segs.map((seg) => (
                            <li key={seg.id} className="text-xs text-[var(--muted)] flex flex-wrap justify-between gap-2">
                              <span>
                                <strong className="font-medium text-[var(--text)]">
                                  {seg.activityType}
                                </strong>
                                {seg.subjectId && subjectMap.get(seg.subjectId)
                                  ? ` · ${subjectMap.get(seg.subjectId)!.name}`
                                  : ''}
                                {seg.topicId && topicMap.get(seg.topicId)
                                  ? ` · ${topicMap.get(seg.topicId)!.title}`
                                  : ''}
                                {seg.resourceId && resourceMap.get(seg.resourceId)
                                  ? ` · ${resourceMap.get(seg.resourceId)!.title}`
                                  : ''}
                                {seg.resourceItemId
                                  ? ` (${resourceItems.find((ri) => ri.id === seg.resourceItemId)?.title ?? 'item'})`
                                  : ''}
                                {seg.outcome ? ` — ${seg.outcome}` : ''}
                              </span>
                              <span className="font-mono tabular-nums text-[var(--text)] shrink-0">
                                {formatDurationShort(seg.durationSeconds)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
            </div>
          )}
        </>
      )}

      <Modal open={!!editSessionTarget} title="Edit session" onClose={() => setEditSessionTarget(null)} maxWidth="max-w-md">
        {editSessionTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!esTitle.trim()) return;
              await db.studySessions.update(editSessionTarget.id, {
                title: esTitle.trim(),
                notes: esNotes.trim(),
                updatedAt: new Date().toISOString(),
              });
              setEditSessionTarget(null);
              setNotice('Session updated.');
            }}
            className="space-y-3.5"
          >
            <div>
              <label className={labelCls}>Title</label>
              <input required value={esTitle} onChange={(e) => setEsTitle(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Session notes</label>
              <textarea rows={3} value={esNotes} onChange={(e) => setEsNotes(e.target.value)} className={inputCls} />
            </div>
            <div className="pt-2 flex justify-end gap-2">
              <button type="button" onClick={() => setEditSessionTarget(null)} className={btnSecondary}>Cancel</button>
              <button type="submit" className={btnPrimary}>Save</button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete study session?"
        message={
          deleteTarget
            ? `Delete “${deleteTarget.title}” and its segments? Linked reading sessions will remain intact and detached.`
            : ''
        }
        onConfirm={() => {
          if (deleteTarget) deleteStudySessionCascade(deleteTarget.id);
        }}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}

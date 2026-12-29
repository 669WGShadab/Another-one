import { FormEvent, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { Calendar, Plus } from 'lucide-react';
import { db } from '../core/db';
import {
  DEFAULT_REVISION_CONFIG,
  deriveInstanceDisplayStatus,
  nextRevisionPreviewLabel,
} from '../core/domain/revision';
import {
  completeRevisionInstance,
  enrollTopicInRevision,
  rescheduleRevisionInstance,
} from '../core/services/studyActions';
import { formatDateDisplay, generateId, localDateKey, nowISO } from '../core/domain/time';
import type { RecallRating, RevisionConfiguration, RevisionInstance } from '../core/types';
import {
  btnPrimary,
  btnSecondary,
  EmptyState,
  ErrorBanner,
  inputCls,
  labelCls,
  Modal,
  PageHeader,
  panelCls,
  TabBar,
} from '../shared/ui';

const RATINGS: { value: RecallRating; label: string }[] = [
  { value: 'again', label: 'Again' },
  { value: 'hard', label: 'Hard' },
  { value: 'good', label: 'Good' },
  { value: 'easy', label: 'Easy' },
];

export function RevisionPage() {
  const configs = useLiveQuery(() => db.revisionConfigs.toArray(), []) ?? [];
  const schedules = useLiveQuery(() => db.revisionSchedules.toArray(), []) ?? [];
  const instances = useLiveQuery(() => db.revisionInstances.toArray(), []) ?? [];
  const results =
    useLiveQuery(() => db.revisionResults.orderBy('completedAt').reverse().toArray(), []) ?? [];
  const topics = useLiveQuery(() => db.topics.where('status').equals('active').toArray(), []) ?? [];
  const subjects =
    useLiveQuery(() => db.subjects.where('status').equals('active').toArray(), []) ?? [];

  const [tab, setTab] = useState<'due' | 'upcoming' | 'schedules' | 'history' | 'config'>('due');
  const [notice, setNotice] = useState('');

  // Enroll modal
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [enrollTopicId, setEnrollTopicId] = useState('');
  const [enrollDate, setEnrollDate] = useState(() => localDateKey());
  const [enrollConfigId, setEnrollConfigId] = useState('');

  // Complete modal
  const [reviewTarget, setReviewTarget] = useState<RevisionInstance | null>(null);
  const [reviewMinutes, setReviewMinutes] = useState('15');
  const [reviewNotes, setReviewNotes] = useState('');

  // Reschedule modal
  const [rescheduleTarget, setRescheduleTarget] = useState<RevisionInstance | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState(() => localDateKey());

  // New / edit preset config
  const defaultConfig: RevisionConfiguration =
    configs.find((c) => c.isDefault) ?? configs[0] ?? DEFAULT_REVISION_CONFIG;
  const [cfgName, setCfgName] = useState('');
  const [cfgMethod, setCfgMethod] = useState<'adaptive_sm2' | 'fixed_intervals'>(
    defaultConfig.schedulingMethod
  );
  const [cfgInitial, setCfgInitial] = useState(String(defaultConfig.initialInterval));
  const [cfgIntervals, setCfgIntervals] = useState(defaultConfig.intervalSettings.join(', '));
  const [cfgEase, setCfgEase] = useState(String(defaultConfig.easeMultiplier));
  const [cfgError, setCfgError] = useState('');

  const todayKey = localDateKey();
  const topicMap = useMemo(() => new Map(topics.map((t) => [t.id, t])), [topics]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const scheduleMap = useMemo(() => new Map(schedules.map((s) => [s.id, s])), [schedules]);
  const enrolledTopicIds = useMemo(() => new Set(schedules.map((s) => s.topicId)), [schedules]);
  const unenrolledTopics = topics.filter((t) => !enrolledTopicIds.has(t.id));

  const enrichedInstances = useMemo(
    () =>
      instances.map((inst) => ({
        ...inst,
        displayStatus: deriveInstanceDisplayStatus(inst, todayKey),
      })),
    [instances, todayKey]
  );

  const dueOrOverdue = enrichedInstances
    .filter((i) => i.displayStatus === 'due' || i.displayStatus === 'overdue')
    .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));

  const upcoming = enrichedInstances
    .filter((i) => i.displayStatus === 'upcoming')
    .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));

  const handleEnroll = async (e: FormEvent) => {
    e.preventDefault();
    if (!enrollTopicId) return;
    await enrollTopicInRevision(
      enrollTopicId,
      enrollDate || todayKey,
      enrollConfigId || defaultConfig.id
    );
    setEnrollTopicId('');
    setEnrollOpen(false);
    setNotice('Topic enrolled in spaced repetition.');
  };

  const handleCompleteWithRating = async (rating: RecallRating) => {
    if (!reviewTarget) return;
    const secs = Math.max(0, Math.round((Number(reviewMinutes) || 0) * 60));
    await completeRevisionInstance(reviewTarget.id, rating, secs, reviewNotes);
    setReviewTarget(null);
    setReviewNotes('');
    setNotice(`Logged revision (${rating}). Next review scheduled automatically.`);
  };

  const handleReschedule = async (e: FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget || !rescheduleDate) return;
    await rescheduleRevisionInstance(rescheduleTarget.id, rescheduleDate);
    setRescheduleTarget(null);
    setNotice('Revision rescheduled. Original instance kept in history.');
  };

  const handleCreatePreset = async (e: FormEvent) => {
    e.preventDefault();
    setCfgError('');
    const parsedIntervals = cfgIntervals
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n >= 1 && n <= 365);
    if (parsedIntervals.length === 0) {
      setCfgError('Provide at least one positive day interval (e.g. 1, 3, 7, 14, 30).');
      return;
    }
    const now = nowISO();
    const id = generateId();
    await db.revisionConfigs.add({
      id,
      name: cfgName.trim() || `Preset (${cfgMethod === 'adaptive_sm2' ? 'SM-2' : 'Fixed'})`,
      schedulingMethod: cfgMethod,
      initialInterval: Math.max(1, Number(cfgInitial) || 1),
      intervalSettings: parsedIntervals,
      easeMultiplier: Math.min(3.2, Math.max(1.3, Number(cfgEase) || 2.5)),
      isDefault: false,
      createdAt: now,
      updatedAt: now,
    });
    setCfgName('');
    setNotice('New revision preset created.');
  };

  const setAsDefaultPreset = async (id: string) => {
    await db.transaction('rw', [db.revisionConfigs], async () => {
      const all = await db.revisionConfigs.toArray();
      for (const c of all) {
        await db.revisionConfigs.update(c.id, { isDefault: c.id === id, updatedAt: nowISO() });
      }
    });
    setNotice('Default revision preset updated.');
  };

  const reviewSchedule = reviewTarget ? scheduleMap.get(reviewTarget.revisionScheduleId) : undefined;
  const reviewConfig = reviewSchedule
    ? configs.find((c) => c.id === reviewSchedule.configurationId) ?? defaultConfig
    : defaultConfig;

  return (
    <div>
      <PageHeader
        title="Revision centre"
        subtitle="Adaptive SM-2 and fixed-interval revision schedules with full schedule inspection and reusable presets."
        actions={
          <button
            type="button"
            onClick={() => {
              setEnrollTopicId(unenrolledTopics[0]?.id ?? topics[0]?.id ?? '');
              setEnrollDate(todayKey);
              setEnrollConfigId(defaultConfig.id);
              setEnrollOpen(true);
            }}
            className={btnPrimary}
          >
            <Plus className="w-4 h-4" />
            Enroll topic
          </button>
        }
      />

      <TabBar
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'due', label: `Due & overdue (${dueOrOverdue.length})` },
          { id: 'upcoming', label: `Upcoming (${upcoming.length})` },
          { id: 'schedules', label: `Schedules (${schedules.length})` },
          { id: 'history', label: `History (${results.length})` },
          { id: 'config', label: `Presets (${configs.length})` },
        ]}
      />

      {notice && (
        <div role="status" className="mb-4 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)] px-4 py-3 text-sm">
          {notice}
        </div>
      )}

      {tab === 'due' &&
        (dueOrOverdue.length === 0 ? (
          <EmptyState
            title="No revisions due right now"
            description="Enroll a topic from My subjects or click Enroll topic to start spaced repetition."
            action={
              topics.length > 0 ? (
                <button type="button" onClick={() => setEnrollOpen(true)} className={btnPrimary}>
                  <Plus className="w-4 h-4" /> Enroll topic
                </button>
              ) : (
                <Link to="/academics" className={btnSecondary}>Go to My subjects</Link>
              )
            }
          />
        ) : (
          <div className={`${panelCls} divide-y divide-[var(--border)]`}>
            {dueOrOverdue.map((inst) => {
              const topic = topicMap.get(inst.topicId);
              const sub = topic ? subjectMap.get(topic.subjectId) : undefined;
              const overdue = inst.displayStatus === 'overdue';
              return (
                <div key={inst.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <Link to={topic ? `/topics/${topic.id}` : '/academics'} className="text-[15px] font-semibold text-[var(--text)] hover:underline">
                      {topic?.title ?? 'Topic'}
                    </Link>
                    <p className={`mt-0.5 text-xs ${overdue ? 'text-[var(--danger)]' : 'text-[var(--muted)]'}`}>
                      {overdue ? 'Overdue' : 'Due today'} · {formatDateDisplay(inst.scheduledDate)}
                      {sub ? ` · ${sub.name}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setRescheduleTarget(inst);
                        setRescheduleDate(inst.scheduledDate);
                      }}
                      className={btnSecondary}
                    >
                      <Calendar className="w-3.5 h-3.5" /> Reschedule
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReviewTarget(inst);
                        setReviewMinutes('15');
                        setReviewNotes('');
                      }}
                      className={btnPrimary}
                    >
                      Record recall
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ))}

      {tab === 'upcoming' &&
        (upcoming.length === 0 ? (
          <EmptyState title="No upcoming revisions scheduled" description="After completing a review, the next scheduled instance appears here." />
        ) : (
          <div className={`${panelCls} divide-y divide-[var(--border)]`}>
            {upcoming.map((inst) => {
              const topic = topicMap.get(inst.topicId);
              const sub = topic ? subjectMap.get(topic.subjectId) : undefined;
              return (
                <div key={inst.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <Link to={topic ? `/topics/${topic.id}` : '/academics'} className="text-sm font-semibold text-[var(--text)] hover:underline">
                      {topic?.title ?? 'Topic'}
                    </Link>
                    <p className="mt-0.5 text-xs text-[var(--muted)]">
                      {formatDateDisplay(inst.scheduledDate)} ({inst.scheduledDate})
                      {sub ? ` · ${sub.name}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRescheduleTarget(inst);
                      setRescheduleDate(inst.scheduledDate);
                    }}
                    className={btnSecondary}
                  >
                    Move date
                  </button>
                </div>
              );
            })}
          </div>
        ))}

      {tab === 'schedules' &&
        (schedules.length === 0 ? (
          <EmptyState title="No topic schedules enrolled" description="Enroll a topic to inspect its interval, ease factor, and streak." />
        ) : (
          <div className={`${panelCls} divide-y divide-[var(--border)]`}>
            {schedules.map((sch) => {
              const topic = topicMap.get(sch.topicId);
              const cfg = configs.find((c) => c.id === sch.configurationId);
              return (
                <div key={sch.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <Link to={`/topics/${sch.topicId}`} className="text-sm font-semibold text-[var(--text)] hover:underline">
                      {topic?.title ?? 'Topic'}
                    </Link>
                    <p className="mt-0.5 text-xs font-mono tabular-nums text-[var(--muted)]">
                      Interval {sch.currentInterval}d · EF {sch.easeFactor.toFixed(2)} · Streak{' '}
                      {sch.consecutiveSuccessfulReviews} · Next {sch.nextRevisionDate} · {sch.status}
                      {cfg ? ` · ${cfg.name}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        db.revisionSchedules.update(sch.id, {
                          status: sch.status === 'active' ? 'paused' : 'active',
                          updatedAt: nowISO(),
                        })
                      }
                      className={btnSecondary}
                    >
                      {sch.status === 'active' ? 'Pause' : 'Resume'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ))}

      {tab === 'history' &&
        (results.length === 0 ? (
          <EmptyState title="No revision history yet" description="Completed revisions and recall ratings are logged permanently here." />
        ) : (
          <div className={`${panelCls} divide-y divide-[var(--border)]`}>
            {results.map((res) => {
              const topic = topicMap.get(res.topicId);
              return (
                <div key={res.id} className="p-4">
                  <p className="text-sm font-semibold text-[var(--text)]">{topic?.title ?? 'Topic'}</p>
                  <p className="mt-0.5 text-xs text-[var(--muted)]">
                    Rated <strong className="text-[var(--text)] capitalize">{res.recallRating}</strong>
                    {' · '}{new Date(res.completedAt).toLocaleString()}
                    {res.durationSeconds > 0 ? ` · ${Math.round(res.durationSeconds / 60)}m` : ''}
                  </p>
                  {res.notes && <p className="mt-1 text-xs text-[var(--muted)]">{res.notes}</p>}
                </div>
              );
            })}
          </div>
        ))}

      {tab === 'config' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className={`${panelCls} p-5 space-y-3`}>
            <h2 className="text-sm font-semibold text-[var(--text)]">Saved presets</h2>
            <ul className="divide-y divide-[var(--border)]">
              {configs.map((c) => (
                <li key={c.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--text)]">
                      {c.name} {c.isDefault ? '· Default' : ''}
                    </p>
                    <p className="text-xs font-mono tabular-nums text-[var(--muted)]">
                      {c.schedulingMethod} · init {c.initialInterval}d · [{c.intervalSettings.join(', ')}] · EF {c.easeMultiplier}
                    </p>
                  </div>
                  {!c.isDefault && (
                    <button type="button" onClick={() => setAsDefaultPreset(c.id)} className={btnSecondary}>
                      Make default
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <form onSubmit={handleCreatePreset} className={`${panelCls} p-5 space-y-3.5`}>
            <h2 className="text-sm font-semibold text-[var(--text)]">Create new revision preset</h2>
            <ErrorBanner message={cfgError} />
            <div>
              <label className={labelCls}>Preset name</label>
              <input value={cfgName} onChange={(e) => setCfgName(e.target.value)} placeholder="e.g., Intensive Pre-Exam" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Scheduling method</label>
              <select value={cfgMethod} onChange={(e) => setCfgMethod(e.target.value as typeof cfgMethod)} className={inputCls}>
                <option value="adaptive_sm2">Adaptive SM-2</option>
                <option value="fixed_intervals">Fixed interval sequence</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Initial interval (days)</label>
                <input type="number" min={1} max={90} value={cfgInitial} onChange={(e) => setCfgInitial(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
              </div>
              <div>
                <label className={labelCls}>Ease multiplier</label>
                <input type="number" step="0.1" min={1.3} max={3.2} value={cfgEase} onChange={(e) => setCfgEase(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
              </div>
            </div>
            <div>
              <label className={labelCls}>Intervals (comma-separated days)</label>
              <input value={cfgIntervals} onChange={(e) => setCfgIntervals(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
            </div>
            <div className="flex justify-end">
              <button type="submit" className={btnPrimary}>Add preset</button>
            </div>
          </form>
        </div>
      )}

      {/* Enroll Modal */}
      <Modal open={enrollOpen} title="Enroll topic in revision" onClose={() => setEnrollOpen(false)}>
        {topics.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">Create a subject and topic first under My subjects.</p>
        ) : (
          <form onSubmit={handleEnroll} className="space-y-3.5">
            <div>
              <label className={labelCls}>Topic</label>
              <select required value={enrollTopicId} onChange={(e) => setEnrollTopicId(e.target.value)} className={inputCls}>
                <option value="">Select topic</option>
                {topics.map((t) => {
                  const s = subjectMap.get(t.subjectId);
                  return (
                    <option key={t.id} value={t.id}>
                      {s ? `${s.name} — ` : ''}{t.title}{enrolledTopicIds.has(t.id) ? ' (enrolled)' : ''}
                    </option>
                  );
                })}
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>First revision date</label>
                <input type="date" required value={enrollDate} onChange={(e) => setEnrollDate(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Preset</label>
                <select value={enrollConfigId} onChange={(e) => setEnrollConfigId(e.target.value)} className={inputCls}>
                  {configs.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="pt-2 flex justify-end gap-2">
              <button type="button" onClick={() => setEnrollOpen(false)} className={btnSecondary}>Cancel</button>
              <button type="submit" className={btnPrimary}>Enroll</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Complete Revision Modal */}
      <Modal
        open={!!reviewTarget}
        title={reviewTarget ? `Record recall — ${topicMap.get(reviewTarget.topicId)?.title ?? 'Topic'}` : 'Record recall'}
        description="Your rating schedules the next revision instance and keeps an immutable result log."
        onClose={() => setReviewTarget(null)}
      >
        {reviewTarget && (
          <div className="space-y-4">
            <div className="max-w-[180px]">
              <label className={labelCls}>Duration (minutes)</label>
              <input type="number" min={0} value={reviewMinutes} onChange={(e) => setReviewMinutes(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
            </div>
            <div>
              <label className={labelCls}>Notes (optional)</label>
              <textarea rows={2} value={reviewNotes} onChange={(e) => setReviewNotes(e.target.value)} className={inputCls} />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
              {RATINGS.map((r) => (
                <button
                  key={r.value}
                  type="button"
                  onClick={() => handleCompleteWithRating(r.value)}
                  className={`flex flex-col items-center justify-center py-2.5 px-3 rounded-lg border text-sm font-medium transition-colors ${
                    r.value === 'again'
                      ? 'border-[var(--border)] text-[var(--danger)] hover:bg-[var(--danger-soft)]'
                      : r.value === 'good'
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-white hover:bg-[var(--accent-strong)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  <span>{r.label}</span>
                  {reviewSchedule && (
                    <span className={`text-[11px] font-mono tabular-nums mt-0.5 ${r.value === 'good' ? 'text-white/85' : 'text-[var(--muted)]'}`}>
                      {nextRevisionPreviewLabel(reviewSchedule, reviewConfig, r.value)}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </Modal>

      {/* Reschedule Modal */}
      <Modal
        open={!!rescheduleTarget}
        title="Reschedule revision"
        description="The current instance is preserved as rescheduled in your history."
        onClose={() => setRescheduleTarget(null)}
        maxWidth="max-w-sm"
      >
        <form onSubmit={handleReschedule} className="space-y-3.5">
          <div>
            <label className={labelCls}>New date</label>
            <input type="date" required value={rescheduleDate} onChange={(e) => setRescheduleDate(e.target.value)} className={inputCls} />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setRescheduleTarget(null)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Move revision</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

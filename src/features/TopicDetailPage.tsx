import { FormEvent, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Link2, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { db } from '../core/db';
import {
  createDefaultTopicProgress,
  getDimensionLabel,
  PROGRESS_DIMENSIONS,
} from '../core/domain/progress';
import {
  formatDateDisplay,
  formatDurationShort,
  formatRelativeTime,
  generateId,
  localDateKey,
  nowISO,
} from '../core/domain/time';
import {
  createTopicWithProgress,
  enrollTopicInRevision,
  resolveProgressSuggestion,
  saveStudySessionWithSegments,
  updateTopicProgressDimension,
} from '../core/services/studyActions';
import type { ActivityType, Priority, TopicResource } from '../core/types';
import {
  btnDanger,
  btnPrimary,
  btnSecondary,
  ConfirmDialog,
  EmptyState,
  inputCls,
  labelCls,
  Modal,
  PageHeader,
  panelCls,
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

export function TopicDetailPage() {
  const { topicId = '' } = useParams();
  const navigate = useNavigate();

  const topic = useLiveQuery(() => db.topics.get(topicId), [topicId]);
  const subject = useLiveQuery(
    () => (topic ? db.subjects.get(topic.subjectId) : undefined),
    [topic?.subjectId]
  );
  const units =
    useLiveQuery(
      () => (topic ? db.academicUnits.where('subjectId').equals(topic.subjectId).toArray() : []),
      [topic?.subjectId]
    ) ?? [];
  const progress =
    useLiveQuery(() => db.topicProgress.where('topicId').equals(topicId).first(), [topicId]) ??
    createDefaultTopicProgress(topicId);
  const history =
    useLiveQuery(
      () => db.progressHistory.where('topicId').equals(topicId).reverse().sortBy('changedAt'),
      [topicId]
    ) ?? [];
  const suggestions =
    useLiveQuery(
      () =>
        db.progressSuggestions
          .where('topicId')
          .equals(topicId)
          .filter((s) => s.status === 'pending')
          .toArray(),
      [topicId]
    ) ?? [];
  const subtopics =
    useLiveQuery(() => db.topics.where('parentTopicId').equals(topicId).toArray(), [topicId]) ?? [];
  const schedule = useLiveQuery(
    () => db.revisionSchedules.where('topicId').equals(topicId).first(),
    [topicId]
  );
  const segments =
    useLiveQuery(() => db.studySessionSegments.where('topicId').equals(topicId).toArray(), [topicId]) ?? [];
  const links =
    useLiveQuery(() => db.topicResources.where('topicId').equals(topicId).toArray(), [topicId]) ?? [];
  const allResources = useLiveQuery(() => db.resources.toArray(), []) ?? [];
  const attempts = useLiveQuery(() => db.questionAttempts.toArray(), []) ?? [];
  const questions =
    useLiveQuery(() => db.questions.where('topicId').equals(topicId).toArray(), [topicId]) ?? [];
  const topicNotes =
    useLiveQuery(() => db.notes.where('topicId').equals(topicId).toArray(), [topicId]) ?? [];
  const topicTasks =
    useLiveQuery(() => db.tasks.where('topicId').equals(topicId).toArray(), [topicId]) ?? [];
  const topicCards =
    useLiveQuery(() => db.flashcards.where('topicId').equals(topicId).toArray(), [topicId]) ?? [];

  const [newSubtopic, setNewSubtopic] = useState('');
  const [notesDraft, setNotesDraft] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  // Edit topic metadata modal
  const [editOpen, setEditOpen] = useState(false);
  const [eTitle, setETitle] = useState('');
  const [eUnitId, setEUnitId] = useState('');
  const [eDesc, setEDesc] = useState('');
  const [eObj, setEObj] = useState('');
  const [ePriority, setEPriority] = useState<Priority>('normal');
  const [eEstMins, setEEstMins] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Quick action modals scoped to this topic
  const [logOpen, setLogOpen] = useState(false);
  const [logActivity, setLogActivity] = useState<ActivityType>('Reading');
  const [logMins, setLogMins] = useState('30');
  const [logOutcome, setLogOutcome] = useState('');

  const [linkResOpen, setLinkResOpen] = useState(false);
  const [linkResId, setLinkResId] = useState('');
  const [linkRelType, setLinkRelType] = useState<TopicResource['relationshipType']>('primary');
  const [linkNotes, setLinkNotes] = useState('');

  const [quickOpen, setQuickOpen] = useState<'note' | 'card' | 'task' | 'question' | null>(null);
  const [qTitle, setQTitle] = useState('');
  const [qBody, setQBody] = useState('');
  const [qDue, setQDue] = useState(() => localDateKey());

  if (!topic) {
    return (
      <EmptyState
        title="Topic not found"
        description="This topic may have been deleted."
        action={<Link to="/academics" className={btnPrimary}>Back to subjects</Link>}
      />
    );
  }

  const totalTopicSeconds = segments.reduce((sum, s) => sum + s.durationSeconds, 0);
  const qIds = new Set(questions.map((q) => q.id));
  const topicAttempts = attempts
    .filter((a) => qIds.has(a.questionId))
    .sort((a, b) => b.attemptedAt.localeCompare(a.attemptedAt));
  const correctAttempts = topicAttempts.filter((a) => a.correctness === 'correct').length;

  const openEditTopic = () => {
    setETitle(topic.title);
    setEUnitId(topic.academicUnitId ?? '');
    setEDesc(topic.description);
    setEObj(topic.learningObjectives);
    setEPriority(topic.priority);
    setEEstMins(
      topic.estimatedDurationSeconds ? String(Math.round(topic.estimatedDurationSeconds / 60)) : ''
    );
    setEditOpen(true);
  };

  const handleSaveTopicMeta = async (e: FormEvent) => {
    e.preventDefault();
    if (!eTitle.trim()) return;
    const mins = Number(eEstMins);
    await db.topics.update(topic.id, {
      title: eTitle.trim(),
      academicUnitId: eUnitId || undefined,
      description: eDesc.trim(),
      learningObjectives: eObj.trim(),
      priority: ePriority,
      estimatedDurationSeconds: Number.isFinite(mins) && mins > 0 ? Math.round(mins * 60) : undefined,
      updatedAt: nowISO(),
    });
    setEditOpen(false);
    setNotice('Topic details updated.');
  };

  const handleAddSubtopic = async (e: FormEvent) => {
    e.preventDefault();
    if (!newSubtopic.trim()) return;
    await createTopicWithProgress({
      subjectId: topic.subjectId,
      academicUnitId: topic.academicUnitId,
      parentTopicId: topic.id,
      title: newSubtopic.trim(),
      sortOrder: subtopics.length,
    });
    setNewSubtopic('');
  };

  const handleLogQuickSession = async (e: FormEvent) => {
    e.preventDefault();
    const mins = Math.max(1, Number(logMins) || 30);
    const end = new Date();
    const start = new Date(end.getTime() - mins * 60 * 1000);
    await saveStudySessionWithSegments(
      {
        title: `${topic.title} — ${logActivity}`,
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        durationSeconds: mins * 60,
        recordingMethod: 'Manual',
        status: 'completed',
        notes: logOutcome.trim(),
      },
      [
        {
          subjectId: topic.subjectId,
          topicId: topic.id,
          activityType: logActivity,
          startTime: start.toISOString(),
          endTime: end.toISOString(),
          durationSeconds: mins * 60,
          notes: '',
          outcome: logOutcome.trim(),
        },
      ]
    );
    setLogOutcome('');
    setLogOpen(false);
    setNotice(`Logged ${mins}m ${logActivity.toLowerCase()} session.`);
  };

  const handleLinkResource = async (e: FormEvent) => {
    e.preventDefault();
    if (!linkResId) return;
    const exists = links.some((l) => l.resourceId === linkResId);
    if (!exists) {
      await db.topicResources.add({
        id: generateId(),
        topicId: topic.id,
        resourceId: linkResId,
        relationshipType: linkRelType,
        notes: linkNotes.trim(),
        createdAt: nowISO(),
      });
    }
    setLinkNotes('');
    setLinkResOpen(false);
    setNotice('Resource linked to topic.');
  };

  const handleQuickCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!quickOpen || !qTitle.trim()) return;
    const now = nowISO();
    if (quickOpen === 'note') {
      await db.notes.add({
        id: generateId(),
        title: qTitle.trim(),
        content: qBody.trim(),
        noteType: 'General',
        subjectId: topic.subjectId,
        topicId: topic.id,
        tags: [],
        isFavourite: false,
        createdAt: now,
        updatedAt: now,
      });
    } else if (quickOpen === 'card') {
      await db.flashcards.add({
        id: generateId(),
        front: qTitle.trim(),
        back: qBody.trim(),
        subjectId: topic.subjectId,
        topicId: topic.id,
        tags: [],
        difficulty: topic.priority,
        currentGapDays: 0,
        createdAt: now,
        updatedAt: now,
      });
    } else if (quickOpen === 'task') {
      await db.tasks.add({
        id: generateId(),
        title: qTitle.trim(),
        description: qBody.trim(),
        taskType: 'StudyBlock',
        subjectId: topic.subjectId,
        topicId: topic.id,
        dueDate: qDue || localDateKey(),
        priority: topic.priority,
        status: 'NotStarted',
        notes: '',
        createdAt: now,
        updatedAt: now,
      });
    } else if (quickOpen === 'question') {
      await db.questions.add({
        id: generateId(),
        subjectId: topic.subjectId,
        topicId: topic.id,
        questionType: 'ShortAnswer',
        questionText: qTitle.trim(),
        expectedAnswer: qBody.trim() || undefined,
        difficulty: topic.priority,
        tags: [],
        createdAt: now,
        updatedAt: now,
      });
    }
    setQTitle('');
    setQBody('');
    setQuickOpen(null);
    setNotice('Item added to topic workspace.');
  };

  return (
    <div className="space-y-6">
      <Link
        to={subject ? `/academics/${subject.id}` : '/academics'}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--muted)] hover:text-[var(--text)]"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        {subject ? subject.name : 'Subjects'}
      </Link>

      <PageHeader
        title={topic.title}
        subtitle={`${topic.priority} priority${topic.estimatedDurationSeconds ? ` · est. ${Math.round(topic.estimatedDurationSeconds / 60)}m` : ''} · Logged: ${formatDurationShort(totalTopicSeconds)} · ${topicAttempts.length} attempts${topicAttempts.length ? ` (${Math.round((correctAttempts / topicAttempts.length) * 100)}% correct)` : ''}`}
        actions={
          <>
            <button type="button" onClick={openEditTopic} className={btnSecondary}>
              <Pencil className="w-3.5 h-3.5" />
              Edit details
            </button>
            <button type="button" onClick={() => setLogOpen(true)} className={btnSecondary}>
              <Plus className="w-3.5 h-3.5" />
              Log session
            </button>
            <button
              type="button"
              onClick={() => enrollTopicInRevision(topic.id, localDateKey())}
              className={btnPrimary}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {schedule ? `Next review: ${formatDateDisplay(schedule.nextRevisionDate)}` : 'Schedule revision'}
            </button>
          </>
        }
      />

      {notice && (
        <div role="status" className="rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)] px-4 py-2.5 text-sm">
          {notice}
        </div>
      )}

      {(topic.description || topic.learningObjectives) && (
        <div className={`${panelCls} p-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-sm`}>
          {topic.description && (
            <div>
              <p className="text-xs font-semibold text-[var(--muted)] mb-1">Description</p>
              <p className="text-[var(--text)] whitespace-pre-wrap">{topic.description}</p>
            </div>
          )}
          {topic.learningObjectives && (
            <div>
              <p className="text-xs font-semibold text-[var(--muted)] mb-1">Learning objectives</p>
              <p className="text-[var(--text)] whitespace-pre-wrap">{topic.learningObjectives}</p>
            </div>
          )}
        </div>
      )}

      {/* Quick create bar scoped to this topic */}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => { setQTitle(''); setQBody(''); setQuickOpen('note'); }} className={btnSecondary}>
          <Plus className="w-3.5 h-3.5" /> Add note ({topicNotes.length})
        </button>
        <button type="button" onClick={() => { setQTitle(''); setQBody(''); setQuickOpen('card'); }} className={btnSecondary}>
          <Plus className="w-3.5 h-3.5" /> Add flashcard ({topicCards.length})
        </button>
        <button type="button" onClick={() => { setQTitle(''); setQBody(''); setQuickOpen('question'); }} className={btnSecondary}>
          <Plus className="w-3.5 h-3.5" /> Add question ({questions.length})
        </button>
        <button type="button" onClick={() => { setQTitle(''); setQBody(''); setQuickOpen('task'); }} className={btnSecondary}>
          <Plus className="w-3.5 h-3.5" /> Add task ({topicTasks.length})
        </button>
        <button
          type="button"
          onClick={() => {
            setLinkResId(allResources[0]?.id ?? '');
            setLinkResOpen(true);
          }}
          className={btnSecondary}
        >
          <Link2 className="w-3.5 h-3.5" /> Link resource ({links.length})
        </button>
      </div>

      {suggestions.length > 0 && (
        <section className={`${panelCls} p-4 space-y-2`}>
          <h2 className="text-xs font-semibold text-[var(--text)]">Pending progress suggestions</h2>
          {suggestions.map((sug) => (
            <div key={sug.id} className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border)]">
              <p className="text-xs text-[var(--muted)]">
                Set <strong className="text-[var(--text)]">{sug.dimension}</strong> to{' '}
                <strong className="text-[var(--text)]">{getDimensionLabel(sug.dimension, sug.suggestedValue)}</strong> — {sug.reason}
              </p>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => resolveProgressSuggestion(sug.id, 'accepted')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-[var(--accent)] text-white"
                >
                  <Check className="w-3 h-3" /> Accept
                </button>
                <button
                  type="button"
                  onClick={() => resolveProgressSuggestion(sug.id, 'dismissed')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-[var(--border)] text-[var(--muted)]"
                >
                  <X className="w-3 h-3" /> Dismiss
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* 5 independent progress dimensions */}
      <section className={`${panelCls} p-5`}>
        <h2 className="text-sm font-semibold text-[var(--text)] mb-4">
          5 independent progress dimensions
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {PROGRESS_DIMENSIONS.map((dim) => (
            <div key={dim.key}>
              <label className={labelCls}>{dim.label}</label>
              <select
                value={progress[dim.field]}
                onChange={(e) => updateTopicProgressDimension(topic.id, dim.key, e.target.value, 'manual')}
                className={inputCls}
              >
                {dim.levels.map((lvl) => (
                  <option key={lvl.value} value={lvl.value}>
                    {lvl.label}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>

        <div className="mt-5 pt-4 border-t border-[var(--border)] grid grid-cols-2 sm:grid-cols-4 gap-3">
          {(['difficulty', 'confidence'] as const).map((field) => (
            <div key={field}>
              <label className={labelCls}>{field === 'difficulty' ? 'Difficulty' : 'Confidence'}</label>
              <select
                value={topic[field] ?? 0}
                onChange={(e) =>
                  db.topics.update(topic.id, {
                    [field]: Number(e.target.value),
                    updatedAt: nowISO(),
                  })
                }
                className={inputCls}
              >
                <option value={0}>Not rated</option>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>{n} of 5</option>
                ))}
              </select>
            </div>
          ))}
          {schedule && (
            <>
              <div>
                <p className={labelCls}>Revision interval</p>
                <p className="py-2 text-sm font-mono tabular-nums text-[var(--text)]">
                  {schedule.currentInterval}d · EF {schedule.easeFactor.toFixed(2)}
                </p>
              </div>
              <div>
                <p className={labelCls}>Schedule status</p>
                <button
                  type="button"
                  onClick={() =>
                    db.revisionSchedules.update(schedule.id, {
                      status: schedule.status === 'active' ? 'paused' : 'active',
                      updatedAt: nowISO(),
                    })
                  }
                  className="py-1.5 px-3 text-xs font-medium rounded-lg border border-[var(--border)] text-[var(--text)] hover:bg-[var(--surface-subtle)] capitalize"
                >
                  {schedule.status} (toggle)
                </button>
              </div>
            </>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
          <section className={`${panelCls} p-5`}>
            <h2 className="text-sm font-semibold text-[var(--text)] mb-3">
              Subtopics ({subtopics.length})
            </h2>
            <form onSubmit={handleAddSubtopic} className="flex gap-2 mb-3">
              <input
                value={newSubtopic}
                onChange={(e) => setNewSubtopic(e.target.value)}
                placeholder="Add a subtopic..."
                className={`${inputCls} flex-1`}
              />
              <button type="submit" className={btnPrimary}>
                <Plus className="w-4 h-4" />
                Add
              </button>
            </form>
            {subtopics.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">No subtopics yet.</p>
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {subtopics.map((st) => (
                  <li key={st.id} className="py-2 flex items-center justify-between gap-2">
                    <Link
                      to={`/topics/${st.id}`}
                      className="text-sm font-medium text-[var(--text)] hover:text-[var(--accent-text)]"
                    >
                      {st.title}
                    </Link>
                    <span className="text-xs text-[var(--muted)]">{st.priority}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={`${panelCls} p-5`}>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-semibold text-[var(--text)]">Topic scratchpad notes</h2>
              {notesDraft !== null && (
                <button
                  type="button"
                  onClick={async () => {
                    await db.topics.update(topic.id, { notes: notesDraft, updatedAt: nowISO() });
                    setNotesDraft(null);
                    setNotice('Topic notes saved.');
                  }}
                  className="text-xs font-medium text-[var(--accent-text)] hover:underline"
                >
                  Save notes
                </button>
              )}
            </div>
            <textarea
              rows={5}
              value={notesDraft ?? topic.notes ?? ''}
              onChange={(e) => setNotesDraft(e.target.value)}
              placeholder="Write key formulas, misconceptions, or exam tips for this topic..."
              className={inputCls}
            />
          </section>

          <section className={`${panelCls} p-5`}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-[var(--text)]">
                Study segments ({segments.length})
              </h2>
              <button type="button" onClick={() => setLogOpen(true)} className="text-xs text-[var(--accent-text)] hover:underline">
                Log session
              </button>
            </div>
            {segments.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">No study sessions logged on this topic yet.</p>
            ) : (
              <ul className="divide-y divide-[var(--border)] max-h-60 overflow-y-auto">
                {[...segments]
                  .sort((a, b) => b.startTime.localeCompare(a.startTime))
                  .map((seg) => (
                    <li key={seg.id} className="py-2 flex items-start justify-between gap-3 text-xs">
                      <div>
                        <p className="font-medium text-[var(--text)]">{seg.activityType}</p>
                        <p className="text-[var(--muted)]">
                          {new Date(seg.startTime).toLocaleDateString()}
                          {seg.outcome ? ` · ${seg.outcome}` : ''}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums text-[var(--text)] shrink-0">
                        {formatDurationShort(seg.durationSeconds)}
                      </span>
                    </li>
                  ))}
              </ul>
            )}
          </section>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <section className={`${panelCls} p-5`}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-[var(--text)]">
                Linked resources ({links.length})
              </h2>
              <button
                type="button"
                onClick={() => {
                  setLinkResId(allResources[0]?.id ?? '');
                  setLinkResOpen(true);
                }}
                className="text-xs font-medium text-[var(--accent-text)] hover:underline"
              >
                Link
              </button>
            </div>
            {links.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">No resources attached yet.</p>
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {links.map((lk) => {
                  const r = allResources.find((res) => res.id === lk.resourceId);
                  return (
                    <li key={lk.id} className="py-2 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--text)] truncate">
                          {r?.title ?? 'Resource'}
                        </p>
                        <p className="text-xs text-[var(--muted)]">
                          {r?.resourceType ?? ''} · {lk.relationshipType}
                          {lk.notes ? ` · ${lk.notes}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => db.topicResources.delete(lk.id)}
                        aria-label="Unlink resource"
                        className="p-1 text-[var(--muted)] hover:text-[var(--danger)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className={`${panelCls} p-5`}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-[var(--text)]">
                Practice attempts ({topicAttempts.length})
              </h2>
              <Link to="/practice" className="text-xs text-[var(--accent-text)] hover:underline">
                Question bank
              </Link>
            </div>
            {topicAttempts.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">No practice attempts on this topic yet.</p>
            ) : (
              <ul className="divide-y divide-[var(--border)] max-h-56 overflow-y-auto">
                {topicAttempts.slice(0, 10).map((att) => {
                  const q = questions.find((x) => x.id === att.questionId);
                  return (
                    <li key={att.id} className="py-2 text-xs">
                      <p className="text-[var(--text)] truncate">{q?.questionText ?? 'Question'}</p>
                      <p
                        className={`mt-0.5 ${
                          att.correctness === 'correct'
                            ? 'text-[var(--success)]'
                            : att.correctness === 'incorrect'
                            ? 'text-[var(--danger)]'
                            : 'text-[var(--muted)]'
                        }`}
                      >
                        {att.correctness}
                        {att.errorCategory ? ` · ${att.errorCategory}` : ''} ·{' '}
                        {formatRelativeTime(att.attemptedAt)}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className={`${panelCls} p-5`}>
            <h2 className="text-sm font-semibold text-[var(--text)] mb-3">Progress history</h2>
            {history.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">
                Changes you make to the 5 dimensions will be recorded here.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border)] max-h-72 overflow-y-auto">
                {history.map((h) => (
                  <li key={h.id} className="py-2.5 text-xs">
                    <p className="text-[var(--text)]">
                      <span className="font-medium capitalize">{h.dimension}</span>:{' '}
                      {getDimensionLabel(h.dimension, h.previousValue)} →{' '}
                      <strong>{getDimensionLabel(h.dimension, h.newValue)}</strong>
                    </p>
                    <p className="mt-0.5 text-[var(--muted)] font-mono tabular-nums">
                      {formatRelativeTime(h.changedAt)} · {h.sourceType.replace('_', ' ')}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* Edit Topic Metadata Modal */}
      <Modal open={editOpen} title="Edit topic details" onClose={() => setEditOpen(false)} maxWidth="max-w-xl">
        <form onSubmit={handleSaveTopicMeta} className="space-y-3.5">
          <div>
            <label className={labelCls}>Title</label>
            <input required value={eTitle} onChange={(e) => setETitle(e.target.value)} className={inputCls} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Unit</label>
              <select value={eUnitId} onChange={(e) => setEUnitId(e.target.value)} className={inputCls}>
                <option value="">Unassigned</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>{u.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Priority</label>
              <select value={ePriority} onChange={(e) => setEPriority(e.target.value as Priority)} className={inputCls}>
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Est. minutes</label>
              <input
                type="number"
                min={0}
                value={eEstMins}
                onChange={(e) => setEEstMins(e.target.value)}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>
          </div>
          <div>
            <label className={labelCls}>Description</label>
            <textarea rows={2} value={eDesc} onChange={(e) => setEDesc(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Learning objectives</label>
            <textarea rows={2} value={eObj} onChange={(e) => setEObj(e.target.value)} className={inputCls} />
          </div>
          <div className="pt-3 border-t border-[var(--border)] flex justify-between gap-2">
            <button type="button" onClick={() => setConfirmDelete(true)} className={btnDanger}>
              Delete topic
            </button>
            <div className="flex gap-2">
              <button type="button" onClick={() => setEditOpen(false)} className={btnSecondary}>Cancel</button>
              <button type="submit" className={btnPrimary}>Save details</button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Quick Log Study Session Modal */}
      <Modal open={logOpen} title={`Log session — ${topic.title}`} onClose={() => setLogOpen(false)} maxWidth="max-w-md">
        <form onSubmit={handleLogQuickSession} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Activity</label>
              <select value={logActivity} onChange={(e) => setLogActivity(e.target.value as ActivityType)} className={inputCls}>
                {ACTIVITIES.map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Minutes</label>
              <input
                type="number"
                min={1}
                required
                value={logMins}
                onChange={(e) => setLogMins(e.target.value)}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>
          </div>
          <div>
            <label className={labelCls}>Outcome / notes</label>
            <input value={logOutcome} onChange={(e) => setLogOutcome(e.target.value)} placeholder="e.g., Finished chapter exercises" className={inputCls} />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setLogOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Log session</button>
          </div>
        </form>
      </Modal>

      {/* Link Resource Modal */}
      <Modal open={linkResOpen} title="Link resource to topic" onClose={() => setLinkResOpen(false)} maxWidth="max-w-md">
        {allResources.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">Add resources in the Resources page first.</p>
        ) : (
          <form onSubmit={handleLinkResource} className="space-y-3.5">
            <div>
              <label className={labelCls}>Resource</label>
              <select required value={linkResId} onChange={(e) => setLinkResId(e.target.value)} className={inputCls}>
                {allResources.map((r) => (
                  <option key={r.id} value={r.id}>{r.title} ({r.resourceType})</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Relationship</label>
              <select
                value={linkRelType}
                onChange={(e) => setLinkRelType(e.target.value as TopicResource['relationshipType'])}
                className={inputCls}
              >
                <option value="primary">Primary</option>
                <option value="supplementary">Supplementary</option>
                <option value="reference">Reference</option>
                <option value="practice">Practice</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Notes (e.g., chapters 3–4, timestamps)</label>
              <input value={linkNotes} onChange={(e) => setLinkNotes(e.target.value)} className={inputCls} />
            </div>
            <div className="pt-2 flex justify-end gap-2">
              <button type="button" onClick={() => setLinkResOpen(false)} className={btnSecondary}>Cancel</button>
              <button type="submit" className={btnPrimary}>Link resource</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Quick Create Note/Card/Task/Question Modal */}
      <Modal
        open={quickOpen !== null}
        title={
          quickOpen === 'note'
            ? 'Add topic note'
            : quickOpen === 'card'
            ? 'Add topic flashcard'
            : quickOpen === 'question'
            ? 'Add topic question'
            : 'Add topic task'
        }
        onClose={() => setQuickOpen(null)}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleQuickCreate} className="space-y-3.5">
          <div>
            <label className={labelCls}>
              {quickOpen === 'card' ? 'Front' : quickOpen === 'question' ? 'Question' : 'Title'}
            </label>
            <input required autoFocus value={qTitle} onChange={(e) => setQTitle(e.target.value)} className={inputCls} />
          </div>
          {quickOpen === 'task' && (
            <div>
              <label className={labelCls}>Due date</label>
              <input type="date" value={qDue} onChange={(e) => setQDue(e.target.value)} className={inputCls} />
            </div>
          )}
          <div>
            <label className={labelCls}>
              {quickOpen === 'card' ? 'Back (answer)' : quickOpen === 'question' ? 'Expected answer' : 'Details'}
            </label>
            <textarea rows={3} value={qBody} onChange={(e) => setQBody(e.target.value)} className={inputCls} />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setQuickOpen(null)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Save</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete topic?"
        message={`Delete “${topic.title}” from this subject?`}
        onConfirm={async () => {
          await db.topics.delete(topic.id);
          navigate(subject ? `/academics/${subject.id}` : '/academics');
        }}
        onClose={() => setConfirmDelete(false)}
      />
    </div>
  );
}

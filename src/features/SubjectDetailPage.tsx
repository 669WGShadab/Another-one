import { FormEvent, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Archive,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { db } from '../core/db';
import { getDimensionLabel, PROGRESS_DIMENSIONS, summarizeProgress } from '../core/domain/progress';
import { formatDateDisplay, formatDurationShort, generateId, nowISO } from '../core/domain/time';
import { createTopicWithProgress, updateTopicProgressDimension } from '../core/services/studyActions';
import type { AcademicUnit, Priority } from '../core/types';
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
  ProgressBar,
  TabBar,
} from '../shared/ui';

type SubjectTab = 'structure' | 'progress' | 'resources' | 'notes' | 'activity';

const COLORS = ['#5b4bd6', '#0f766e', '#1d4ed8', '#b45309', '#be123c', '#334155'];

export function SubjectDetailPage() {
  const { subjectId = '' } = useParams();
  const navigate = useNavigate();

  const subject = useLiveQuery(() => db.subjects.get(subjectId), [subjectId]);
  const years = useLiveQuery(() => db.academicYears.toArray(), []) ?? [];
  const units =
    useLiveQuery(
      () => db.academicUnits.where('subjectId').equals(subjectId).sortBy('sortOrder'),
      [subjectId]
    ) ?? [];
  const topics =
    useLiveQuery(
      () => db.topics.where('subjectId').equals(subjectId).sortBy('sortOrder'),
      [subjectId]
    ) ?? [];
  const progressRows = useLiveQuery(() => db.topicProgress.toArray(), []) ?? [];
  const notes =
    useLiveQuery(() => db.notes.where('subjectId').equals(subjectId).toArray(), [subjectId]) ?? [];
  const tasks =
    useLiveQuery(() => db.tasks.where('subjectId').equals(subjectId).toArray(), [subjectId]) ?? [];
  const questions =
    useLiveQuery(() => db.questions.where('subjectId').equals(subjectId).toArray(), [subjectId]) ?? [];
  const segments =
    useLiveQuery(
      () => db.studySessionSegments.where('subjectId').equals(subjectId).toArray(),
      [subjectId]
    ) ?? [];
  const topicResources = useLiveQuery(() => db.topicResources.toArray(), []) ?? [];
  const resources = useLiveQuery(() => db.resources.toArray(), []) ?? [];

  const [tab, setTab] = useState<SubjectTab>('structure');
  const [filterDim, setFilterDim] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | Priority>('all');
  const [search, setSearch] = useState('');
  const [collapsedUnits, setCollapsedUnits] = useState<Set<string>>(new Set());

  // Edit subject modal
  const [editSubOpen, setEditSubOpen] = useState(false);
  const [subName, setSubName] = useState('');
  const [subShort, setSubShort] = useState('');
  const [subDesc, setSubDesc] = useState('');
  const [subColor, setSubColor] = useState(COLORS[0]);
  const [subYearId, setSubYearId] = useState('');
  const [confirmDeleteSub, setConfirmDeleteSub] = useState(false);

  // Unit modal (create/edit)
  const [unitModalOpen, setUnitModalOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState<AcademicUnit | null>(null);
  const [unitTitle, setUnitTitle] = useState('');
  const [unitDesc, setUnitDesc] = useState('');
  const [deleteUnitTarget, setDeleteUnitTarget] = useState<AcademicUnit | null>(null);

  // Quick topic add
  const [newTopicTitle, setNewTopicTitle] = useState('');
  const [newTopicUnitId, setNewTopicUnitId] = useState('');

  // Detailed topic modal
  const [topicModalOpen, setTopicModalOpen] = useState(false);
  const [tTitle, setTTitle] = useState('');
  const [tUnitId, setTUnitId] = useState('');
  const [tDesc, setTDesc] = useState('');
  const [tObjectives, setTObjectives] = useState('');
  const [tPriority, setTPriority] = useState<Priority>('normal');
  const [tEstMins, setTEstMins] = useState('');

  const progressByTopic = useMemo(
    () => new Map(progressRows.map((p) => [p.topicId, p])),
    [progressRows]
  );

  const activeTopics = topics.filter((t) => t.status === 'active');
  const topLevelTopics = activeTopics.filter((t) => !t.parentTopicId);
  const summary = summarizeProgress(
    activeTopics.map((t) => t.id),
    progressByTopic
  );

  const totalSubjectSeconds = useMemo(
    () => segments.reduce((sum, s) => sum + s.durationSeconds, 0),
    [segments]
  );

  const openTasks = useMemo(
    () => tasks.filter((t) => t.status !== 'Completed' && t.status !== 'Cancelled'),
    [tasks]
  );

  const linkedResources = useMemo(() => {
    const topicIds = new Set(topics.map((t) => t.id));
    const resIds = new Set(
      topicResources.filter((tr) => topicIds.has(tr.topicId)).map((tr) => tr.resourceId)
    );
    return resources.filter((r) => resIds.has(r.id));
  }, [topics, topicResources, resources]);

  const filteredTopics = useMemo(() => {
    const q = search.trim().toLowerCase();
    return topLevelTopics.filter((t) => {
      if (q && !`${t.title} ${t.description}`.toLowerCase().includes(q)) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (filterDim !== 'all') {
        const p = progressByTopic.get(t.id);
        if (filterDim === 'unstarted' && p?.coverageStatus !== 'not_started') return false;
        if (filterDim === 'partly' && p?.coverageStatus !== 'partly_covered') return false;
        if (filterDim === 'covered' && p?.coverageStatus !== 'fully_covered') return false;
        if (filterDim === 'practised' && p?.practiceStatus !== 'practised' && p?.practiceStatus !== 'confident') return false;
        if (filterDim === 'unrevised' && p?.revisionStatus !== 'not_revised') return false;
        if (filterDim === 'mastered' && p?.masteryStatus !== 'mastered') return false;
        if (filterDim === 'low_conf' && (!t.confidence || t.confidence > 2)) return false;
      }
      return true;
    });
  }, [topLevelTopics, search, filterDim, priorityFilter, progressByTopic]);

  if (!subject) {
    return (
      <EmptyState
        title="Subject not found"
        description="This subject may have been deleted."
        action={<Link to="/academics" className={btnPrimary}>Back to subjects</Link>}
      />
    );
  }

  const openEditSubject = () => {
    setSubName(subject.name);
    setSubShort(subject.shortName);
    setSubDesc(subject.description);
    setSubColor(subject.color);
    setSubYearId(subject.academicYearId ?? '');
    setEditSubOpen(true);
  };

  const handleSaveSubject = async (e: FormEvent) => {
    e.preventDefault();
    if (!subName.trim()) return;
    await db.subjects.update(subject.id, {
      name: subName.trim(),
      shortName: subShort.trim() || subName.trim().slice(0, 6).toUpperCase(),
      description: subDesc.trim(),
      color: subColor,
      academicYearId: subYearId || undefined,
      updatedAt: nowISO(),
    });
    setEditSubOpen(false);
  };

  const openUnitCreate = () => {
    setEditingUnit(null);
    setUnitTitle('');
    setUnitDesc('');
    setUnitModalOpen(true);
  };

  const openUnitEdit = (u: AcademicUnit) => {
    setEditingUnit(u);
    setUnitTitle(u.title);
    setUnitDesc(u.description);
    setUnitModalOpen(true);
  };

  const handleSaveUnit = async (e: FormEvent) => {
    e.preventDefault();
    if (!unitTitle.trim()) return;
    const now = nowISO();
    if (editingUnit) {
      await db.academicUnits.update(editingUnit.id, {
        title: unitTitle.trim(),
        description: unitDesc.trim(),
        updatedAt: now,
      });
    } else {
      await db.academicUnits.add({
        id: generateId(),
        subjectId,
        title: unitTitle.trim(),
        description: unitDesc.trim(),
        sortOrder: units.length,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      });
    }
    setUnitTitle('');
    setUnitDesc('');
    setUnitModalOpen(false);
  };

  const handleDeleteUnit = async (unit: AcademicUnit) => {
    await db.transaction('rw', [db.academicUnits, db.topics], async () => {
      const assigned = await db.topics.where('academicUnitId').equals(unit.id).toArray();
      for (const t of assigned) {
        await db.topics.update(t.id, { academicUnitId: undefined, updatedAt: nowISO() });
      }
      await db.academicUnits.delete(unit.id);
    });
  };

  const handleQuickAddTopic = async (e: FormEvent) => {
    e.preventDefault();
    if (!newTopicTitle.trim()) return;
    await createTopicWithProgress({
      subjectId,
      academicUnitId: newTopicUnitId || undefined,
      title: newTopicTitle.trim(),
      sortOrder: topics.length,
    });
    setNewTopicTitle('');
  };

  const handleCreateDetailedTopic = async (e: FormEvent) => {
    e.preventDefault();
    if (!tTitle.trim()) return;
    const id = await createTopicWithProgress({
      subjectId,
      academicUnitId: tUnitId || undefined,
      title: tTitle.trim(),
      description: tDesc.trim(),
      learningObjectives: tObjectives.trim(),
      priority: tPriority,
      sortOrder: topics.length,
    });
    const mins = Number(tEstMins);
    if (Number.isFinite(mins) && mins > 0) {
      await db.topics.update(id, { estimatedDurationSeconds: Math.round(mins * 60) });
    }
    setTTitle('');
    setTDesc('');
    setTObjectives('');
    setTEstMins('');
    setTopicModalOpen(false);
  };

  const toggleUnitCollapse = (id: string) => {
    setCollapsedUnits((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderTopicCard = (topic: (typeof topics)[number]) => {
    const prog = progressByTopic.get(topic.id);
    const subtopics = activeTopics.filter((s) => s.parentTopicId === topic.id);
    const estMins = topic.estimatedDurationSeconds
      ? Math.round(topic.estimatedDurationSeconds / 60)
      : undefined;
    return (
      <div key={topic.id} className={`${panelCls} p-4`}>
        <div className="flex items-start justify-between gap-3">
          <Link to={`/topics/${topic.id}`} className="min-w-0 flex-1 group">
            <p className="text-xs text-[var(--muted)]">
              {topic.priority} priority
              {estMins ? ` · est. ${estMins}m` : ''}
              {topic.confidence ? ` · conf. ${topic.confidence}/5` : ''}
              {subtopics.length > 0 ? ` · ${subtopics.length} subtopics` : ''}
              {' · '}
              {getDimensionLabel('coverage', prog?.coverageStatus ?? 'not_started')}
            </p>
            <h3 className="mt-0.5 text-sm font-semibold text-[var(--text)] group-hover:text-[var(--accent-text)] flex items-center gap-1">
              <span className="truncate">{topic.title}</span>
              <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-50" />
            </h3>
            {topic.description && (
              <p className="mt-1 text-xs text-[var(--muted)] line-clamp-1">{topic.description}</p>
            )}
          </Link>
          <Link
            to={`/topics/${topic.id}`}
            className="text-xs font-medium text-[var(--accent-text)] hover:underline whitespace-nowrap shrink-0"
          >
            Open workspace
          </Link>
        </div>

        <div className="mt-3 grid grid-cols-2 sm:grid-cols-5 gap-2">
          {PROGRESS_DIMENSIONS.map((dim) => {
            const val = prog ? prog[dim.field] : dim.levels[0].value;
            return (
              <label key={dim.key} className="block">
                <span className="block text-[11px] text-[var(--muted)] mb-1">{dim.label}</span>
                <select
                  value={val}
                  onChange={(e) =>
                    updateTopicProgressDimension(topic.id, dim.key, e.target.value, 'manual')
                  }
                  className="w-full px-2 py-1 text-xs rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text)]"
                >
                  {dim.levels.map((lvl) => (
                    <option key={lvl.value} value={lvl.value}>
                      {lvl.label}
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
        </div>
      </div>
    );
  };

  const unassignedTopics = filteredTopics.filter((t) => !t.academicUnitId);
  const yearName = years.find((y) => y.id === subject.academicYearId)?.name;

  return (
    <div>
      <Link
        to="/academics"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--muted)] hover:text-[var(--text)] mb-4"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        All subjects
      </Link>

      <PageHeader
        title={subject.name}
        subtitle={`${subject.shortName}${yearName ? ` · ${yearName}` : ''} · ${activeTopics.length} topics · ${units.length} units · ${formatDurationShort(totalSubjectSeconds)} logged`}
        actions={
          <>
            <button type="button" onClick={openEditSubject} className={btnSecondary}>
              <Pencil className="w-3.5 h-3.5" />
              Edit subject
            </button>
            <button type="button" onClick={openUnitCreate} className={btnSecondary}>
              <Plus className="w-4 h-4" />
              Add unit
            </button>
            <button
              type="button"
              onClick={() => {
                setTUnitId(units[0]?.id ?? '');
                setTopicModalOpen(true);
              }}
              className={btnPrimary}
            >
              <Plus className="w-4 h-4" />
              Detailed topic
            </button>
          </>
        }
      />

      {subject.description && (
        <p className="text-sm text-[var(--muted)] -mt-3 mb-5 max-w-3xl">{subject.description}</p>
      )}

      {/* Subject quick stats bar */}
      <div className={`${panelCls} grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-[var(--border)] mb-6`}>
        <div className="p-4">
          <p className="text-xs text-[var(--muted)]">Logged time</p>
          <p className="mt-1 text-lg font-bold font-mono tabular-nums text-[var(--text)]">
            {formatDurationShort(totalSubjectSeconds)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-[var(--muted)]">Open tasks</p>
          <p className="mt-1 text-lg font-bold font-mono tabular-nums text-[var(--text)]">
            {openTasks.length}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-[var(--muted)]">Question bank</p>
          <p className="mt-1 text-lg font-bold font-mono tabular-nums text-[var(--text)]">
            {questions.length}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-[var(--muted)]">Linked notes</p>
          <p className="mt-1 text-lg font-bold font-mono tabular-nums text-[var(--text)]">
            {notes.length}
          </p>
        </div>
      </div>

      <TabBar
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'structure', label: `Units & Topics (${activeTopics.length})` },
          { id: 'progress', label: '5-Dimension Summary' },
          { id: 'resources', label: `Resources (${linkedResources.length})` },
          { id: 'notes', label: `Notes (${notes.length})` },
          { id: 'activity', label: `Tasks & Sessions (${openTasks.length + segments.length})` },
        ]}
      />

      {tab === 'structure' && (
        <div className="space-y-5">
          <form onSubmit={handleQuickAddTopic} className={`${panelCls} p-4 flex flex-col sm:flex-row gap-2.5`}>
            <input
              value={newTopicTitle}
              onChange={(e) => setNewTopicTitle(e.target.value)}
              placeholder="Quick add a chapter or topic..."
              aria-label="New topic title"
              className={`${inputCls} flex-1`}
            />
            {units.length > 0 && (
              <select
                aria-label="Assign to unit"
                value={newTopicUnitId}
                onChange={(e) => setNewTopicUnitId(e.target.value)}
                className={`${inputCls} sm:w-48`}
              >
                <option value="">No unit</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.title}
                  </option>
                ))}
              </select>
            )}
            <button type="submit" className={btnPrimary}>
              <Plus className="w-4 h-4" />
              Add topic
            </button>
          </form>

          <div className="flex flex-col lg:flex-row gap-2.5">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search topics..."
              className={`${inputCls} flex-1`}
            />
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'all' | Priority)}
              aria-label="Filter by priority"
              className={`${inputCls} sm:w-36`}
            >
              <option value="all">All priorities</option>
              <option value="high">High priority</option>
              <option value="normal">Normal priority</option>
              <option value="low">Low priority</option>
            </select>
            <select
              value={filterDim}
              onChange={(e) => setFilterDim(e.target.value)}
              aria-label="Filter by progress"
              className={`${inputCls} sm:w-48`}
            >
              <option value="all">All progress states</option>
              <option value="unstarted">Coverage: Not started</option>
              <option value="partly">Coverage: Partly covered</option>
              <option value="covered">Coverage: Fully covered</option>
              <option value="practised">Practice: Practised+</option>
              <option value="unrevised">Revision: Not revised</option>
              <option value="mastered">Mastery: Mastered</option>
              <option value="low_conf">Confidence: Low (1–2)</option>
            </select>
          </div>

          {filteredTopics.length === 0 && units.length === 0 ? (
            <EmptyState
              title="No topics here yet"
              description="Add a unit or topic above to track all 5 progress dimensions, attach resources, and schedule revisions."
            />
          ) : (
            <div className="space-y-5">
              {units.map((unit) => {
                const unitTopics = filteredTopics.filter((t) => t.academicUnitId === unit.id);
                const collapsed = collapsedUnits.has(unit.id);
                return (
                  <div key={unit.id} className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 px-1">
                      <button
                        type="button"
                        onClick={() => toggleUnitCollapse(unit.id)}
                        className="flex items-center gap-1.5 text-left group"
                      >
                        {collapsed ? (
                          <ChevronRight className="w-4 h-4 text-[var(--muted)]" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[var(--muted)]" />
                        )}
                        <h2 className="text-sm font-bold text-[var(--text)] group-hover:text-[var(--accent-text)]">
                          {unit.title}
                        </h2>
                        <span className="text-xs font-mono text-[var(--muted)]">
                          ({unitTopics.length})
                        </span>
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openUnitEdit(unit)}
                          aria-label={`Edit ${unit.title}`}
                          className="p-1 text-[var(--muted)] hover:text-[var(--text)]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteUnitTarget(unit)}
                          aria-label={`Delete ${unit.title}`}
                          className="p-1 text-[var(--muted)] hover:text-[var(--danger)]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    {unit.description && !collapsed && (
                      <p className="text-xs text-[var(--muted)] pl-6">{unit.description}</p>
                    )}
                    {!collapsed && (
                      <div className="space-y-2.5">
                        {unitTopics.length === 0 ? (
                          <p className="text-xs text-[var(--muted)] pl-6 py-2">
                            No matching topics in this unit.
                          </p>
                        ) : (
                          unitTopics.map(renderTopicCard)
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {unassignedTopics.length > 0 && (
                <div className="space-y-2.5">
                  {units.length > 0 && (
                    <h2 className="text-sm font-bold text-[var(--muted)] px-1">
                      Unassigned topics ({unassignedTopics.length})
                    </h2>
                  )}
                  {unassignedTopics.map(renderTopicCard)}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'progress' && (
        <section className={`${panelCls} p-6 space-y-5`}>
          <div>
            <h2 className="text-base font-semibold text-[var(--text)]">
              Independent 5-dimension summary
            </h2>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Each dimension is counted separately so completing lectures never falsely implies mastery.
            </p>
          </div>
          <div className="space-y-4 max-w-xl">
            {summary.map((item) => (
              <ProgressBar
                key={item.dimension.key}
                label={`${item.dimension.label} (${item.dimension.levels[item.dimension.targetIndex].label}+)`}
                value={item.met}
                max={item.total}
                color={subject.color}
                rightText={`${item.met} of ${item.total} (${item.percent}%)`}
              />
            ))}
          </div>
        </section>
      )}

      {tab === 'resources' &&
        (linkedResources.length === 0 ? (
          <EmptyState
            title="No resources linked to this subject's topics yet"
            description="Open the Resources library to create textbooks, courses, or playlists and link them to topics."
            action={<Link to="/resources" className={btnPrimary}>Open resources</Link>}
          />
        ) : (
          <div className={`${panelCls} divide-y divide-[var(--border)]`}>
            {linkedResources.map((r) => (
              <div key={r.id} className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[var(--text)] truncate">{r.title}</p>
                  <p className="text-xs text-[var(--muted)]">
                    {r.resourceType} · {r.trackingMethod} · {r.status.replace('_', ' ')}
                  </p>
                </div>
                <Link
                  to="/resources"
                  className="text-xs font-medium text-[var(--accent-text)] hover:underline whitespace-nowrap"
                >
                  Manage
                </Link>
              </div>
            ))}
          </div>
        ))}

      {tab === 'notes' &&
        (notes.length === 0 ? (
          <EmptyState
            title="No notes for this subject yet"
            description="Create notes in the Notes Vault and tag them to this subject."
            action={<Link to="/notes" className={btnPrimary}>Open notes vault</Link>}
          />
        ) : (
          <div className="space-y-3">
            {notes.map((n) => (
              <article key={n.id} className={`${panelCls} p-4`}>
                <h3 className="text-sm font-semibold text-[var(--text)]">{n.title}</h3>
                <p className="mt-1 text-xs text-[var(--muted)] whitespace-pre-wrap line-clamp-3">
                  {n.content}
                </p>
              </article>
            ))}
          </div>
        ))}

      {tab === 'activity' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className={`${panelCls} p-5`}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-[var(--text)]">
                Open tasks ({openTasks.length})
              </h2>
              <Link to="/planner" className="text-xs text-[var(--accent-text)] hover:underline">
                Open planner
              </Link>
            </div>
            {openTasks.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">No open tasks for this subject.</p>
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {openTasks.map((tk) => (
                  <li key={tk.id} className="py-2.5">
                    <p className="text-sm font-medium text-[var(--text)]">{tk.title}</p>
                    <p className="text-xs text-[var(--muted)]">
                      {tk.dueDate ? formatDateDisplay(tk.dueDate) : 'No date'} · {tk.priority} · {tk.taskType}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className={`${panelCls} p-5`}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-[var(--text)]">
                Study segments ({segments.length})
              </h2>
              <Link to="/sessions" className="text-xs text-[var(--accent-text)] hover:underline">
                Log session
              </Link>
            </div>
            {segments.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">No study segments logged yet.</p>
            ) : (
              <ul className="divide-y divide-[var(--border)] max-h-80 overflow-y-auto">
                {[...segments]
                  .sort((a, b) => b.startTime.localeCompare(a.startTime))
                  .slice(0, 20)
                  .map((seg) => (
                    <li key={seg.id} className="py-2.5 flex justify-between gap-2 text-xs">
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
          </div>
        </div>
      )}

      {/* Edit Subject Modal */}
      <Modal open={editSubOpen} title="Edit subject" onClose={() => setEditSubOpen(false)}>
        <form onSubmit={handleSaveSubject} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className={labelCls}>Name</label>
              <input required value={subName} onChange={(e) => setSubName(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Short code</label>
              <input value={subShort} onChange={(e) => setSubShort(e.target.value)} className={inputCls} />
            </div>
          </div>
          {years.length > 0 && (
            <div>
              <label className={labelCls}>Academic year</label>
              <select value={subYearId} onChange={(e) => setSubYearId(e.target.value)} className={inputCls}>
                <option value="">None</option>
                {years.map((y) => (
                  <option key={y.id} value={y.id}>{y.name}</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className={labelCls}>Description</label>
            <textarea rows={2} value={subDesc} onChange={(e) => setSubDesc(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Color</label>
            <div className="flex items-center gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setSubColor(c)}
                  className={`w-7 h-7 rounded-full ${subColor === c ? 'ring-2 ring-offset-2 ring-[var(--accent)]' : 'opacity-80'}`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
          <div className="pt-3 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  await db.subjects.update(subject.id, {
                    status: subject.status === 'archived' ? 'active' : 'archived',
                    updatedAt: nowISO(),
                  });
                  setEditSubOpen(false);
                }}
                className={btnSecondary}
              >
                <Archive className="w-3.5 h-3.5" />
                {subject.status === 'archived' ? 'Restore' : 'Archive'}
              </button>
              <button type="button" onClick={() => setConfirmDeleteSub(true)} className={btnDanger}>
                Delete
              </button>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setEditSubOpen(false)} className={btnSecondary}>Cancel</button>
              <button type="submit" className={btnPrimary}>Save subject</button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Unit Modal */}
      <Modal
        open={unitModalOpen}
        title={editingUnit ? 'Edit unit / chapter' : 'Add unit / chapter'}
        onClose={() => setUnitModalOpen(false)}
      >
        <form onSubmit={handleSaveUnit} className="space-y-3.5">
          <div>
            <label className={labelCls}>Title</label>
            <input
              required
              autoFocus
              value={unitTitle}
              onChange={(e) => setUnitTitle(e.target.value)}
              placeholder="Unit 1: Mechanics"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Description (optional)</label>
            <textarea
              rows={2}
              value={unitDesc}
              onChange={(e) => setUnitDesc(e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setUnitModalOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>{editingUnit ? 'Save unit' : 'Add unit'}</button>
          </div>
        </form>
      </Modal>

      {/* Detailed Topic Modal */}
      <Modal
        open={topicModalOpen}
        title="Add detailed topic"
        onClose={() => setTopicModalOpen(false)}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleCreateDetailedTopic} className="space-y-3.5">
          <div>
            <label className={labelCls}>Topic title</label>
            <input required autoFocus value={tTitle} onChange={(e) => setTTitle(e.target.value)} className={inputCls} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Unit (optional)</label>
              <select value={tUnitId} onChange={(e) => setTUnitId(e.target.value)} className={inputCls}>
                <option value="">Unassigned</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>{u.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Priority</label>
              <select value={tPriority} onChange={(e) => setTPriority(e.target.value as Priority)} className={inputCls}>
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
                value={tEstMins}
                onChange={(e) => setTEstMins(e.target.value)}
                placeholder="e.g., 90"
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>
          </div>
          <div>
            <label className={labelCls}>Description (optional)</label>
            <textarea rows={2} value={tDesc} onChange={(e) => setTDesc(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Learning objectives (optional)</label>
            <textarea rows={2} value={tObjectives} onChange={(e) => setTObjectives(e.target.value)} className={inputCls} />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setTopicModalOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Create topic</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteUnitTarget}
        title="Delete unit?"
        message={deleteUnitTarget ? `Delete “${deleteUnitTarget.title}”? Topics inside it will remain in this subject as unassigned.` : ''}
        onConfirm={() => {
          if (deleteUnitTarget) handleDeleteUnit(deleteUnitTarget);
        }}
        onClose={() => setDeleteUnitTarget(null)}
      />

      <ConfirmDialog
        open={confirmDeleteSub}
        title="Delete subject?"
        message={`Delete “${subject.name}”? Consider archiving instead to preserve history.`}
        onConfirm={async () => {
          await db.subjects.delete(subject.id);
          navigate('/academics');
        }}
        onClose={() => setConfirmDeleteSub(false)}
      />
    </div>
  );
}

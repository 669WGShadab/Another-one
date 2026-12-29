import { FormEvent, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react';
import { db } from '../core/db';
import { taskInputSchema } from '../core/schemas';
import {
  addDaysToDateKey,
  formatDateDisplay,
  generateId,
  localDateKey,
  nowISO,
  toLocalDateTimeInput,
} from '../core/domain/time';
import type {
  ActivityType,
  CalendarEvent,
  CalendarEventType,
  Priority,
  StudyPlan,
  Task,
  TaskStatus,
  TaskType,
} from '../core/types';
import {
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

const TASK_TYPES: TaskType[] = ['Assignment', 'Homework', 'StudyBlock', 'Revision', 'Exam', 'Personal'];
const TASK_STATUSES: { value: TaskStatus; label: string }[] = [
  { value: 'NotStarted', label: 'Not started' },
  { value: 'InProgress', label: 'In progress' },
  { value: 'Completed', label: 'Completed' },
  { value: 'Cancelled', label: 'Cancelled' },
];
const EVENT_TYPES: CalendarEventType[] = ['Class', 'Coaching', 'Exam', 'Commitment', 'Deadline', 'Other'];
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

function startOfWeekSaturday(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const dow = dt.getDay(); // 0=Sun..6=Sat
  const diff = (dow + 1) % 7; // Sat->0, Sun->1, Mon->2 ... Fri->6
  dt.setDate(dt.getDate() - diff);
  return localDateKey(dt);
}

export function PlannerPage() {
  const tasks = useLiveQuery(() => db.tasks.toArray(), []) ?? [];
  const events = useLiveQuery(() => db.calendarEvents.orderBy('startDateTime').toArray(), []) ?? [];
  const plans = useLiveQuery(() => db.studyPlans.orderBy('scheduledStart').toArray(), []) ?? [];
  const subjects = useLiveQuery(() => db.subjects.where('status').equals('active').toArray(), []) ?? [];
  const topics = useLiveQuery(() => db.topics.where('status').equals('active').toArray(), []) ?? [];

  const [taskSubjectFilter, setTaskSubjectFilter] = useState('');
  const [taskPriorityFilter, setTaskPriorityFilter] = useState<'all' | Priority>('all');
  const [tTopicId, setTTopicId] = useState('');
  const [tNotes, setTNotes] = useState('');

  const [section, setSection] = useState<'tasks' | 'timetable' | 'plans'>('tasks');
  const [taskView, setTaskView] = useState<'list' | 'board' | 'week' | 'month'>('list');
  const [weekAnchor, setWeekAnchor] = useState(() => localDateKey());
  const [monthCursor, setMonthCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  // Task modal
  const [taskModal, setTaskModal] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [tTitle, setTTitle] = useState('');
  const [tDesc, setTDesc] = useState('');
  const [tType, setTType] = useState<TaskType>('Assignment');
  const [tSubjectId, setTSubjectId] = useState('');
  const [tDue, setTDue] = useState(() => localDateKey());
  const [tPriority, setTPriority] = useState<Priority>('normal');
  const [tStatus, setTStatus] = useState<TaskStatus>('NotStarted');
  const [tError, setTError] = useState('');

  // Timetable event modal
  const [eventModal, setEventModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [eTitle, setETitle] = useState('');
  const [eDesc, setEDesc] = useState('');
  const [eType, setEType] = useState<CalendarEventType>('Class');
  const [eSubjectId, setESubjectId] = useState('');
  const [eStart, setEStart] = useState(() => toLocalDateTimeInput(new Date().toISOString()));
  const [eEnd, setEEnd] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 60 * 60 * 1000).toISOString())
  );
  const [eRecurrence, setERecurrence] = useState<CalendarEvent['recurrenceRule']>('weekly');
  const [eStatus, setEStatus] = useState<CalendarEvent['status']>('scheduled');
  const [eError, setEError] = useState('');

  // Study plan modal
  const [planModal, setPlanModal] = useState(false);
  const [editingPlan, setEditingPlan] = useState<StudyPlan | null>(null);
  const [pTitle, setPTitle] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pActivity, setPActivity] = useState<ActivityType>('Reading');
  const [pSubjectId, setPSubjectId] = useState('');
  const [pStart, setPStart] = useState(() => toLocalDateTimeInput(new Date().toISOString()));
  const [pEnd, setPEnd] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 60 * 60 * 1000).toISOString())
  );
  const [pPriority, setPPriority] = useState<Priority>('normal');
  const [pStatus, setPStatus] = useState<StudyPlan['status']>('planned');
  const [pError, setPError] = useState('');

  const [deleteTaskTarget, setDeleteTaskTarget] = useState<Task | null>(null);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const todayKey = localDateKey();

  const sortedTasks = useMemo(() => {
    return tasks
      .filter((t) => {
        if (taskSubjectFilter && t.subjectId !== taskSubjectFilter) return false;
        if (taskPriorityFilter !== 'all' && t.priority !== taskPriorityFilter) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.status === 'Completed' && b.status !== 'Completed') return 1;
        if (a.status !== 'Completed' && b.status === 'Completed') return -1;
        return (a.dueDate ?? '9999-99-99').localeCompare(b.dueDate ?? '9999-99-99');
      });
  }, [tasks, taskSubjectFilter, taskPriorityFilter]);

  // Conflict detection for calendar events
  const conflictingEventIds = useMemo(() => {
    const conflicts = new Set<string>();
    const active = events.filter((ev) => ev.status === 'scheduled');
    for (let i = 0; i < active.length; i++) {
      const a = active[i];
      const aS = new Date(a.startDateTime).getTime();
      const aE = new Date(a.endDateTime).getTime();
      for (let j = i + 1; j < active.length; j++) {
        const b = active[j];
        const bS = new Date(b.startDateTime).getTime();
        const bE = new Date(b.endDateTime).getTime();
        if (aS < bE && bS < aE) {
          conflicts.add(a.id);
          conflicts.add(b.id);
        }
      }
    }
    return conflicts;
  }, [events]);

  const openCreateTask = (dueDate = localDateKey()) => {
    setEditingTask(null);
    setTTitle('');
    setTDesc('');
    setTType('Assignment');
    setTSubjectId('');
    setTTopicId('');
    setTDue(dueDate);
    setTPriority('normal');
    setTStatus('NotStarted');
    setTNotes('');
    setTError('');
    setTaskModal(true);
  };

  const openEditTask = (tk: Task) => {
    setEditingTask(tk);
    setTTitle(tk.title);
    setTDesc(tk.description);
    setTType(tk.taskType);
    setTSubjectId(tk.subjectId ?? '');
    setTTopicId(tk.topicId ?? '');
    setTDue(tk.dueDate ?? '');
    setTPriority(tk.priority);
    setTStatus(tk.status);
    setTNotes(tk.notes);
    setTError('');
    setTaskModal(true);
  };

  const handleSaveTask = async (e: FormEvent) => {
    e.preventDefault();
    setTError('');
    const parsed = taskInputSchema.safeParse({
      title: tTitle,
      description: tDesc,
      taskType: tType,
      subjectId: tSubjectId || undefined,
      topicId: tTopicId || undefined,
      dueDate: tDue.trim() || undefined,
      priority: tPriority,
      status: tStatus,
      notes: tNotes.trim(),
    });
    if (!parsed.success) {
      setTError(parsed.error.issues[0]?.message ?? 'Invalid task input.');
      return;
    }
    const now = nowISO();
    if (editingTask) {
      await db.tasks.update(editingTask.id, {
        ...parsed.data,
        completedAt: parsed.data.status === 'Completed' ? now : undefined,
        updatedAt: now,
      });
    } else {
      await db.tasks.add({
        id: generateId(),
        ...parsed.data,
        completedAt: parsed.data.status === 'Completed' ? now : undefined,
        createdAt: now,
        updatedAt: now,
      });
    }
    setTaskModal(false);
  };

  const toggleTaskComplete = async (tk: Task) => {
    const next: TaskStatus = tk.status === 'Completed' ? 'NotStarted' : 'Completed';
    const now = nowISO();
    await db.tasks.update(tk.id, {
      status: next,
      completedAt: next === 'Completed' ? now : undefined,
      updatedAt: now,
    });
  };

  const openCreateEvent = () => {
    setEditingEvent(null);
    setETitle('');
    setEDesc('');
    setEType('Class');
    setESubjectId('');
    setEStart(toLocalDateTimeInput(new Date().toISOString()));
    setEEnd(toLocalDateTimeInput(new Date(Date.now() + 60 * 60 * 1000).toISOString()));
    setERecurrence('weekly');
    setEStatus('scheduled');
    setEError('');
    setEventModal(true);
  };

  const openEditEvent = (ev: CalendarEvent) => {
    setEditingEvent(ev);
    setETitle(ev.title);
    setEDesc(ev.description);
    setEType(ev.eventType);
    setESubjectId(ev.subjectId ?? '');
    setEStart(toLocalDateTimeInput(ev.startDateTime));
    setEEnd(toLocalDateTimeInput(ev.endDateTime));
    setERecurrence(ev.recurrenceRule);
    setEStatus(ev.status);
    setEError('');
    setEventModal(true);
  };

  const handleSaveEvent = async (e: FormEvent) => {
    e.preventDefault();
    setEError('');
    const s = new Date(eStart);
    const en = new Date(eEnd);
    if (!eTitle.trim() || Number.isNaN(s.getTime()) || Number.isNaN(en.getTime()) || en <= s) {
      setEError('Provide a title and ensure end time is after start time.');
      return;
    }
    const now = nowISO();
    const payload = {
      title: eTitle.trim(),
      description: eDesc.trim(),
      eventType: eType,
      subjectId: eSubjectId || undefined,
      startDateTime: s.toISOString(),
      endDateTime: en.toISOString(),
      recurrenceRule: eRecurrence,
      status: eStatus,
      updatedAt: now,
    };
    if (editingEvent) {
      await db.calendarEvents.update(editingEvent.id, payload);
    } else {
      await db.calendarEvents.add({
        id: generateId(),
        ...payload,
        createdAt: now,
      });
    }
    setEventModal(false);
    setEditingEvent(null);
  };

  const openCreatePlan = () => {
    setEditingPlan(null);
    setPTitle('');
    setPDesc('');
    setPActivity('Reading');
    setPSubjectId('');
    setPStart(toLocalDateTimeInput(new Date().toISOString()));
    setPEnd(toLocalDateTimeInput(new Date(Date.now() + 60 * 60 * 1000).toISOString()));
    setPPriority('normal');
    setPStatus('planned');
    setPError('');
    setPlanModal(true);
  };

  const openEditPlan = (pl: StudyPlan) => {
    setEditingPlan(pl);
    setPTitle(pl.title);
    setPDesc(pl.description);
    setPActivity(pl.activityType);
    setPSubjectId(pl.subjectId ?? '');
    setPStart(toLocalDateTimeInput(pl.scheduledStart));
    setPEnd(toLocalDateTimeInput(pl.scheduledEnd));
    setPPriority(pl.priority);
    setPStatus(pl.status);
    setPError('');
    setPlanModal(true);
  };

  const handleSavePlan = async (e: FormEvent) => {
    e.preventDefault();
    setPError('');
    const s = new Date(pStart);
    const en = new Date(pEnd);
    if (!pTitle.trim() || Number.isNaN(s.getTime()) || Number.isNaN(en.getTime()) || en <= s) {
      setPError('Provide a title and ensure end time is after start time.');
      return;
    }
    const now = nowISO();
    const payload = {
      title: pTitle.trim(),
      description: pDesc.trim(),
      activityType: pActivity,
      subjectId: pSubjectId || undefined,
      scheduledStart: s.toISOString(),
      scheduledEnd: en.toISOString(),
      status: pStatus,
      priority: pPriority,
      updatedAt: now,
    };
    if (editingPlan) {
      await db.studyPlans.update(editingPlan.id, payload);
    } else {
      await db.studyPlans.add({
        id: generateId(),
        ...payload,
        topicIds: [],
        resourceIds: [],
        recurrenceRule: 'none',
        createdAt: now,
      });
    }
    setPlanModal(false);
    setEditingPlan(null);
  };

  const weekStart = startOfWeekSaturday(weekAnchor);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDaysToDateKey(weekStart, i));

  // Month grid starting Saturday
  const monthDays = useMemo(() => {
    const year = monthCursor.getFullYear();
    const month = monthCursor.getMonth();
    const first = new Date(year, month, 1);
    const lead = (first.getDay() + 1) % 7;
    const totalInMonth = new Date(year, month + 1, 0).getDate();
    const cells: { key: string; day: number; inMonth: boolean }[] = [];
    for (let i = lead - 1; i >= 0; i--) {
      const dt = new Date(year, month, -i);
      cells.push({ key: localDateKey(dt), day: dt.getDate(), inMonth: false });
    }
    for (let d = 1; d <= totalInMonth; d++) {
      const dt = new Date(year, month, d);
      cells.push({ key: localDateKey(dt), day: d, inMonth: true });
    }
    while (cells.length % 7 !== 0) {
      const last = cells[cells.length - 1];
      const nextKey = addDaysToDateKey(last.key, 1);
      cells.push({ key: nextKey, day: Number(nextKey.split('-')[2]), inMonth: false });
    }
    return cells;
  }, [monthCursor]);

  return (
    <div>
      <PageHeader
        title="Planner & Timetable"
        subtitle="Manage tasks across List, Board, Week (Sat–Fri), and Month views alongside your timetable and study plans."
        actions={
          <>
            {section === 'tasks' && (
              <button type="button" onClick={() => openCreateTask()} className={btnPrimary}>
                <Plus className="w-4 h-4" />
                Add task
              </button>
            )}
            {section === 'timetable' && (
              <button type="button" onClick={openCreateEvent} className={btnPrimary}>
                <Plus className="w-4 h-4" />
                Add event
              </button>
            )}
            {section === 'plans' && (
              <button type="button" onClick={openCreatePlan} className={btnPrimary}>
                <Plus className="w-4 h-4" />
                Add study plan
              </button>
            )}
          </>
        }
      />

      <TabBar
        value={section}
        onChange={setSection}
        tabs={[
          { id: 'tasks', label: `Tasks (${tasks.length})` },
          { id: 'timetable', label: `Timetable (${events.length})` },
          { id: 'plans', label: `Study plans (${plans.length})` },
        ]}
      />

      {section === 'tasks' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5">
                {(['list', 'board', 'week', 'month'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={taskView === mode}
                    onClick={() => setTaskView(mode)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize whitespace-nowrap transition-colors ${
                      taskView === mode
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'text-[var(--muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
              <select
                value={taskSubjectFilter}
                onChange={(e) => setTaskSubjectFilter(e.target.value)}
                aria-label="Filter tasks by subject"
                className="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              >
                <option value="">All subjects</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <select
                value={taskPriorityFilter}
                onChange={(e) => setTaskPriorityFilter(e.target.value as 'all' | Priority)}
                aria-label="Filter tasks by priority"
                className="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              >
                <option value="all">All priorities</option>
                <option value="high">High</option>
                <option value="normal">Normal</option>
                <option value="low">Low</option>
              </select>
            </div>
            {taskView === 'week' && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setWeekAnchor(addDaysToDateKey(weekAnchor, -7))}
                  className={btnSecondary}
                  aria-label="Previous week"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono tabular-nums text-[var(--muted)]">
                  {weekStart} — {weekDays[6]}
                </span>
                <button
                  type="button"
                  onClick={() => setWeekAnchor(addDaysToDateKey(weekAnchor, 7))}
                  className={btnSecondary}
                  aria-label="Next week"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
            {taskView === 'month' && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() - 1, 1))
                  }
                  className={btnSecondary}
                  aria-label="Previous month"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-sm font-medium text-[var(--text)] min-w-[130px] text-center">
                  {monthCursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 1))
                  }
                  className={btnSecondary}
                  aria-label="Next month"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {taskView === 'list' && (
            <>
              {sortedTasks.length === 0 ? (
                <EmptyState
                  title="No tasks yet"
                  description="Add assignments, homework, revision blocks, or personal tasks to keep your week organized."
                  action={
                    <button type="button" onClick={() => openCreateTask()} className={btnPrimary}>
                      <Plus className="w-4 h-4" />
                      Add first task
                    </button>
                  }
                />
              ) : (
                <div className={`${panelCls} divide-y divide-[var(--border)]`}>
                  {sortedTasks.map((tk) => {
                    const sub = tk.subjectId ? subjectMap.get(tk.subjectId) : undefined;
                    const overdue = tk.dueDate && tk.dueDate < todayKey && tk.status !== 'Completed';
                    return (
                      <div key={tk.id} className="p-4 flex items-center justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <button
                            type="button"
                            onClick={() => toggleTaskComplete(tk)}
                            aria-label={tk.status === 'Completed' ? 'Mark incomplete' : 'Mark complete'}
                            className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                              tk.status === 'Completed'
                                ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                                : 'border-[var(--border)] bg-[var(--surface)]'
                            }`}
                          >
                            {tk.status === 'Completed' && <Check className="w-3 h-3" />}
                          </button>
                          <div className="min-w-0">
                            <p
                              className={`text-sm font-medium ${
                                tk.status === 'Completed'
                                  ? 'line-through text-[var(--muted)]'
                                  : 'text-[var(--text)]'
                              }`}
                            >
                              {tk.title}
                            </p>
                            <p
                              className={`mt-0.5 text-xs ${
                                overdue ? 'text-[var(--danger)]' : 'text-[var(--muted)]'
                              }`}
                            >
                              {tk.dueDate ? formatDateDisplay(tk.dueDate) : 'No due date'}
                              {' · '}
                              {tk.taskType}
                              {' · '}
                              {tk.priority} priority
                              {sub ? ` · ${sub.name}` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditTask(tk)}
                            aria-label={`Edit ${tk.title}`}
                            className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)]"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTaskTarget(tk)}
                            aria-label={`Delete ${tk.title}`}
                            className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {taskView === 'board' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(['NotStarted', 'InProgress', 'Completed'] as TaskStatus[]).map((col) => {
                const list = sortedTasks.filter((t) => t.status === col);
                const label = TASK_STATUSES.find((s) => s.value === col)?.label ?? col;
                return (
                  <div key={col} className={`${panelCls} p-4`}>
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-xs font-semibold text-[var(--text)]">{label}</h3>
                      <span className="text-xs font-mono tabular-nums text-[var(--muted)]">
                        {list.length}
                      </span>
                    </div>
                    {list.length === 0 ? (
                      <p className="text-xs text-[var(--muted)] py-6 text-center">No tasks</p>
                    ) : (
                      <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
                        {list.map((tk) => (
                          <li key={tk.id} className="py-3 space-y-1.5">
                            <p className="text-sm font-medium text-[var(--text)]">{tk.title}</p>
                            <p className="text-xs text-[var(--muted)]">
                              {tk.dueDate ? formatDateDisplay(tk.dueDate) : 'No date'} · {tk.priority}
                            </p>
                            <div className="flex items-center gap-2 pt-1">
                              <select
                                value={tk.status}
                                onChange={(e) =>
                                  db.tasks.update(tk.id, {
                                    status: e.target.value as TaskStatus,
                                    completedAt:
                                      e.target.value === 'Completed' ? nowISO() : undefined,
                                    updatedAt: nowISO(),
                                  })
                                }
                                aria-label={`Status for ${tk.title}`}
                                className="text-xs px-2 py-1 rounded border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text)]"
                              >
                                {TASK_STATUSES.map((s) => (
                                  <option key={s.value} value={s.value}>
                                    {s.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {taskView === 'week' && (
            <div className={`${panelCls} grid grid-cols-1 md:grid-cols-7 divide-y md:divide-y-0 md:divide-x divide-[var(--border)]`}>
              {weekDays.map((dk) => {
                const [y, m, d] = dk.split('-').map(Number);
                const dayLabel = new Date(y, m - 1, d).toLocaleDateString(undefined, {
                  weekday: 'short',
                });
                const dayTasks = sortedTasks.filter((t) => t.dueDate === dk);
                const isToday = dk === todayKey;
                return (
                  <div key={dk} className="p-3 min-h-[160px] flex flex-col">
                    <div className="flex items-center justify-between mb-2">
                      <span
                        className={`text-xs font-semibold ${
                          isToday ? 'text-[var(--accent-text)]' : 'text-[var(--muted)]'
                        }`}
                      >
                        {dayLabel} {d}
                      </span>
                      <button
                        type="button"
                        onClick={() => openCreateTask(dk)}
                        aria-label={`Add task on ${dk}`}
                        className="text-[var(--muted)] hover:text-[var(--text)]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="space-y-1.5 flex-1">
                      {dayTasks.map((tk) => (
                        <button
                          key={tk.id}
                          type="button"
                          onClick={() => openEditTask(tk)}
                          className={`w-full text-left p-2 rounded-lg text-xs border border-[var(--border)] hover:bg-[var(--surface-subtle)] ${
                            tk.status === 'Completed'
                              ? 'line-through text-[var(--muted)]'
                              : 'text-[var(--text)]'
                          }`}
                        >
                          {tk.title}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {taskView === 'month' && (
            <div className={`${panelCls} overflow-hidden`}>
              <div className="grid grid-cols-7 border-b border-[var(--border)] bg-[var(--surface-subtle)]">
                {['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((day) => (
                  <div key={day} className="py-2 text-center text-xs font-medium text-[var(--muted)]">
                    {day}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 divide-x divide-y divide-[var(--border)]">
                {monthDays.map((cell) => {
                  const count = tasks.filter(
                    (t) => t.dueDate === cell.key && t.status !== 'Completed'
                  ).length;
                  const isToday = cell.key === todayKey;
                  return (
                    <button
                      key={cell.key}
                      type="button"
                      onClick={() => openCreateTask(cell.key)}
                      className={`min-h-[76px] p-2 text-left flex flex-col justify-between hover:bg-[var(--surface-subtle)] transition-colors ${
                        !cell.inMonth ? 'opacity-40' : ''
                      }`}
                    >
                      <span
                        className={`text-xs font-mono tabular-nums ${
                          isToday
                            ? 'font-bold text-[var(--accent-text)]'
                            : 'text-[var(--text)]'
                        }`}
                      >
                        {cell.day}
                      </span>
                      {count > 0 && (
                        <span className="text-[11px] font-medium text-[var(--accent-text)]">
                          {count} due
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {section === 'timetable' && (
        <>
          {events.length === 0 ? (
            <EmptyState
              title="No timetable events yet"
              description="Add recurring classes, coaching, exams, or fixed commitments. Overlaps are flagged automatically."
              action={
                <button type="button" onClick={() => setEventModal(true)} className={btnPrimary}>
                  <Plus className="w-4 h-4" />
                  Add event
                </button>
              }
            />
          ) : (
            <div className={`${panelCls} divide-y divide-[var(--border)]`}>
              {events.map((ev) => {
                const sub = ev.subjectId ? subjectMap.get(ev.subjectId) : undefined;
                const conflict = conflictingEventIds.has(ev.id);
                return (
                  <div key={ev.id} className="p-4 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text)] flex items-center gap-2">
                        {ev.title}
                        {conflict && (
                          <span className="inline-flex items-center gap-1 text-xs font-normal text-[var(--warn)]">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Overlap
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--muted)]">
                        {new Date(ev.startDateTime).toLocaleString()} —{' '}
                        {new Date(ev.endDateTime).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                        {' · '}
                        {ev.eventType}
                        {ev.status !== 'scheduled' ? ` · ${ev.status}` : ''}
                        {ev.recurrenceRule !== 'none' ? ` · Repeats ${ev.recurrenceRule}` : ''}
                        {sub ? ` · ${sub.name}` : ''}
                      </p>
                      {ev.description && (
                        <p className="mt-1 text-xs text-[var(--muted)]">{ev.description}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditEvent(ev)}
                        aria-label={`Edit ${ev.title}`}
                        className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)]"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => db.calendarEvents.delete(ev.id)}
                        aria-label={`Delete ${ev.title}`}
                        className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {section === 'plans' && (
        <>
          {plans.length === 0 ? (
            <EmptyState
              title="No study plans scheduled"
              description="Plan focused study blocks ahead of time and launch the live timer when you start."
              action={
                <button type="button" onClick={() => setPlanModal(true)} className={btnPrimary}>
                  <Plus className="w-4 h-4" />
                  Add study plan
                </button>
              }
            />
          ) : (
            <div className={`${panelCls} divide-y divide-[var(--border)]`}>
              {plans.map((pl) => {
                const sub = pl.subjectId ? subjectMap.get(pl.subjectId) : undefined;
                return (
                  <div key={pl.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text)]">{pl.title}</p>
                      <p className="mt-0.5 text-xs text-[var(--muted)]">
                        {new Date(pl.scheduledStart).toLocaleString()} · {pl.activityType} ·{' '}
                        {pl.status} · {pl.priority}
                        {sub ? ` · ${sub.name}` : ''}
                      </p>
                      {pl.description && (
                        <p className="mt-1 text-xs text-[var(--muted)]">{pl.description}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Link to="/sessions" className={btnSecondary}>
                        Start session
                      </Link>
                      <button
                        type="button"
                        onClick={() =>
                          db.studyPlans.update(pl.id, {
                            status: pl.status === 'completed' ? 'planned' : 'completed',
                            updatedAt: nowISO(),
                          })
                        }
                        className={btnSecondary}
                      >
                        {pl.status === 'completed' ? 'Reopen' : 'Mark done'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditPlan(pl)}
                        aria-label={`Edit ${pl.title}`}
                        className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)]"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => db.studyPlans.delete(pl.id)}
                        aria-label={`Delete ${pl.title}`}
                        className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Task modal */}
      <Modal
        open={taskModal}
        title={editingTask ? 'Edit task' : 'Add task'}
        onClose={() => setTaskModal(false)}
      >
        <form onSubmit={handleSaveTask} className="space-y-3.5">
          <ErrorBanner message={tError} />
          <div>
            <label className={labelCls}>Title</label>
            <input
              required
              autoFocus
              value={tTitle}
              onChange={(e) => setTTitle(e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Type</label>
              <select
                value={tType}
                onChange={(e) => setTType(e.target.value as TaskType)}
                className={inputCls}
              >
                {TASK_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Due date</label>
              <input
                type="date"
                value={tDue}
                onChange={(e) => setTDue(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Priority</label>
              <select
                value={tPriority}
                onChange={(e) => setTPriority(e.target.value as Priority)}
                className={inputCls}
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Status</label>
              <select
                value={tStatus}
                onChange={(e) => setTStatus(e.target.value as TaskStatus)}
                className={inputCls}
              >
                {TASK_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Subject</label>
              <select
                value={tSubjectId}
                onChange={(e) => setTSubjectId(e.target.value)}
                className={inputCls}
              >
                <option value="">None</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {tSubjectId && topics.filter((t) => t.subjectId === tSubjectId).length > 0 && (
            <div>
              <label className={labelCls}>Topic (optional)</label>
              <select
                value={tTopicId}
                onChange={(e) => setTTopicId(e.target.value)}
                className={inputCls}
              >
                <option value="">None</option>
                {topics
                  .filter((t) => t.subjectId === tSubjectId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>{t.title}</option>
                  ))}
              </select>
            </div>
          )}
          <div>
            <label className={labelCls}>Description (optional)</label>
            <textarea
              rows={2}
              value={tDesc}
              onChange={(e) => setTDesc(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Notes (optional)</label>
            <textarea
              rows={2}
              value={tNotes}
              onChange={(e) => setTNotes(e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setTaskModal(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              {editingTask ? 'Save task' : 'Add task'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Event modal */}
      <Modal
        open={eventModal}
        title={editingEvent ? 'Edit timetable event' : 'Add timetable event'}
        onClose={() => {
          setEventModal(false);
          setEditingEvent(null);
        }}
      >
        <form onSubmit={handleSaveEvent} className="space-y-3.5">
          <ErrorBanner message={eError} />
          <div>
            <label className={labelCls}>Title</label>
            <input
              required
              autoFocus
              value={eTitle}
              onChange={(e) => setETitle(e.target.value)}
              placeholder="e.g., Physics Lecture"
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Event type</label>
              <select
                value={eType}
                onChange={(e) => setEType(e.target.value as CalendarEventType)}
                className={inputCls}
              >
                {EVENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Recurrence</label>
              <select
                value={eRecurrence}
                onChange={(e) =>
                  setERecurrence(e.target.value as CalendarEvent['recurrenceRule'])
                }
                className={inputCls}
              >
                <option value="none">One-time</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Start</label>
              <input
                type="datetime-local"
                required
                value={eStart}
                onChange={(e) => setEStart(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>End</label>
              <input
                type="datetime-local"
                required
                value={eEnd}
                onChange={(e) => setEEnd(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <div>
            <label className={labelCls}>Subject (optional)</label>
            <select
              value={eSubjectId}
              onChange={(e) => setESubjectId(e.target.value)}
              className={inputCls}
            >
              <option value="">None</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Description (optional)</label>
            <textarea
              rows={2}
              value={eDesc}
              onChange={(e) => setEDesc(e.target.value)}
              className={inputCls}
            />
          </div>
          {editingEvent && (
            <div>
              <label className={labelCls}>Status</label>
              <select
                value={eStatus}
                onChange={(e) => setEStatus(e.target.value as CalendarEvent['status'])}
                className={inputCls}
              >
                <option value="scheduled">Scheduled</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          )}
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setEventModal(false);
                setEditingEvent(null);
              }}
              className={btnSecondary}
            >
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              {editingEvent ? 'Save changes' : 'Save event'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Study Plan modal */}
      <Modal
        open={planModal}
        title={editingPlan ? 'Edit study plan' : 'Add study plan'}
        onClose={() => {
          setPlanModal(false);
          setEditingPlan(null);
        }}
      >
        <form onSubmit={handleSavePlan} className="space-y-3.5">
          <ErrorBanner message={pError} />
          <div>
            <label className={labelCls}>Title</label>
            <input
              required
              autoFocus
              value={pTitle}
              onChange={(e) => setPTitle(e.target.value)}
              placeholder="e.g., Vector Calculus problem set"
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Activity</label>
              <select
                value={pActivity}
                onChange={(e) => setPActivity(e.target.value as ActivityType)}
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
              <label className={labelCls}>Subject (optional)</label>
              <select
                value={pSubjectId}
                onChange={(e) => setPSubjectId(e.target.value)}
                className={inputCls}
              >
                <option value="">None</option>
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
              <label className={labelCls}>Start</label>
              <input
                type="datetime-local"
                required
                value={pStart}
                onChange={(e) => setPStart(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>End</label>
              <input
                type="datetime-local"
                required
                value={pEnd}
                onChange={(e) => setPEnd(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Priority</label>
              <select
                value={pPriority}
                onChange={(e) => setPPriority(e.target.value as Priority)}
                className={inputCls}
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
              </select>
            </div>
            {editingPlan && (
              <div>
                <label className={labelCls}>Status</label>
                <select
                  value={pStatus}
                  onChange={(e) => setPStatus(e.target.value as StudyPlan['status'])}
                  className={inputCls}
                >
                  <option value="planned">Planned</option>
                  <option value="completed">Completed</option>
                  <option value="skipped">Skipped</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            )}
          </div>
          <div>
            <label className={labelCls}>Description (optional)</label>
            <textarea
              rows={2}
              value={pDesc}
              onChange={(e) => setPDesc(e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setPlanModal(false);
                setEditingPlan(null);
              }}
              className={btnSecondary}
            >
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              {editingPlan ? 'Save changes' : 'Save plan'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTaskTarget}
        title="Delete task?"
        message={deleteTaskTarget ? `Delete “${deleteTaskTarget.title}”?` : ''}
        onConfirm={() => {
          if (deleteTaskTarget) db.tasks.delete(deleteTaskTarget.id);
        }}
        onClose={() => setDeleteTaskTarget(null)}
      />
    </div>
  );
}

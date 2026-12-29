import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { ArrowRight, Bell, BookOpen, Check, Clock, ListChecks, Repeat, Target, X } from 'lucide-react';
import { db } from '../core/db';
import { getDimensionLabel, summarizeProgress } from '../core/domain/progress';
import { deriveInstanceDisplayStatus } from '../core/domain/revision';
import {
  computeStudyTotals,
  dateKeyFromISO,
  formatDateDisplay,
  formatDurationShort,
  localDateKey,
  nowISO,
} from '../core/domain/time';
import { resolveProgressSuggestion } from '../core/services/studyActions';
import type { Task } from '../core/types';
import { btnPrimary, btnSecondary, EmptyState, PageHeader, panelCls, ProgressBar } from '../shared/ui';

export function DashboardPage() {
  const today = localDateKey();
  const settings = useLiveQuery(() => db.userSettings.get('default'));
  const subjects = useLiveQuery(() => db.subjects.where('status').equals('active').sortBy('sortOrder'), []) ?? [];
  const topics = useLiveQuery(() => db.topics.where('status').equals('active').toArray(), []) ?? [];
  const progressRows = useLiveQuery(() => db.topicProgress.toArray(), []) ?? [];
  const suggestions = useLiveQuery(() => db.progressSuggestions.where('status').equals('pending').toArray(), []) ?? [];
  const tasks = useLiveQuery(() => db.tasks.toArray(), []) ?? [];
  const sessions = useLiveQuery(() => db.studySessions.toArray(), []) ?? [];
  const segments = useLiveQuery(() => db.studySessionSegments.toArray(), []) ?? [];
  const readingSessions = useLiveQuery(() => db.readingSessions.toArray(), []) ?? [];
  const revInstances = useLiveQuery(() => db.revisionInstances.toArray(), []) ?? [];
  const flashcards = useLiveQuery(() => db.flashcards.toArray(), []) ?? [];
  const exams = useLiveQuery(() => db.examinations.toArray(), []) ?? [];
  const events = useLiveQuery(() => db.calendarEvents.toArray(), []) ?? [];
  const plans = useLiveQuery(() => db.studyPlans.toArray(), []) ?? [];
  const reminders = useLiveQuery(() => db.reminders.orderBy('scheduledAt').toArray(), []) ?? [];
  const books = useLiveQuery(() => db.books.toArray(), []) ?? [];
  const goals = useLiveQuery(() => db.goals.toArray(), []) ?? [];

  const topicMap = new Map(topics.map((t) => [t.id, t]));
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const progressByTopic = new Map(progressRows.map((p) => [p.topicId, p]));

  const todayTotals = computeStudyTotals(
    sessions,
    segments,
    readingSessions,
    (dk) => dk === today
  );

  const dailyGoalMinutes = settings?.defaultDailyGoalMinutes ?? 180;
  const dailyGoalSeconds = dailyGoalMinutes * 60;
  const goalPct = dailyGoalSeconds > 0 ? Math.min(100, Math.round((todayTotals.totalSeconds / dailyGoalSeconds) * 100)) : 0;
  const remainingGoalSec = Math.max(0, dailyGoalSeconds - todayTotals.totalSeconds);

  const openTasks = tasks.filter((t) => t.status !== 'Completed' && t.status !== 'Cancelled');
  const dueTodayTasks = openTasks.filter((t) => t.dueDate === today);
  const overdueTasks = openTasks.filter((t) => t.dueDate && t.dueDate < today);
  const actionableTasks = [...overdueTasks, ...dueTodayTasks]
    .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))
    .slice(0, 6);

  const dueRevisions = revInstances.filter((i) => {
    const st = deriveInstanceDisplayStatus(i, today);
    return st === 'due' || st === 'overdue';
  });
  const overdueRevisions = dueRevisions.filter((i) => deriveInstanceDisplayStatus(i, today) === 'overdue');
  const dueCards = flashcards.filter((c) => !c.nextReviewDate || c.nextReviewDate <= today);

  const upcomingExams = exams
    .filter((e) => e.startDate >= today && e.status !== 'completed')
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .slice(0, 4);

  const todaySchedule = [
    ...events
      .filter((ev) => ev.status === 'scheduled' && dateKeyFromISO(ev.startDateTime) === today)
      .map((ev) => ({
        id: `ev-${ev.id}`,
        title: ev.title,
        kind: ev.eventType,
        start: ev.startDateTime,
        end: ev.endDateTime,
        subjectName: ev.subjectId ? subjectMap.get(ev.subjectId)?.name : undefined,
      })),
    ...plans
      .filter((pl) => pl.status === 'planned' && dateKeyFromISO(pl.scheduledStart) === today)
      .map((pl) => ({
        id: `pl-${pl.id}`,
        title: pl.title,
        kind: pl.activityType,
        start: pl.scheduledStart,
        end: pl.scheduledEnd,
        subjectName: pl.subjectId ? subjectMap.get(pl.subjectId)?.name : undefined,
      })),
  ].sort((a, b) => a.start.localeCompare(b.start));

  const pendingReminders = reminders
    .filter((r) => r.status === 'pending')
    .slice(0, 5);

  const readingBooks = books.filter((b) => b.status === 'reading').slice(0, 4);
  const activeGoals = goals.filter((g) => g.status === 'active').slice(0, 4);

  const continueLearning = topics.filter(
    (t) => progressByTopic.get(t.id)?.coverageStatus === 'partly_covered'
  );
  const readyForRevision = topics.filter((t) => {
    const p = progressByTopic.get(t.id);
    return p?.coverageStatus === 'fully_covered' && p.revisionStatus === 'not_revised';
  });
  const lowConfidence = topics.filter((t) => !!t.confidence && t.confidence <= 2);

  const formattedDate = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  const handleCompleteTask = async (task: Task) => {
    const now = nowISO();
    await db.tasks.update(task.id, {
      status: 'Completed',
      completedAt: now,
      updatedAt: now,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        subtitle={formattedDate}
        actions={
          <>
            <Link to="/sessions" className={btnSecondary}>
              Start timer
            </Link>
            <Link to="/academics" className={btnPrimary}>
              Manage subjects
            </Link>
          </>
        }
      />

      {/* Primary stats — single flat divided panel */}
      <div className={`${panelCls} grid grid-cols-2 lg:grid-cols-4 overflow-hidden`}>
        <Link
          to="/sessions"
          className="p-5 border-b border-r lg:border-b-0 border-[var(--border)] hover:bg-[var(--surface-subtle)] transition-colors"
        >
          <p className="text-xs text-[var(--muted)]">Studied today</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-[var(--text)]">
            {formatDurationShort(todayTotals.totalSeconds)}
          </p>
          <p className="mt-1 text-xs text-[var(--muted)]">Overlap-safe total</p>
        </Link>

        <Link
          to="/planner"
          className="p-5 border-b lg:border-b-0 lg:border-r border-[var(--border)] hover:bg-[var(--surface-subtle)] transition-colors"
        >
          <p className="text-xs text-[var(--muted)]">Tasks due / overdue</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-[var(--text)]">
            {dueTodayTasks.length}
            <span className="text-[var(--muted)] font-normal text-xl"> / </span>
            <span className={overdueTasks.length > 0 ? 'text-[var(--danger)]' : ''}>
              {overdueTasks.length}
            </span>
          </p>
          <p className="mt-1 text-xs text-[var(--muted)]">{openTasks.length} open total</p>
        </Link>

        <Link
          to="/revision"
          className="p-5 border-r border-[var(--border)] hover:bg-[var(--surface-subtle)] transition-colors"
        >
          <p className="text-xs text-[var(--muted)]">Revisions due</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-[var(--text)]">
            {dueRevisions.length}
          </p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            {overdueRevisions.length > 0 ? (
              <span className="text-[var(--danger)]">{overdueRevisions.length} overdue</span>
            ) : (
              'On schedule'
            )}
          </p>
        </Link>

        <Link
          to="/flashcards"
          className="p-5 hover:bg-[var(--surface-subtle)] transition-colors"
        >
          <p className="text-xs text-[var(--muted)]">Flashcards due</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-[var(--text)]">
            {dueCards.length}
          </p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            {subjects.length} subjects · {topics.length} topics
          </p>
        </Link>
      </div>

      {/* Daily Study Goal & Quick Launch */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className={`lg:col-span-5 ${panelCls} p-5 flex flex-col justify-between gap-3`}>
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--text)]">Daily study goal</h2>
            <Link to="/settings" className="text-xs text-[var(--accent-text)] hover:underline">
              Edit goal
            </Link>
          </div>
          <ProgressBar
            label={`${formatDurationShort(todayTotals.totalSeconds)} of ${formatDurationShort(dailyGoalSeconds)}`}
            value={todayTotals.totalSeconds}
            max={dailyGoalSeconds}
            color={goalPct >= 100 ? 'var(--success)' : 'var(--accent)'}
            rightText={`${goalPct}%`}
          />
          <p className="text-xs text-[var(--muted)]">
            {remainingGoalSec === 0
              ? 'Daily target reached.'
              : `${formatDurationShort(remainingGoalSec)} remaining today.`}
          </p>
        </section>

        <section className={`lg:col-span-7 ${panelCls} p-5`}>
          <h2 className="text-sm font-semibold text-[var(--text)] mb-3">Quick launch</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {[
              { to: '/sessions', label: 'Study timer', icon: Clock },
              { to: '/reading', label: 'Log reading', icon: BookOpen },
              { to: '/planner', label: 'Add task', icon: ListChecks },
              { to: '/practice', label: 'Question bank', icon: Target },
              { to: '/revision', label: 'Revision queue', icon: Repeat },
              { to: '/reminders', label: 'Reminders', icon: Bell },
            ].map(({ to, label, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[var(--border)] text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-subtle)] hover:border-[var(--accent)] transition-colors"
              >
                <Icon className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                <span className="truncate">{label}</span>
              </Link>
            ))}
          </div>
        </section>
      </div>

      {/* Pending hybrid progress suggestions */}
      {suggestions.length > 0 && (
        <section className={`${panelCls} p-5`}>
          <div className="flex items-baseline justify-between gap-2 mb-3">
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Progress suggestions ({suggestions.length})
            </h2>
            <span className="text-xs text-[var(--muted)]">
              Activity never overwrites your progress without confirmation
            </span>
          </div>
          <ul className="divide-y divide-[var(--border)]">
            {suggestions.slice(0, 5).map((sug) => {
              const topic = topicMap.get(sug.topicId);
              return (
                <li
                  key={sug.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <Link
                      to={`/topics/${sug.topicId}`}
                      className="text-sm font-medium text-[var(--text)] hover:text-[var(--accent-text)]"
                    >
                      {topic?.title ?? 'Topic'}
                    </Link>
                    <p className="mt-0.5 text-xs text-[var(--muted)]">
                      Suggest setting {sug.dimension} to{' '}
                      <strong className="font-semibold text-[var(--text)]">
                        {getDimensionLabel(sug.dimension, sug.suggestedValue)}
                      </strong>{' '}
                      — {sug.reason}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => resolveProgressSuggestion(sug.id, 'accepted')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-strong)]"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => resolveProgressSuggestion(sug.id, 'dismissed')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]"
                    >
                      <X className="w-3.5 h-3.5" />
                      Dismiss
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Actionable today row: Tasks due/overdue, Today's schedule, Due reminders */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <section className={`${panelCls} p-5`}>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Due &amp; overdue tasks ({actionableTasks.length})
            </h2>
            <Link to="/planner" className="text-xs font-medium text-[var(--accent-text)] hover:underline">
              Planner
            </Link>
          </div>
          {actionableTasks.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">No tasks due today or overdue.</p>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {actionableTasks.map((tk) => {
                const overdue = tk.dueDate && tk.dueDate < today;
                return (
                  <li key={tk.id} className="py-2.5 flex items-start gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleCompleteTask(tk)}
                      aria-label={`Complete ${tk.title}`}
                      className="mt-0.5 w-4 h-4 rounded border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)] shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--text)] truncate">{tk.title}</p>
                      <p className={`text-xs ${overdue ? 'text-[var(--danger)]' : 'text-[var(--muted)]'}`}>
                        {tk.dueDate ? formatDateDisplay(tk.dueDate) : 'Today'}
                        {tk.subjectId && subjectMap.get(tk.subjectId)
                          ? ` · ${subjectMap.get(tk.subjectId)!.name}`
                          : ''}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className={`${panelCls} p-5`}>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Today&apos;s schedule ({todaySchedule.length})
            </h2>
            <Link to="/planner" className="text-xs font-medium text-[var(--accent-text)] hover:underline">
              Timetable
            </Link>
          </div>
          {todaySchedule.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">No classes or study plans scheduled today.</p>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {todaySchedule.slice(0, 6).map((item) => (
                <li key={item.id} className="py-2.5 flex items-baseline justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--text)] truncate">{item.title}</p>
                    <p className="text-xs text-[var(--muted)] truncate">
                      {item.kind}
                      {item.subjectName ? ` · ${item.subjectName}` : ''}
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-[var(--muted)] shrink-0">
                    {new Date(item.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={`${panelCls} p-5`}>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Pending reminders ({pendingReminders.length})
            </h2>
            <Link to="/reminders" className="text-xs font-medium text-[var(--accent-text)] hover:underline">
              Manage
            </Link>
          </div>
          {pendingReminders.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">No pending reminders.</p>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {pendingReminders.map((rem) => (
                <li key={rem.id} className="py-2.5 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--text)] truncate">{rem.title}</p>
                    <p className="text-xs text-[var(--muted)]">
                      {new Date(rem.scheduledAt).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      · {rem.reminderType}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      db.reminders.update(rem.id, { status: 'done', updatedAt: nowISO() })
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded-md border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] shrink-0"
                  >
                    <Check className="w-3 h-3" />
                    Done
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {subjects.length === 0 ? (
        <EmptyState
          title="Start by setting up your subjects"
          description="Your StudyOS V1 database is initialized locally in IndexedDB with zero fabricated stats. Add your subjects, chapters, and topics to unlock progress tracking, revisions, and analytics."
          action={
            <>
              <Link to="/academics" className={btnPrimary}>
                Add first subject
              </Link>
              <Link to="/backup" className={btnSecondary}>
                Import legacy backup
              </Link>
            </>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              {
                title: 'Continue learning',
                empty: 'Partly covered topics appear here.',
                items: continueLearning,
              },
              {
                title: 'Ready for first revision',
                empty: 'Fully covered topics not yet revised appear here.',
                items: readyForRevision,
              },
              {
                title: 'Low confidence',
                empty: 'Topics rated 1 or 2 for confidence appear here.',
                items: lowConfidence,
              },
            ].map((group) => (
              <section key={group.title} className={`${panelCls} p-5`}>
                <h2 className="text-sm font-semibold text-[var(--text)] mb-3">
                  {group.title} ({group.items.length})
                </h2>
                {group.items.length === 0 ? (
                  <p className="text-xs text-[var(--muted)]">{group.empty}</p>
                ) : (
                  <ul className="divide-y divide-[var(--border)]">
                    {group.items.slice(0, 5).map((t) => (
                      <li key={t.id}>
                        <Link
                          to={`/topics/${t.id}`}
                          className="block py-2.5 hover:text-[var(--accent-text)] transition-colors"
                        >
                          <p className="text-sm font-medium text-[var(--text)] truncate">{t.title}</p>
                          <p className="text-xs text-[var(--muted)] truncate">
                            {subjectMap.get(t.subjectId)?.name ?? 'Subject'}
                          </p>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <section className={`lg:col-span-8 ${panelCls} overflow-hidden`}>
              <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)]">
                <h2 className="text-sm font-semibold text-[var(--text)]">
                  Subject progress (5 dimensions)
                </h2>
                <Link
                  to="/academics"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-text)] hover:underline"
                >
                  View all
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              <div className="divide-y divide-[var(--border)]">
                {subjects.map((subject) => {
                  const subTopicIds = topics
                    .filter((t) => t.subjectId === subject.id)
                    .map((t) => t.id);
                  const summary = summarizeProgress(subTopicIds, progressByTopic).filter(
                    (s) =>
                      s.dimension.key === 'coverage' ||
                      s.dimension.key === 'learning' ||
                      s.dimension.key === 'mastery'
                  );
                  return (
                    <Link
                      key={subject.id}
                      to={`/academics/${subject.id}`}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center px-5 py-4 hover:bg-[var(--surface-subtle)] transition-colors"
                    >
                      <div className="sm:col-span-4 min-w-0">
                        <p className="text-sm font-semibold text-[var(--text)] truncate">
                          {subject.name}
                        </p>
                        <p className="text-xs font-mono text-[var(--muted)]">
                          {subTopicIds.length} {subTopicIds.length === 1 ? 'topic' : 'topics'}
                        </p>
                      </div>
                      <div className="sm:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {summary.map((item) => (
                          <ProgressBar
                            key={item.dimension.key}
                            label={item.dimension.label}
                            value={item.met}
                            max={item.total}
                            color={subject.color}
                            rightText={`${item.met}/${item.total}`}
                          />
                        ))}
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>

            <section className={`lg:col-span-4 ${panelCls} p-5`}>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-[var(--text)]">Upcoming exams</h2>
                <Link to="/exams" className="text-xs font-medium text-[var(--accent-text)] hover:underline">
                  Manage
                </Link>
              </div>
              {upcomingExams.length === 0 ? (
                <p className="text-xs text-[var(--muted)]">No upcoming exams scheduled.</p>
              ) : (
                <ul className="divide-y divide-[var(--border)]">
                  {upcomingExams.map((ex) => (
                    <li key={ex.id} className="py-2.5 flex items-baseline justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--text)] truncate">{ex.name}</p>
                        <p className="text-xs text-[var(--muted)]">{ex.examinationType}</p>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-[var(--muted)] shrink-0">
                        {formatDateDisplay(ex.startDate)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}

      {/* Currently Reading & Active Goals */}
      {(readingBooks.length > 0 || activeGoals.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <section className={`${panelCls} p-5 space-y-3`}>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--text)]">Currently reading</h2>
              <Link to="/reading" className="text-xs font-medium text-[var(--accent-text)] hover:underline">
                Reading tracker
              </Link>
            </div>
            {readingBooks.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">No books currently marked as reading.</p>
            ) : (
              <div className="space-y-3">
                {readingBooks.map((book) => (
                  <div key={book.id} className="space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-medium text-[var(--text)] truncate">{book.title}</span>
                      <span className="text-xs font-mono tabular-nums text-[var(--muted)] shrink-0">
                        p. {book.currentPage}
                        {book.totalPages ? ` / ${book.totalPages}` : ''}
                      </span>
                    </div>
                    {book.totalPages && book.totalPages > 0 && (
                      <ProgressBar
                        label={book.author || 'Book'}
                        value={book.currentPage}
                        max={book.totalPages}
                        rightText={`${Math.round((book.currentPage / book.totalPages) * 100)}%`}
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className={`${panelCls} p-5 space-y-3`}>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--text)]">Active goals</h2>
              <Link to="/goals" className="text-xs font-medium text-[var(--accent-text)] hover:underline">
                All goals
              </Link>
            </div>
            {activeGoals.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">No active study goals set.</p>
            ) : (
              <div className="space-y-3">
                {activeGoals.map((g) => (
                  <ProgressBar
                    key={g.id}
                    label={g.title}
                    value={g.currentValue}
                    max={g.targetValue}
                    rightText={`${g.currentValue}/${g.targetValue} ${g.unit}`}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

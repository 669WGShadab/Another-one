import { FormEvent, ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  BookMarked,
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  DatabaseBackup,
  FileText,
  GraduationCap,
  HelpCircle,
  Layers,
  LayoutDashboard,
  Library,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sun,
  Target,
  Timer,
  X,
} from 'lucide-react';
import { db } from '../core/db';
import { saveStudySessionWithSegments } from '../core/services/studyActions';
import { generateId, localDateKey, nowISO } from '../core/domain/time';
import { btnPrimary, btnSecondary, inputCls, labelCls, Modal } from '../shared/ui';

interface NavEntry {
  group?: string;
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavEntry[] = [
  { group: 'Workspace', to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/academics', label: 'My subjects', icon: BookOpen },
  { to: '/resources', label: 'Resources', icon: Library },
  { to: '/planner', label: 'Planner', icon: Calendar },
  { to: '/sessions', label: 'Study timer', icon: Timer },
  { to: '/reading', label: 'Reading', icon: BookMarked },

  { group: 'Learning', to: '/revision', label: 'Revision', icon: RefreshCw },
  { to: '/flashcards', label: 'Flashcards', icon: Layers },
  { to: '/notes', label: 'Notes', icon: FileText },
  { to: '/practice', label: 'Question bank', icon: HelpCircle },
  { to: '/exams', label: 'Exams', icon: GraduationCap },

  { group: 'Insights', to: '/goals', label: 'Goals', icon: Target },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },

  { group: 'System', to: '/reminders', label: 'Reminders', icon: Bell },
  { to: '/settings', label: 'Settings', icon: Settings },
  { to: '/backup', label: 'Backup & Restore', icon: DatabaseBackup },
];

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/academics': 'My subjects',
  '/resources': 'Resources',
  '/planner': 'Planner & Timetable',
  '/sessions': 'Study sessions',
  '/reading': 'Book reading',
  '/revision': 'Revision centre',
  '/flashcards': 'Flashcards',
  '/notes': 'Notes vault',
  '/practice': 'Practice & Question bank',
  '/exams': 'Examinations',
  '/goals': 'Goals',
  '/analytics': 'Analytics',
  '/reminders': 'Reminders',
  '/settings': 'Settings',
  '/backup': 'Backup & Restore',
};

export function AppShell({
  theme,
  onToggleTheme,
  children,
}: {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  children: ReactNode;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('studyos-sidebar') === 'collapsed';
    } catch {
      return false;
    }
  });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Quick-add modal state
  const [qaType, setQaType] = useState<'task' | 'note' | 'card' | 'session'>('task');
  const [qaTitle, setQaTitle] = useState('');
  const [qaBody, setQaBody] = useState('');
  const [qaMinutes, setQaMinutes] = useState('30');
  const [qaSubjectId, setQaSubjectId] = useState('');
  const [qaStatus, setQaStatus] = useState('');

  const subjects = useLiveQuery(() => db.subjects.where('status').equals('active').toArray(), []) ?? [];
  const topics = useLiveQuery(() => db.topics.where('status').equals('active').toArray(), []) ?? [];
  const resources = useLiveQuery(() => db.resources.toArray(), []) ?? [];
  const tasks = useLiveQuery(() => db.tasks.toArray(), []) ?? [];
  const notes = useLiveQuery(() => db.notes.toArray(), []) ?? [];
  const flashcards = useLiveQuery(() => db.flashcards.toArray(), []) ?? [];
  const questions = useLiveQuery(() => db.questions.toArray(), []) ?? [];
  const books = useLiveQuery(() => db.books.toArray(), []) ?? [];
  const exams = useLiveQuery(() => db.examinations.toArray(), []) ?? [];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
        setSearchFocused(false);
        setQuery('');
      }
      const typing =
        e.target instanceof HTMLElement &&
        e.target.matches('input, textarea, select, [contenteditable="true"]');
      if (e.key === '/' && !typing) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toggleCollapse = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem('studyos-sidebar', next ? 'collapsed' : 'open');
    } catch {
      // preference only
    }
  };

  const searchHits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const results: { key: string; title: string; kind: string; to: string }[] = [];

    for (const s of subjects) {
      if (`${s.name} ${s.shortName}`.toLowerCase().includes(q)) {
        results.push({ key: `s-${s.id}`, title: s.name, kind: 'Subject', to: `/academics/${s.id}` });
      }
    }
    for (const t of topics) {
      if (t.title.toLowerCase().includes(q)) {
        results.push({ key: `t-${t.id}`, title: t.title, kind: 'Topic', to: `/topics/${t.id}` });
      }
    }
    for (const r of resources) {
      if (`${r.title} ${r.author} ${r.provider}`.toLowerCase().includes(q)) {
        results.push({ key: `r-${r.id}`, title: r.title, kind: r.resourceType, to: '/resources' });
      }
    }
    for (const tk of tasks) {
      if (tk.title.toLowerCase().includes(q)) {
        results.push({ key: `tk-${tk.id}`, title: tk.title, kind: 'Task', to: '/planner' });
      }
    }
    for (const n of notes) {
      if (`${n.title} ${n.content} ${n.tags.join(' ')}`.toLowerCase().includes(q)) {
        results.push({ key: `n-${n.id}`, title: n.title, kind: 'Note', to: '/notes' });
      }
    }
    for (const c of flashcards) {
      if (`${c.front} ${c.back}`.toLowerCase().includes(q)) {
        results.push({ key: `f-${c.id}`, title: c.front, kind: 'Flashcard', to: '/flashcards' });
      }
    }
    for (const qu of questions) {
      if (qu.questionText.toLowerCase().includes(q)) {
        results.push({ key: `q-${qu.id}`, title: qu.questionText, kind: 'Question', to: '/practice' });
      }
    }
    for (const b of books) {
      if (`${b.title} ${b.author}`.toLowerCase().includes(q)) {
        results.push({ key: `b-${b.id}`, title: b.title, kind: 'Book', to: '/reading' });
      }
    }
    for (const ex of exams) {
      if (ex.name.toLowerCase().includes(q)) {
        results.push({ key: `ex-${ex.id}`, title: ex.name, kind: 'Exam', to: '/exams' });
      }
    }
    return results.slice(0, 14);
  }, [query, subjects, topics, resources, tasks, notes, flashcards, questions, books, exams]);

  const currentCrumb = useMemo(() => {
    const p = location.pathname;
    if (p.startsWith('/academics/')) return 'Subject details';
    if (p.startsWith('/topics/')) return 'Topic workspace';
    return ROUTE_TITLES[p] ?? 'Workspace';
  }, [location.pathname]);

  const handleQuickAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!qaTitle.trim()) return;
    const now = nowISO();
    const title = qaTitle.trim();
    const body = qaBody.trim();
    const subjectId = qaSubjectId || undefined;

    if (qaType === 'task') {
      await db.tasks.add({
        id: generateId(),
        title,
        description: body,
        taskType: 'Assignment',
        subjectId,
        dueDate: localDateKey(),
        priority: 'normal',
        status: 'NotStarted',
        notes: '',
        createdAt: now,
        updatedAt: now,
      });
    } else if (qaType === 'note') {
      await db.notes.add({
        id: generateId(),
        title,
        content: body,
        noteType: 'General',
        subjectId,
        tags: [],
        isFavourite: false,
        createdAt: now,
        updatedAt: now,
      });
    } else if (qaType === 'card') {
      await db.flashcards.add({
        id: generateId(),
        front: title,
        back: body,
        subjectId,
        tags: [],
        difficulty: 'normal',
        currentGapDays: 0,
        createdAt: now,
        updatedAt: now,
      });
    } else {
      const mins = Math.max(1, Number(qaMinutes) || 25);
      const end = new Date();
      const start = new Date(end.getTime() - mins * 60 * 1000);
      await saveStudySessionWithSegments(
        {
          title,
          startTime: start.toISOString(),
          endTime: end.toISOString(),
          durationSeconds: mins * 60,
          recordingMethod: 'Manual',
          status: 'completed',
          notes: body,
        },
        [
          {
            subjectId,
            activityType: 'Reading',
            startTime: start.toISOString(),
            endTime: end.toISOString(),
            durationSeconds: mins * 60,
            notes: body,
            outcome: '',
          },
        ]
      );
    }

    setQaTitle('');
    setQaBody('');
    setQaStatus(`Saved “${title}”.`);
  };

  const renderSidebar = (isMobileDrawer: boolean) => (
    <div className="flex flex-col h-full bg-[var(--rail)] text-[var(--rail-text)] select-none">
      <div className="h-14 px-4 flex items-center justify-between shrink-0">
        <Link
          to="/"
          onClick={() => setDrawerOpen(false)}
          className={`flex items-center gap-2.5 text-white font-bold text-lg tracking-tight ${
            !isMobileDrawer && collapsed ? 'justify-center w-full' : ''
          }`}
        >
          <span className="w-7 h-7 rounded-lg bg-[var(--accent)] text-white grid place-items-center text-sm font-bold shrink-0">
            S
          </span>
          {(isMobileDrawer || !collapsed) && <span className="whitespace-nowrap">StudyOS</span>}
        </Link>
        {isMobileDrawer && (
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close navigation menu"
            className="p-1.5 rounded-lg text-[var(--rail-text)] hover:text-white hover:bg-[var(--rail-active)]"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-2.5 pb-4 space-y-0.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active =
            item.to === '/'
              ? location.pathname === '/'
              : location.pathname === item.to ||
                (item.to === '/academics' &&
                  (location.pathname.startsWith('/academics/') ||
                    location.pathname.startsWith('/topics/')));
          return (
            <div key={item.to}>
              {item.group && (isMobileDrawer || !collapsed) && (
                <p className="mt-4 mb-1 px-2.5 text-[11px] font-medium text-[var(--rail-muted)]">
                  {item.group}
                </p>
              )}
              {item.group && !isMobileDrawer && collapsed && (
                <div className="my-2.5 border-t border-white/10" />
              )}
              <Link
                to={item.to}
                title={item.label}
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
                onClick={() => setDrawerOpen(false)}
                className={`relative flex items-center gap-2.5 min-h-[38px] px-2.5 rounded-lg text-[13.5px] transition-colors whitespace-nowrap ${
                  !isMobileDrawer && collapsed ? 'justify-center px-0' : ''
                } ${
                  active
                    ? 'bg-[var(--rail-active)] text-white font-semibold'
                    : 'text-[var(--rail-text)] hover:bg-[var(--rail-active)]/70 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {(isMobileDrawer || !collapsed) && <span>{item.label}</span>}
              </Link>
            </div>
          );
        })}
      </nav>

      {!isMobileDrawer && (
        <div className="p-2.5 border-t border-white/10 shrink-0">
          <button
            type="button"
            onClick={toggleCollapse}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={`w-full flex items-center gap-2.5 min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-[var(--rail-text)] hover:bg-[var(--rail-active)] hover:text-white transition-colors ${
              collapsed ? 'justify-center px-0' : ''
            }`}
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <>
                <ChevronLeft className="w-4 h-4" />
                <span>Collapse</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[var(--bg)] text-[var(--text)]">
      {/* Desktop sidebar */}
      <aside
        className={`hidden md:block shrink-0 sticky top-0 h-screen transition-[width] duration-200 ${
          collapsed ? 'w-[68px]' : 'w-[232px]'
        }`}
      >
        {renderSidebar(false)}
      </aside>

      {/* Mobile slide-over drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 md:hidden bg-black/50 backdrop-blur-[1px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <aside className="w-[260px] max-w-[82vw] h-full">{renderSidebar(true)}</aside>
        </div>
      )}

      {/* Main content area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 min-h-[56px] px-4 sm:px-6 py-2 flex flex-wrap md:flex-nowrap items-center justify-between gap-3 bg-[var(--surface)] border-b border-[var(--border)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
              className="md:hidden p-1.5 -ml-1.5 rounded-lg border border-[var(--border)] text-[var(--text)]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <nav aria-label="Breadcrumb" className="text-sm text-[var(--muted)] truncate whitespace-nowrap">
              <span className="hidden sm:inline">StudyOS</span>
              <span className="hidden sm:inline mx-1.5 opacity-50">/</span>
              <strong className="font-semibold text-[var(--text)]">{currentCrumb}</strong>
            </nav>
          </div>

          <div className="flex items-center gap-2 ml-auto w-full md:w-auto">
            <div className="relative flex-1 md:flex-none md:w-72">
              <Search className="w-3.5 h-3.5 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="search"
                value={query}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 160)}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search StudyOS"
                placeholder="Search everything ( / )"
                className="w-full pl-8 pr-3 py-1.5 text-sm rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text)] placeholder:text-[var(--muted)]/75"
              />
              {searchFocused && query.trim() && (
                <ul className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 max-h-80 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-lg p-1.5">
                  {searchHits.length === 0 ? (
                    <li className="px-3 py-2 text-xs text-[var(--muted)]">
                      No matches found. Try a shorter keyword.
                    </li>
                  ) : (
                    searchHits.map((hit) => (
                      <li key={hit.key}>
                        <button
                          type="button"
                          onMouseDown={() => {
                            navigate(hit.to);
                            setQuery('');
                            setSearchFocused(false);
                          }}
                          className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left rounded-lg hover:bg-[var(--accent-soft)] transition-colors"
                        >
                          <span className="text-sm text-[var(--text)] truncate">{hit.title}</span>
                          <span className="text-xs text-[var(--muted)] shrink-0">{hit.kind}</span>
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setQaStatus('');
                setQaSubjectId(subjects[0]?.id ?? '');
                setQuickAddOpen(true);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-subtle)] transition-colors shrink-0"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-20">
          {children}
        </main>
      </div>

      <Modal
        open={quickAddOpen}
        title="Quick capture"
        description="Save directly to your local StudyOS database."
        onClose={() => setQuickAddOpen(false)}
      >
        <form onSubmit={handleQuickAdd} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Item type</label>
              <select
                value={qaType}
                onChange={(e) => setQaType(e.target.value as typeof qaType)}
                className={inputCls}
              >
                <option value="task">Task due today</option>
                <option value="note">Note</option>
                <option value="card">Flashcard</option>
                <option value="session">Quick study session</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Subject (optional)</label>
              <select
                value={qaSubjectId}
                onChange={(e) => setQaSubjectId(e.target.value)}
                className={inputCls}
              >
                <option value="">No subject</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className={labelCls}>{qaType === 'card' ? 'Front' : 'Title'}</label>
            <input
              required
              autoFocus
              value={qaTitle}
              onChange={(e) => setQaTitle(e.target.value)}
              placeholder={qaType === 'card' ? 'Question or prompt' : 'Enter title'}
              className={inputCls}
            />
          </div>

          {qaType === 'session' && (
            <div>
              <label className={labelCls}>Duration (minutes)</label>
              <input
                type="number"
                min={1}
                max={480}
                value={qaMinutes}
                onChange={(e) => setQaMinutes(e.target.value)}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>
          )}

          <div>
            <label className={labelCls}>
              {qaType === 'card' ? 'Back (answer)' : 'Notes / details'}
            </label>
            <textarea
              rows={3}
              value={qaBody}
              onChange={(e) => setQaBody(e.target.value)}
              placeholder={qaType === 'card' ? 'Answer' : 'Optional details'}
              className={inputCls}
            />
          </div>

          {qaStatus && (
            <p role="status" className="text-xs font-medium text-[var(--success)] flex items-center gap-1.5">
              <ClipboardCheck className="w-3.5 h-3.5" />
              {qaStatus}
            </p>
          )}

          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setQuickAddOpen(false)} className={btnSecondary}>
              Close
            </button>
            <button type="submit" className={btnPrimary}>
              Save
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

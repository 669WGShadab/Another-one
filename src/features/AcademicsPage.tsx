import { FormEvent, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { Archive, Plus, Search, Trash2, Upload } from 'lucide-react';
import { db } from '../core/db';
import { createDefaultTopicProgress, summarizeProgress } from '../core/domain/progress';
import { generateId, localDateKey, nowISO } from '../core/domain/time';
import { subjectInputSchema } from '../core/schemas';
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
  ProgressBar,
} from '../shared/ui';

const COLORS = ['#5b4bd6', '#0f766e', '#1d4ed8', '#b45309', '#be123c', '#334155'];

export function AcademicsPage() {
  const subjects = useLiveQuery(() => db.subjects.orderBy('sortOrder').toArray(), []) ?? [];
  const years = useLiveQuery(() => db.academicYears.toArray(), []) ?? [];
  const topics = useLiveQuery(() => db.topics.toArray(), []) ?? [];
  const progressRows = useLiveQuery(() => db.topicProgress.toArray(), []) ?? [];

  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'manual' | 'name' | 'coverage'>('manual');
  const [showArchived, setShowArchived] = useState(false);
  const [view, setView] = useState<'grid' | 'list'>(() => {
    try {
      return localStorage.getItem('studyos-view') === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });

  const [modalOpen, setModalOpen] = useState(false);
  const [yearModalOpen, setYearModalOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const [name, setName] = useState('');
  const [shortName, setShortName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState(COLORS[0]);
  const [academicYearId, setAcademicYearId] = useState('');

  const [yearName, setYearName] = useState('');
  const [yearStart, setYearStart] = useState(localDateKey());
  const [yearEnd, setYearEnd] = useState(`${new Date().getFullYear() + 1}-06-30`);

  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState('');
  const [importNotice, setImportNotice] = useState('');

  const progressByTopic = useMemo(
    () => new Map(progressRows.map((p) => [p.topicId, p])),
    [progressRows]
  );

  const visibleSubjects = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = subjects.filter((s) => {
      if (!showArchived && s.status === 'archived') return false;
      if (q) {
        const subTopics = topics.filter((t) => t.subjectId === s.id);
        const hay = `${s.name} ${s.shortName} ${subTopics.map((t) => t.title).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (sort === 'name') return [...list].sort((a, b) => a.name.localeCompare(b.name));
    if (sort === 'coverage') {
      const cov = (sid: string) => {
        const ts = topics.filter((t) => t.subjectId === sid && t.status === 'active');
        if (!ts.length) return 0;
        return ts.filter((t) => progressByTopic.get(t.id)?.coverageStatus === 'fully_covered').length / ts.length;
      };
      return [...list].sort((a, b) => cov(a.id) - cov(b.id));
    }
    return list;
  }, [subjects, topics, query, sort, showArchived, progressByTopic]);

  const handleCreateSubject = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const parsed = subjectInputSchema.safeParse({
      name,
      shortName,
      description,
      color,
      academicYearId: academicYearId || undefined,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid subject details.');
      return;
    }
    const now = nowISO();
    await db.subjects.add({
      id: generateId(),
      name: parsed.data.name,
      shortName: parsed.data.shortName || parsed.data.name.slice(0, 6).toUpperCase(),
      description: parsed.data.description,
      color: parsed.data.color,
      academicYearId: parsed.data.academicYearId,
      sortOrder: subjects.length,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });
    setName('');
    setShortName('');
    setDescription('');
    setModalOpen(false);
  };

  const handleCreateYear = async (e: FormEvent) => {
    e.preventDefault();
    if (!yearName.trim()) return;
    const now = nowISO();
    await db.academicYears.add({
      id: generateId(),
      name: yearName.trim(),
      startDate: yearStart,
      endDate: yearEnd,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });
    setYearName('');
    setYearModalOpen(false);
  };

  const toggleArchive = async (id: string, current: 'active' | 'archived') => {
    await db.subjects.update(id, {
      status: current === 'active' ? 'archived' : 'active',
      updatedAt: nowISO(),
    });
  };

  const handleImportSyllabus = async (e: FormEvent) => {
    e.preventDefault();
    setImportError('');
    setImportNotice('');
    const raw = importText.trim();
    if (!raw) {
      setImportError('Paste a syllabus outline or JSON catalogue first.');
      return;
    }

    type ParsedSubject = {
      name: string;
      shortName?: string;
      catalogueId?: string;
      chapters: { title: string; topics?: string[] }[];
    };

    const parsed: ParsedSubject[] = [];

    if (raw.startsWith('[') || raw.startsWith('{')) {
      try {
        const json = JSON.parse(raw) as unknown;
        const arr = Array.isArray(json)
          ? json
          : Array.isArray((json as { subjects?: unknown[] }).subjects)
          ? (json as { subjects: unknown[] }).subjects
          : [json];

        for (const entry of arr) {
          if (!entry || typeof entry !== 'object') continue;
          const obj = entry as Record<string, unknown>;
          const subName = String(obj.name ?? obj.title ?? '').trim();
          if (!subName) continue;
          const rawChapters = Array.isArray(obj.chapters)
            ? obj.chapters
            : Array.isArray(obj.topics)
            ? obj.topics
            : [];
          const chapters = rawChapters
            .map((ch) => {
              if (typeof ch === 'string') return { title: ch.trim(), topics: [] };
              if (!ch || typeof ch !== 'object') return null;
              const co = ch as Record<string, unknown>;
              const chTitle = String(co.name ?? co.title ?? '').trim();
              if (!chTitle) return null;
              const rawSub = Array.isArray(co.topics) ? co.topics : [];
              const subTopics = rawSub
                .map((st) =>
                  typeof st === 'string'
                    ? st.trim()
                    : st && typeof st === 'object'
                    ? String((st as Record<string, unknown>).name ?? (st as Record<string, unknown>).title ?? '').trim()
                    : ''
                )
                .filter(Boolean);
              return { title: chTitle, topics: subTopics };
            })
            .filter((x): x is { title: string; topics: string[] } => x !== null);

          parsed.push({
            name: subName,
            shortName: typeof obj.shortName === 'string' ? obj.shortName : typeof obj.code === 'string' ? obj.code : undefined,
            catalogueId: typeof obj.id === 'string' ? obj.id : typeof obj.catalogueId === 'string' ? obj.catalogueId : undefined,
            chapters,
          });
        }
      } catch {
        setImportError('Invalid JSON syntax. You can also paste a plain-text outline.');
        return;
      }
    } else {
      let current: ParsedSubject | null = null;
      for (const line of raw.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        if (/^[-*•]\s+/.test(trimmed)) {
          if (!current) {
            setImportError('Put a subject name on a line before listing chapters with "- ".');
            return;
          }
          current.chapters.push({ title: trimmed.replace(/^[-*•]\s+/, '').trim(), topics: [] });
        } else {
          current = { name: trimmed.replace(/:$/, '').trim(), chapters: [] };
          parsed.push(current);
        }
      }
    }

    if (parsed.length === 0) {
      setImportError('No subjects found. Check the format and try again.');
      return;
    }

    const now = nowISO();
    let addedSubjects = 0;
    let addedTopics = 0;

    await db.transaction('rw', [db.subjects, db.topics, db.topicProgress], async () => {
      for (const sub of parsed) {
        const subId = generateId();
        await db.subjects.add({
          id: subId,
          name: sub.name,
          shortName: sub.shortName || sub.name.slice(0, 6).toUpperCase(),
          description: '',
          color: COLORS[(subjects.length + addedSubjects) % COLORS.length],
          sortOrder: subjects.length + addedSubjects,
          status: 'active',
          catalogueId: sub.catalogueId,
          createdAt: now,
          updatedAt: now,
        });
        addedSubjects += 1;

        for (let ci = 0; ci < sub.chapters.length; ci += 1) {
          const ch = sub.chapters[ci];
          const chId = generateId();
          await db.topics.add({
            id: chId,
            subjectId: subId,
            title: ch.title,
            description: '',
            learningObjectives: '',
            priority: 'normal',
            sortOrder: ci,
            status: 'active',
            createdAt: now,
            updatedAt: now,
          });
          await db.topicProgress.add(createDefaultTopicProgress(chId));
          addedTopics += 1;

          for (let ti = 0; ti < (ch.topics?.length ?? 0); ti += 1) {
            const subTopicId = generateId();
            await db.topics.add({
              id: subTopicId,
              subjectId: subId,
              parentTopicId: chId,
              title: ch.topics![ti],
              description: '',
              learningObjectives: '',
              priority: 'normal',
              sortOrder: ti,
              status: 'active',
              createdAt: now,
              updatedAt: now,
            });
            await db.topicProgress.add(createDefaultTopicProgress(subTopicId));
            addedTopics += 1;
          }
        }
      }
    });

    setImportText('');
    setImportOpen(false);
    setImportNotice(`Imported ${addedSubjects} subject${addedSubjects === 1 ? '' : 's'} and ${addedTopics} topic${addedTopics === 1 ? '' : 's'}.`);
  };

  const toggleView = () => {
    const next = view === 'grid' ? 'list' : 'grid';
    setView(next);
    try {
      localStorage.setItem('studyos-view', next);
    } catch {
      // preference only
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="My subjects"
        subtitle="Manage academic years, subjects, units, chapters, and nested topics."
        actions={
          <>
            <button type="button" onClick={() => setYearModalOpen(true)} className={btnSecondary}>
              Academic years ({years.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setImportError('');
                setImportOpen(true);
              }}
              className={btnSecondary}
            >
              <Upload className="w-4 h-4" />
              Import syllabus
            </button>
            <button
              type="button"
              onClick={() => {
                setColor(COLORS[subjects.length % COLORS.length]);
                setModalOpen(true);
              }}
              className={btnPrimary}
            >
              <Plus className="w-4 h-4" />
              New subject
            </button>
          </>
        }
      />

      {importNotice && (
        <div
          role="status"
          className="rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)] px-4 py-3 text-sm"
        >
          {importNotice}
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by subject or topic"
            className={`${inputCls} pl-9`}
          />
        </div>
        <select
          aria-label="Sort subjects"
          value={sort}
          onChange={(e) => setSort(e.target.value as typeof sort)}
          className={`${inputCls} sm:w-44`}
        >
          <option value="manual">My order</option>
          <option value="name">Name</option>
          <option value="coverage">Least covered first</option>
        </select>
        <button type="button" onClick={toggleView} className={btnSecondary}>
          {view === 'grid' ? 'List view' : 'Grid view'}
        </button>
        <button
          type="button"
          onClick={() => setShowArchived((a) => !a)}
          className={btnSecondary}
        >
          {showArchived ? 'Hide archived' : 'Show archived'}
        </button>
      </div>

      {visibleSubjects.length === 0 ? (
        <EmptyState
          title={subjects.length ? 'No subjects match your filter' : 'No subjects yet'}
          description={
            subjects.length
              ? 'Try clearing your search or enabling archived subjects.'
              : 'Add a subject to begin organizing units, chapters, topics, resources, and progress.'
          }
          action={
            <button type="button" onClick={() => setModalOpen(true)} className={btnPrimary}>
              Add first subject
            </button>
          }
        />
      ) : (
        <div className={view === 'list' ? 'space-y-3' : 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4'}>
          {visibleSubjects.map((s) => {
            const subTopics = topics.filter((t) => t.subjectId === s.id && t.status === 'active');
            const summary = summarizeProgress(
              subTopics.map((t) => t.id),
              progressByTopic
            ).filter((x) => x.dimension.key === 'coverage' || x.dimension.key === 'learning');
            const yearLabel = years.find((y) => y.id === s.academicYearId)?.name;

            return (
              <article
                key={s.id}
                className={`${panelCls} p-5 flex flex-col justify-between transition-colors hover:border-[var(--accent)]/40 ${
                  s.status === 'archived' ? 'opacity-70' : ''
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <Link to={`/academics/${s.id}`} className="min-w-0 flex-1 group">
                      <p className="text-xs font-mono text-[var(--muted)]">
                        {s.shortName}
                        {yearLabel ? ` · ${yearLabel}` : ''}
                        {s.status === 'archived' ? ' · Archived' : ''}
                      </p>
                      <h2 className="mt-1 text-base font-semibold text-[var(--text)] group-hover:text-[var(--accent-text)] transition-colors">
                        {s.name}
                      </h2>
                    </Link>
                    <span
                      className="w-2.5 h-2.5 rounded-full mt-1 shrink-0"
                      style={{ backgroundColor: s.color }}
                      aria-hidden="true"
                    />
                  </div>
                  {s.description && (
                    <p className="mt-2 text-xs text-[var(--muted)] line-clamp-2">{s.description}</p>
                  )}
                  <div className="mt-4 space-y-2">
                    {summary.map((item) => (
                      <ProgressBar
                        key={item.dimension.key}
                        label={item.dimension.label}
                        value={item.met}
                        max={item.total}
                        color={s.color}
                      />
                    ))}
                  </div>
                </div>

                <div className="mt-5 pt-3.5 border-t border-[var(--border)] flex items-center justify-between gap-2">
                  <Link
                    to={`/academics/${s.id}`}
                    className="text-xs font-semibold text-[var(--accent-text)] hover:underline whitespace-nowrap"
                  >
                    Open ({subTopics.length} topics)
                  </Link>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => toggleArchive(s.id, s.status)}
                      aria-label={s.status === 'archived' ? 'Restore subject' : 'Archive subject'}
                      className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)]"
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteId(s.id)}
                      aria-label={`Delete ${s.name}`}
                      className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal open={modalOpen} title="New subject" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleCreateSubject} className="space-y-4">
          <ErrorBanner message={error} />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className={labelCls}>Subject name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Physics"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Short code</label>
              <input
                value={shortName}
                onChange={(e) => setShortName(e.target.value)}
                placeholder="PHY"
                className={inputCls}
              />
            </div>
          </div>

          {years.length > 0 && (
            <div>
              <label className={labelCls}>Academic year (optional)</label>
              <select
                value={academicYearId}
                onChange={(e) => setAcademicYearId(e.target.value)}
                className={inputCls}
              >
                <option value="">None</option>
                {years.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className={labelCls}>Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Syllabus scope, papers, or goals"
              className={inputCls}
            />
          </div>

          <div>
            <label className={labelCls}>Subject color</label>
            <div className="flex items-center gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Color ${c}`}
                  className={`w-7 h-7 rounded-full transition-transform ${
                    color === c ? 'ring-2 ring-offset-2 ring-[var(--accent)] scale-105' : 'opacity-80'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              Create subject
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={yearModalOpen} title="Academic years" onClose={() => setYearModalOpen(false)}>
        <div className="space-y-4">
          {years.length > 0 && (
            <ul className="divide-y divide-[var(--border)]">
              {years.map((y) => (
                <li key={y.id} className="py-2 flex items-center justify-between text-sm">
                  <span className="font-medium text-[var(--text)]">{y.name}</span>
                  <span className="text-xs font-mono tabular-nums text-[var(--muted)]">
                    {y.startDate} → {y.endDate}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={handleCreateYear} className="space-y-3 pt-2 border-t border-[var(--border)]">
            <div>
              <label className={labelCls}>New academic year / term</label>
              <input
                required
                value={yearName}
                onChange={(e) => setYearName(e.target.value)}
                placeholder="HSC 2026–2027"
                className={inputCls}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Start date</label>
                <input type="date" value={yearStart} onChange={(e) => setYearStart(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>End date</label>
                <input type="date" value={yearEnd} onChange={(e) => setYearEnd(e.target.value)} className={inputCls} />
              </div>
            </div>
            <div className="flex justify-end">
              <button type="submit" className={btnPrimary}>Add year</button>
            </div>
          </form>
        </div>
      </Modal>

      <Modal
        open={importOpen}
        title="Import syllabus or catalogue"
        description="Paste a plain-text outline or JSON catalogue (subjects, chapters, and nested topics)."
        onClose={() => setImportOpen(false)}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleImportSyllabus} className="space-y-3.5">
          <ErrorBanner message={importError} />
          <div>
            <label className={labelCls}>Syllabus outline or JSON</label>
            <textarea
              rows={10}
              autoFocus
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder={`Physics 1st Paper\n- Physical World and Measurement\n- Vector\n- Dynamics\n\nChemistry 1st Paper\n- Safe Use of Laboratory\n- Qualitative Chemistry`}
              className={`${inputCls} font-mono text-xs`}
            />
          </div>
          <p className="text-xs text-[var(--muted)]">
            Plain text: put each subject on its own line and list chapters starting with &ldquo;- &rdquo;.
            JSON: paste an array of subjects with <span className="font-mono">name</span> and{' '}
            <span className="font-mono">chapters</span>.
          </p>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setImportOpen(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              Import into My subjects
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteId !== null}
        title="Delete subject permanently?"
        message="To keep historical records intact, consider archiving instead. Deleting removes the subject entry from active lists."
        confirmLabel="Delete subject"
        onConfirm={async () => {
          if (deleteId) {
            await db.subjects.delete(deleteId);
          }
        }}
        onClose={() => setDeleteId(null)}
      />
    </div>
  );
}

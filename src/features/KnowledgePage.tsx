import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { db } from '../core/db';
import { reviewFlashcard } from '../core/services/studyActions';
import { formatDateDisplay, generateId, localDateKey, nowISO } from '../core/domain/time';
import type { Flashcard, Note, NoteType, Priority, RecallRating, StudyGoal } from '../core/types';
import {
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
  SafeMarkdown,
  TabBar,
} from '../shared/ui';

const NOTE_TYPES: NoteType[] = [
  'General',
  'Definition',
  'Explanation',
  'Formula',
  'Summary',
  'LectureNote',
  'Research',
  'Other',
];

export function NotesPage() {
  const notes = useLiveQuery(() => db.notes.orderBy('updatedAt').reverse().toArray(), []) ?? [];
  const subjects = useLiveQuery(() => db.subjects.where('status').equals('active').toArray(), []) ?? [];
  const topics = useLiveQuery(() => db.topics.where('status').equals('active').toArray(), []) ?? [];

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | NoteType>('all');
  const [subjectFilter, setSubjectFilter] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [favOnly, setFavOnly] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [preview, setPreview] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Note | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [noteType, setNoteType] = useState<NoteType>('General');
  const [subjectId, setSubjectId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [tags, setTags] = useState('');
  const [splitPreview, setSplitPreview] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Note | null>(null);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const topicMap = useMemo(() => new Map(topics.map((t) => [t.id, t])), [topics]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const n of notes) {
      for (const t of n.tags) {
        if (t.trim()) set.add(t.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [notes]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notes.filter((n) => {
      if (favOnly && !n.isFavourite) return false;
      if (typeFilter !== 'all' && n.noteType !== typeFilter) return false;
      if (subjectFilter && n.subjectId !== subjectFilter) return false;
      if (tagFilter && !n.tags.includes(tagFilter)) return false;
      if (q && !`${n.title} ${n.content} ${n.tags.join(' ')}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [notes, search, typeFilter, subjectFilter, tagFilter, favOnly]);

  const activeNote = filtered.find((n) => n.id === selectedId) ?? filtered[0] ?? null;
  const availableTopics = topics.filter((t) => !subjectId || t.subjectId === subjectId);

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setContent('');
    setNoteType('General');
    setSubjectId(subjectFilter || '');
    setTopicId('');
    setTags('');
    setSplitPreview(false);
    setModalOpen(true);
  };

  const openEdit = (n: Note) => {
    setEditing(n);
    setTitle(n.title);
    setContent(n.content);
    setNoteType(n.noteType);
    setSubjectId(n.subjectId ?? '');
    setTopicId(n.topicId ?? '');
    setTags(n.tags.join(', '));
    setSplitPreview(false);
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const now = nowISO();
    const tagList = tags
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (editing) {
      await db.notes.update(editing.id, {
        title: title.trim(),
        content,
        noteType,
        subjectId: subjectId || undefined,
        topicId: topicId || undefined,
        tags: tagList,
        updatedAt: now,
      });
    } else {
      const id = generateId();
      await db.notes.add({
        id,
        title: title.trim(),
        content,
        noteType,
        subjectId: subjectId || undefined,
        topicId: topicId || undefined,
        tags: tagList,
        isFavourite: false,
        createdAt: now,
        updatedAt: now,
      });
      setSelectedId(id);
    }
    setModalOpen(false);
  };

  const wordCount = (text: string) =>
    text.trim() ? text.trim().split(/\s+/).length : 0;

  return (
    <div>
      <PageHeader
        title="Notes vault"
        subtitle="Markdown-friendly study notes, formulas, definitions, and summaries."
        actions={
          <button type="button" onClick={openCreate} className={btnPrimary}>
            <Plus className="w-4 h-4" />
            New note
          </button>
        }
      />

      <div className="space-y-2.5 mb-5">
        <div className="flex flex-wrap gap-2.5">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search notes or tags"
            className={`${inputCls} sm:max-w-xs`}
          />
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | NoteType)}
            className={`${inputCls} sm:w-40`}
          >
            <option value="all">All types</option>
            {NOTE_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className={`${inputCls} sm:w-48`}
          >
            <option value="">All subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-pressed={favOnly}
            onClick={() => setFavOnly((v) => !v)}
            className={favOnly ? btnPrimary : btnSecondary}
          >
            <Star className="w-3.5 h-3.5" />
            Favourites
          </button>
        </div>

        {allTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[var(--muted)]">Tag filter:</span>
            {tagFilter && (
              <button
                type="button"
                onClick={() => setTagFilter('')}
                className="font-medium text-[var(--accent-text)] hover:underline"
              >
                All tags
              </button>
            )}
            {allTags.map((tg) => (
              <button
                key={tg}
                type="button"
                onClick={() => setTagFilter(tagFilter === tg ? '' : tg)}
                className={`px-2 py-0.5 rounded-md border transition-colors ${
                  tagFilter === tg
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-medium'
                    : 'border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                #{tg}
              </button>
            ))}
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={notes.length === 0 ? 'No notes yet' : 'No notes match your filters'}
          description={
            notes.length === 0
              ? 'Capture clean summaries, formulas, definitions, and lecture notes locally.'
              : 'Adjust search, subject, type, or tag filters to find your notes.'
          }
          action={
            notes.length === 0 ? (
              <button type="button" onClick={openCreate} className={btnPrimary}>
                <Plus className="w-4 h-4" />
                Create note
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className={`${panelCls} divide-y divide-[var(--border)] lg:col-span-1 max-h-[65vh] overflow-y-auto`}>
            {filtered.map((n) => {
              const selected = activeNote?.id === n.id;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => setSelectedId(n.id)}
                  className={`w-full text-left p-4 transition-colors ${
                    selected ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--text)] truncate">
                      {n.title}
                    </span>
                    {n.isFavourite && (
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400 shrink-0" />
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--muted)] truncate">
                    {n.noteType}
                    {n.subjectId && subjectMap.get(n.subjectId)
                      ? ` · ${subjectMap.get(n.subjectId)!.name}`
                      : ''}
                    {n.topicId && topicMap.get(n.topicId)
                      ? ` · ${topicMap.get(n.topicId)!.title}`
                      : ''}
                  </p>
                </button>
              );
            })}
          </div>

          {activeNote && (
            <div className={`${panelCls} p-5 sm:p-6 lg:col-span-2`}>
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[var(--border)]">
                <div className="min-w-0">
                  <h2 className="text-lg font-bold text-[var(--text)]">{activeNote.title}</h2>
                  <p className="mt-0.5 text-xs text-[var(--muted)]">
                    {activeNote.noteType}
                    {activeNote.subjectId && subjectMap.get(activeNote.subjectId)
                      ? ` · ${subjectMap.get(activeNote.subjectId)!.name}`
                      : ''}
                    {activeNote.topicId && topicMap.get(activeNote.topicId)
                      ? ` · ${topicMap.get(activeNote.topicId)!.title}`
                      : ''}
                    {` · ${wordCount(activeNote.content)} words · Updated ${new Date(activeNote.updatedAt).toLocaleString()}`}
                  </p>
                  {activeNote.tags.length > 0 && (
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      Tags: {activeNote.tags.join(', ')}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPreview((v) => !v)}
                    className={btnSecondary}
                  >
                    {preview ? 'Raw text' : 'Formatted'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      db.notes.update(activeNote.id, {
                        isFavourite: !activeNote.isFavourite,
                        updatedAt: nowISO(),
                      })
                    }
                    aria-label="Toggle favourite"
                    className="p-2 rounded-lg border border-[var(--border)] text-[var(--muted)] hover:text-amber-500"
                  >
                    <Star
                      className={`w-4 h-4 ${
                        activeNote.isFavourite ? 'fill-amber-400 text-amber-400' : ''
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(activeNote)}
                    aria-label="Edit note"
                    className="p-2 rounded-lg border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(activeNote)}
                    aria-label="Delete note"
                    className="p-2 rounded-lg border border-[var(--border)] text-[var(--muted)] hover:text-[var(--danger)]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="mt-4">
                {preview ? (
                  <SafeMarkdown content={activeNote.content || '*Empty note*'} />
                ) : (
                  <pre className="whitespace-pre-wrap text-sm font-mono text-[var(--text)]">
                    {activeNote.content}
                  </pre>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? 'Edit note' : 'New note'}
        onClose={() => setModalOpen(false)}
        maxWidth={splitPreview ? 'max-w-4xl' : 'max-w-2xl'}
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          <div>
            <label className={labelCls}>Title</label>
            <input required autoFocus value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Note type</label>
              <select value={noteType} onChange={(e) => setNoteType(e.target.value as NoteType)} className={inputCls}>
                {NOTE_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Subject (optional)</label>
              <select
                value={subjectId}
                onChange={(e) => {
                  setSubjectId(e.target.value);
                  setTopicId('');
                }}
                className={inputCls}
              >
                <option value="">None</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Topic (optional)</label>
              <select
                value={topicId}
                onChange={(e) => setTopicId(e.target.value)}
                disabled={!subjectId || availableTopics.length === 0}
                className={inputCls}
              >
                <option value="">None</option>
                {availableTopics.map((t) => (
                  <option key={t.id} value={t.id}>{t.title}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className={labelCls}>Tags (comma-separated)</label>
            <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="optics, formula" className={inputCls} />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-[var(--muted)]">
                Content (supports # headings, **bold**, `code`, lists)
              </label>
              <button
                type="button"
                onClick={() => setSplitPreview((v) => !v)}
                className="text-xs font-medium text-[var(--accent-text)] hover:underline"
              >
                {splitPreview ? 'Hide live preview' : 'Show split preview'}
              </button>
            </div>
            <div className={splitPreview ? 'grid grid-cols-1 md:grid-cols-2 gap-3' : ''}>
              <textarea
                rows={10}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                className={`${inputCls} font-mono text-xs`}
              />
              {splitPreview && (
                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3 max-h-64 overflow-y-auto">
                  <SafeMarkdown content={content || '*Preview appears here*'} />
                </div>
              )}
            </div>
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>{editing ? 'Save note' : 'Create note'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete note?"
        message={deleteTarget ? `Delete “${deleteTarget.title}”?` : ''}
        onConfirm={() => {
          if (deleteTarget) db.notes.delete(deleteTarget.id);
        }}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export function FlashcardsPage() {
  const cards = useLiveQuery(() => db.flashcards.toArray(), []) ?? [];
  const reviews = useLiveQuery(() => db.flashcardReviews.toArray(), []) ?? [];
  const subjects = useLiveQuery(() => db.subjects.where('status').equals('active').toArray(), []) ?? [];
  const topics = useLiveQuery(() => db.topics.where('status').equals('active').toArray(), []) ?? [];
  const todayKey = localDateKey();

  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('');
  const [difficultyFilter, setDifficultyFilter] = useState<'' | Priority>('');
  const [dueOnly, setDueOnly] = useState(false);

  const [reviewing, setReviewing] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Flashcard | null>(null);
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [tags, setTags] = useState('');
  const [difficulty, setDifficulty] = useState<Priority>('normal');
  const [deleteTarget, setDeleteTarget] = useState<Flashcard | null>(null);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const topicMap = useMemo(() => new Map(topics.map((t) => [t.id, t])), [topics]);
  const reviewCountMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of reviews) {
      m.set(r.flashcardId, (m.get(r.flashcardId) ?? 0) + 1);
    }
    return m;
  }, [reviews]);

  const filteredCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cards.filter((c) => {
      if (subjectFilter && c.subjectId !== subjectFilter) return false;
      if (difficultyFilter && c.difficulty !== difficultyFilter) return false;
      if (dueOnly && c.nextReviewDate && c.nextReviewDate > todayKey) return false;
      if (q && !`${c.front} ${c.back} ${c.tags.join(' ')}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [cards, search, subjectFilter, difficultyFilter, dueOnly, todayKey]);

  const dueCards = useMemo(
    () =>
      cards.filter(
        (c) =>
          (!c.nextReviewDate || c.nextReviewDate <= todayKey) &&
          (!subjectFilter || c.subjectId === subjectFilter)
      ),
    [cards, todayKey, subjectFilter]
  );

  const currentCard = reviewing ? dueCards[0] ?? null : null;

  useEffect(() => {
    if (!reviewing || !currentCard) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.matches('input, textarea, select')) return;
      if (e.key === ' ') {
        e.preventDefault();
        setFlipped((v) => !v);
      } else if (flipped) {
        const map: Record<string, RecallRating> = { '1': 'again', '2': 'hard', '3': 'good', '4': 'easy' };
        const rating = map[e.key];
        if (rating) {
          reviewFlashcard(currentCard.id, rating);
          setFlipped(false);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [reviewing, currentCard, flipped]);

  const openCreate = () => {
    setEditing(null);
    setFront('');
    setBack('');
    setSubjectId(subjectFilter || '');
    setTopicId('');
    setTags('');
    setDifficulty('normal');
    setModalOpen(true);
  };

  const openEdit = (c: Flashcard) => {
    setEditing(c);
    setFront(c.front);
    setBack(c.back);
    setSubjectId(c.subjectId ?? '');
    setTopicId(c.topicId ?? '');
    setTags(c.tags.join(', '));
    setDifficulty(c.difficulty);
    setModalOpen(true);
  };

  const handleSaveCard = async (e: FormEvent) => {
    e.preventDefault();
    if (!front.trim() || !back.trim()) return;
    const now = nowISO();
    const tagList = tags
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (editing) {
      await db.flashcards.update(editing.id, {
        front: front.trim(),
        back: back.trim(),
        subjectId: subjectId || undefined,
        topicId: topicId || undefined,
        tags: tagList,
        difficulty,
        updatedAt: now,
      });
    } else {
      await db.flashcards.add({
        id: generateId(),
        front: front.trim(),
        back: back.trim(),
        subjectId: subjectId || undefined,
        topicId: topicId || undefined,
        tags: tagList,
        difficulty,
        currentGapDays: 0,
        createdAt: now,
        updatedAt: now,
      });
    }
    setModalOpen(false);
    setEditing(null);
  };

  const availableTopics = topics.filter((t) => !subjectId || t.subjectId === subjectId);

  return (
    <div>
      <PageHeader
        title="Flashcards"
        subtitle={`${dueCards.length} due for review · ${cards.length} total cards · ${reviews.length} total reviews`}
        actions={
          <>
            {dueCards.length > 0 && !reviewing && (
              <button
                type="button"
                onClick={() => {
                  setReviewing(true);
                  setFlipped(false);
                }}
                className={btnSecondary}
              >
                Start review ({dueCards.length})
              </button>
            )}
            <button type="button" onClick={openCreate} className={btnPrimary}>
              <Plus className="w-4 h-4" />
              Add card
            </button>
          </>
        }
      />

      {!reviewing && (
        <div className="flex flex-wrap gap-2.5 mb-5">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search prompt, answer, or tags"
            className={`${inputCls} sm:max-w-xs`}
          />
          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className={`${inputCls} sm:w-48`}
          >
            <option value="">All subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <select
            value={difficultyFilter}
            onChange={(e) => setDifficultyFilter(e.target.value as '' | Priority)}
            className={`${inputCls} sm:w-36`}
          >
            <option value="">All difficulties</option>
            <option value="low">Low</option>
            <option value="normal">Normal</option>
            <option value="high">High</option>
          </select>
          <button
            type="button"
            aria-pressed={dueOnly}
            onClick={() => setDueOnly((v) => !v)}
            className={dueOnly ? btnPrimary : btnSecondary}
          >
            Due only
          </button>
        </div>
      )}

      {reviewing && currentCard ? (
        <div className={`${panelCls} p-8 max-w-xl mx-auto text-center space-y-6`}>
          <p className="text-xs text-[var(--muted)]">
            {dueCards.length} remaining · Press Space to flip, 1–4 to rate
          </p>
          <button
            type="button"
            onClick={() => setFlipped((v) => !v)}
            className="w-full min-h-[180px] rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-6 flex flex-col items-center justify-center gap-2 text-left"
          >
            <span className="text-xs text-[var(--muted)]">{flipped ? 'Answer' : 'Prompt'}</span>
            <span className="text-lg font-medium text-[var(--text)] text-center whitespace-pre-wrap">
              {flipped ? currentCard.back : currentCard.front}
            </span>
          </button>
          {flipped ? (
            <div className="grid grid-cols-4 gap-2">
              {(['again', 'hard', 'good', 'easy'] as RecallRating[]).map((r, idx) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    reviewFlashcard(currentCard.id, r);
                    setFlipped(false);
                  }}
                  className={r === 'good' ? btnPrimary : btnSecondary}
                >
                  {idx + 1}. {r}
                </button>
              ))}
            </div>
          ) : (
            <button type="button" onClick={() => setFlipped(true)} className={btnPrimary}>
              Show answer
            </button>
          )}
          <div>
            <button type="button" onClick={() => setReviewing(false)} className="text-xs text-[var(--muted)] hover:underline">
              Exit review
            </button>
          </div>
        </div>
      ) : filteredCards.length === 0 ? (
        <EmptyState
          title={cards.length === 0 ? 'No flashcards yet' : 'No matching flashcards'}
          description={
            cards.length === 0
              ? 'Create prompt/answer cards for active recall using spaced repetition.'
              : 'Clear or adjust your filters to view cards.'
          }
          action={
            cards.length === 0 ? (
              <button type="button" onClick={openCreate} className={btnPrimary}>
                <Plus className="w-4 h-4" />
                Add first card
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className={`${panelCls} divide-y divide-[var(--border)]`}>
          {filteredCards.map((c) => {
            const sub = c.subjectId ? subjectMap.get(c.subjectId) : undefined;
            const top = c.topicId ? topicMap.get(c.topicId) : undefined;
            const revCount = reviewCountMap.get(c.id) ?? 0;
            const isDue = !c.nextReviewDate || c.nextReviewDate <= todayKey;
            return (
              <div key={c.id} className="p-4 flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-medium text-[var(--text)]">{c.front}</p>
                  <p className="text-xs text-[var(--muted)] whitespace-pre-wrap">{c.back}</p>
                  <p className="text-xs text-[var(--muted)]">
                    <span className={isDue ? 'text-[var(--accent-text)] font-medium' : ''}>
                      {c.nextReviewDate ? `Next: ${formatDateDisplay(c.nextReviewDate)}` : 'New card'}
                    </span>
                    {` · ${c.difficulty} · Gap ${c.currentGapDays}d · ${revCount} ${revCount === 1 ? 'review' : 'reviews'}`}
                    {sub ? ` · ${sub.name}` : ''}
                    {top ? ` · ${top.title}` : ''}
                  </p>
                  {c.tags.length > 0 && (
                    <p className="text-xs text-[var(--muted)]">Tags: {c.tags.join(', ')}</p>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(c)}
                    aria-label="Edit flashcard"
                    className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)]"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(c)}
                    aria-label="Delete flashcard"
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

      <Modal
        open={modalOpen}
        title={editing ? 'Edit flashcard' : 'Add flashcard'}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
        }}
      >
        <form onSubmit={handleSaveCard} className="space-y-3.5">
          <div>
            <label className={labelCls}>Front (prompt)</label>
            <textarea required rows={2} value={front} onChange={(e) => setFront(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Back (answer)</label>
            <textarea required rows={3} value={back} onChange={(e) => setBack(e.target.value)} className={inputCls} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Subject</label>
              <select
                value={subjectId}
                onChange={(e) => {
                  setSubjectId(e.target.value);
                  setTopicId('');
                }}
                className={inputCls}
              >
                <option value="">None</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Topic</label>
              <select
                value={topicId}
                onChange={(e) => setTopicId(e.target.value)}
                disabled={!subjectId || availableTopics.length === 0}
                className={inputCls}
              >
                <option value="">None</option>
                {availableTopics.map((t) => (
                  <option key={t.id} value={t.id}>{t.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Difficulty</label>
              <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as Priority)} className={inputCls}>
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
              </select>
            </div>
          </div>
          <div>
            <label className={labelCls}>Tags (comma-separated)</label>
            <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="definition, theorem" className={inputCls} />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                setEditing(null);
              }}
              className={btnSecondary}
            >
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              {editing ? 'Save changes' : 'Save card'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete flashcard?"
        message="This permanently removes the flashcard."
        onConfirm={() => {
          if (deleteTarget) db.flashcards.delete(deleteTarget.id);
        }}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export function GoalsPage() {
  const goals = useLiveQuery(() => db.goals.toArray(), []) ?? [];
  const subjects = useLiveQuery(() => db.subjects.where('status').equals('active').toArray(), []) ?? [];
  const today = localDateKey();

  const [statusFilter, setStatusFilter] = useState<'all' | StudyGoal['status']>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StudyGoal | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [currentValue, setCurrentValue] = useState('0');
  const [targetValue, setTargetValue] = useState('10');
  const [unit, setUnit] = useState('chapters');
  const [targetDate, setTargetDate] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [status, setStatus] = useState<StudyGoal['status']>('active');
  const [customDeltas, setCustomDeltas] = useState<Record<string, string>>({});
  const [deleteTarget, setDeleteTarget] = useState<StudyGoal | null>(null);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const filteredGoals = useMemo(
    () => (statusFilter === 'all' ? goals : goals.filter((g) => g.status === statusFilter)),
    [goals, statusFilter]
  );

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setDescription('');
    setCurrentValue('0');
    setTargetValue('10');
    setUnit('chapters');
    setTargetDate('');
    setSubjectId('');
    setStatus('active');
    setModalOpen(true);
  };

  const openEdit = (g: StudyGoal) => {
    setEditing(g);
    setTitle(g.title);
    setDescription(g.description);
    setCurrentValue(String(g.currentValue));
    setTargetValue(String(g.targetValue));
    setUnit(g.unit);
    setTargetDate(g.targetDate ?? '');
    setSubjectId(g.subjectId ?? '');
    setStatus(g.status);
    setModalOpen(true);
  };

  const handleSaveGoal = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const now = nowISO();
    const target = Math.max(1, Number(targetValue) || 1);
    const current = Math.max(0, Math.min(target, Number(currentValue) || 0));
    const derivedStatus: StudyGoal['status'] =
      status === 'archived' ? 'archived' : current >= target ? 'completed' : status;
    const payload = {
      title: title.trim(),
      description: description.trim(),
      subjectId: subjectId || undefined,
      targetDate: targetDate || undefined,
      currentValue: current,
      targetValue: target,
      unit: unit.trim() || 'units',
      status: derivedStatus,
      updatedAt: now,
    };
    if (editing) {
      await db.goals.update(editing.id, payload);
    } else {
      await db.goals.add({
        id: generateId(),
        ...payload,
        createdAt: now,
      });
    }
    setModalOpen(false);
    setEditing(null);
  };

  const adjustGoal = async (g: StudyGoal, delta: number) => {
    const next = Math.max(0, Math.min(g.targetValue, g.currentValue + delta));
    await db.goals.update(g.id, {
      currentValue: next,
      status: g.status === 'archived' ? 'archived' : next >= g.targetValue ? 'completed' : 'active',
      updatedAt: nowISO(),
    });
  };

  const activeCount = goals.filter((g) => g.status === 'active').length;
  const completedCount = goals.filter((g) => g.status === 'completed').length;
  const archivedCount = goals.filter((g) => g.status === 'archived').length;

  return (
    <div>
      <PageHeader
        title="Goals"
        subtitle="Track measurable academic targets and milestones."
        actions={
          <button type="button" onClick={openCreate} className={btnPrimary}>
            <Plus className="w-4 h-4" />
            Add goal
          </button>
        }
      />

      <TabBar
        value={statusFilter}
        onChange={setStatusFilter}
        tabs={[
          { id: 'all', label: `All (${goals.length})` },
          { id: 'active', label: `Active (${activeCount})` },
          { id: 'completed', label: `Completed (${completedCount})` },
          { id: 'archived', label: `Archived (${archivedCount})` },
        ]}
      />

      {filteredGoals.length === 0 ? (
        <EmptyState
          title={goals.length === 0 ? 'No goals set yet' : 'No goals in this status'}
          description={
            goals.length === 0
              ? 'Set concrete targets like chapters completed, practice papers solved, or study hours logged.'
              : 'Switch status tabs or add a new study goal.'
          }
          action={
            goals.length === 0 ? (
              <button type="button" onClick={openCreate} className={btnPrimary}>
                <Plus className="w-4 h-4" />
                Add first goal
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredGoals.map((g) => {
            const sub = g.subjectId ? subjectMap.get(g.subjectId) : undefined;
            const overdue = g.status === 'active' && g.targetDate && g.targetDate < today;
            const customVal = customDeltas[g.id] ?? '';
            return (
              <div key={g.id} className={`${panelCls} p-5 space-y-4`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-[15px] font-semibold text-[var(--text)]">{g.title}</h2>
                    <p className="text-xs text-[var(--muted)] mt-0.5">
                      <span className="capitalize">{g.status}</span>
                      {sub ? ` · ${sub.name}` : ''}
                      {g.targetDate ? (
                        <span className={overdue ? 'text-[var(--danger)]' : ''}>
                          {' '}· Due {formatDateDisplay(g.targetDate)}{overdue ? ' (overdue)' : ''}
                        </span>
                      ) : ''}
                    </p>
                    {g.description && (
                      <p className="text-xs text-[var(--muted)] mt-1.5 whitespace-pre-wrap">
                        {g.description}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEdit(g)}
                      aria-label="Edit goal"
                      className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)]"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(g)}
                      aria-label="Delete goal"
                      className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <ProgressBar
                  label={g.unit}
                  value={g.currentValue}
                  max={g.targetValue}
                  color={g.status === 'completed' ? 'var(--success)' : undefined}
                  rightText={`${g.currentValue} / ${g.targetValue} ${g.unit} (${Math.round((g.currentValue / g.targetValue) * 100)}%)`}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => adjustGoal(g, -1)} className={btnSecondary}>
                    −1
                  </button>
                  <button type="button" onClick={() => adjustGoal(g, 1)} className={btnPrimary}>
                    +1
                  </button>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const delta = Number(customVal);
                      if (!Number.isNaN(delta) && delta !== 0) {
                        void adjustGoal(g, delta);
                        setCustomDeltas((prev) => ({ ...prev, [g.id]: '' }));
                      }
                    }}
                    className="flex items-center gap-1.5 ml-auto"
                  >
                    <input
                      type="number"
                      step="any"
                      value={customVal}
                      onChange={(e) =>
                        setCustomDeltas((prev) => ({ ...prev, [g.id]: e.target.value }))
                      }
                      placeholder="+/− qty"
                      aria-label="Custom progress delta"
                      className="w-24 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-mono tabular-nums text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                    />
                    <button type="submit" className={btnSecondary}>
                      Apply
                    </button>
                  </form>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? 'Edit study goal' : 'Add study goal'}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
        }}
      >
        <form onSubmit={handleSaveGoal} className="space-y-3.5">
          <div>
            <label className={labelCls}>Title</label>
            <input required autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g., Complete Calculus problem sets" className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Description (optional)</label>
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Why this milestone matters or what counts toward it" className={inputCls} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Current</label>
              <input type="number" min={0} step="any" value={currentValue} onChange={(e) => setCurrentValue(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
            </div>
            <div>
              <label className={labelCls}>Target</label>
              <input type="number" min={1} step="any" required value={targetValue} onChange={(e) => setTargetValue(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
            </div>
            <div>
              <label className={labelCls}>Unit</label>
              <input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="chapters, hours, papers" className={inputCls} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Target date</label>
              <input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Subject</label>
              <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className={inputCls}>
                <option value="">None</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Status</label>
              <select value={status} onChange={(e) => setStatus(e.target.value as StudyGoal['status'])} className={inputCls}>
                <option value="active">Active</option>
                <option value="completed">Completed</option>
                <option value="archived">Archived</option>
              </select>
            </div>
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                setEditing(null);
              }}
              className={btnSecondary}
            >
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              {editing ? 'Save changes' : 'Save goal'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete goal?"
        message={deleteTarget ? `Delete “${deleteTarget.title}”?` : ''}
        onConfirm={() => {
          if (deleteTarget) db.goals.delete(deleteTarget.id);
        }}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}

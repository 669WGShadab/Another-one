import { FormEvent, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BookOpen, Pencil, Plus, Trash2 } from 'lucide-react';
import { db } from '../core/db';
import { saveReadingSession } from '../core/services/studyActions';
import {
  dateKeyFromISO,
  formatDateDisplay,
  formatDurationShort,
  generateId,
  localDateKey,
  nowISO,
  toLocalDateTimeInput,
} from '../core/domain/time';
import type { Book, ReadingSession } from '../core/types';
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
  TabBar,
} from '../shared/ui';

const BOOK_STATUSES: { value: Book['status']; label: string }[] = [
  { value: 'to_read', label: 'To read' },
  { value: 'reading', label: 'Reading' },
  { value: 'paused', label: 'Paused' },
  { value: 'completed', label: 'Completed' },
];

export function ReadingPage() {
  const books = useLiveQuery(() => db.books.orderBy('updatedAt').reverse().toArray(), []) ?? [];
  const readingSessions =
    useLiveQuery(() => db.readingSessions.orderBy('startTime').reverse().toArray(), []) ?? [];
  const studySessions =
    useLiveQuery(() => db.studySessions.orderBy('startTime').reverse().toArray(), []) ?? [];
  const subjects =
    useLiveQuery(() => db.subjects.where('status').equals('active').toArray(), []) ?? [];

  const [tab, setTab] = useState<'library' | 'logs'>('library');
  const [statusFilter, setStatusFilter] = useState<'all' | Book['status']>('all');

  // Book modal
  const [bookModal, setBookModal] = useState(false);
  const [editingBook, setEditingBook] = useState<Book | null>(null);
  const [bTitle, setBTitle] = useState('');
  const [bAuthor, setBAuthor] = useState('');
  const [bPublisher, setBPublisher] = useState('');
  const [bSubjectId, setBSubjectId] = useState('');
  const [bTotalPages, setBTotalPages] = useState('');
  const [bCurrentPage, setBCurrentPage] = useState('0');
  const [bStartDate, setBStartDate] = useState('');
  const [bCompletionDate, setBCompletionDate] = useState('');
  const [bStatus, setBStatus] = useState<Book['status']>('reading');
  const [bNotes, setBNotes] = useState('');

  // Log / edit reading session modal
  const [logModal, setLogModal] = useState(false);
  const [editingLog, setEditingLog] = useState<ReadingSession | null>(null);
  const [logBookId, setLogBookId] = useState('');
  const [logStudySessionId, setLogStudySessionId] = useState('');
  const [logStart, setLogStart] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() - 30 * 60 * 1000).toISOString())
  );
  const [logMinutes, setLogMinutes] = useState('30');
  const [logStartPage, setLogStartPage] = useState('');
  const [logEndPage, setLogEndPage] = useState('');
  const [logNotes, setLogNotes] = useState('');
  const [logError, setLogError] = useState('');

  const [deleteBook, setDeleteBook] = useState<Book | null>(null);

  const bookMap = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const sessionMap = useMemo(() => new Map(studySessions.map((s) => [s.id, s])), [studySessions]);

  const totalStandaloneSec = useMemo(
    () =>
      readingSessions
        .filter((r) => !r.studySessionId)
        .reduce((acc, r) => acc + r.durationSeconds, 0),
    [readingSessions]
  );

  const statsByBook = useMemo(() => {
    const map = new Map<string, { seconds: number; pagesLogged: number }>();
    for (const rs of readingSessions) {
      const cur = map.get(rs.bookId) ?? { seconds: 0, pagesLogged: 0 };
      cur.seconds += rs.durationSeconds;
      if (rs.startPage !== undefined && rs.endPage !== undefined && rs.endPage >= rs.startPage) {
        cur.pagesLogged += rs.endPage - rs.startPage;
      }
      map.set(rs.bookId, cur);
    }
    return map;
  }, [readingSessions]);

  const visibleBooks = books.filter((b) => statusFilter === 'all' || b.status === statusFilter);

  const openNewBook = () => {
    setEditingBook(null);
    setBTitle('');
    setBAuthor('');
    setBPublisher('');
    setBSubjectId('');
    setBTotalPages('');
    setBCurrentPage('0');
    setBStartDate('');
    setBCompletionDate('');
    setBStatus('reading');
    setBNotes('');
    setBookModal(true);
  };

  const openEditBook = (b: Book) => {
    setEditingBook(b);
    setBTitle(b.title);
    setBAuthor(b.author);
    setBPublisher(b.publisher ?? '');
    setBSubjectId(b.subjectId ?? '');
    setBTotalPages(b.totalPages !== undefined ? String(b.totalPages) : '');
    setBCurrentPage(String(b.currentPage));
    setBStartDate(b.startDate ?? '');
    setBCompletionDate(b.completionDate ?? '');
    setBStatus(b.status);
    setBNotes(b.notes);
    setBookModal(true);
  };

  const handleSaveBook = async (e: FormEvent) => {
    e.preventDefault();
    if (!bTitle.trim()) return;
    const now = nowISO();
    const total = bTotalPages.trim() === '' ? undefined : Math.max(1, Number(bTotalPages));
    const current = Math.max(0, Number(bCurrentPage) || 0);
    const payload = {
      title: bTitle.trim(),
      author: bAuthor.trim(),
      publisher: bPublisher.trim() || undefined,
      subjectId: bSubjectId || undefined,
      totalPages: total,
      currentPage: total ? Math.min(total, current) : current,
      startDate: bStartDate || (bStatus === 'reading' ? localDateKey() : undefined),
      completionDate: bCompletionDate || (bStatus === 'completed' ? localDateKey() : undefined),
      status: bStatus,
      notes: bNotes.trim(),
    };
    if (editingBook) {
      await db.books.update(editingBook.id, { ...payload, updatedAt: now });
    } else {
      await db.books.add({ id: generateId(), ...payload, createdAt: now, updatedAt: now });
    }
    setBookModal(false);
  };

  const nudgePage = async (b: Book, delta: number) => {
    const nextRaw = Math.max(0, b.currentPage + delta);
    const next = b.totalPages ? Math.min(b.totalPages, nextRaw) : nextRaw;
    const completed = Boolean(b.totalPages && next >= b.totalPages);
    await db.books.update(b.id, {
      currentPage: next,
      status: completed ? 'completed' : b.status === 'to_read' && next > 0 ? 'reading' : b.status,
      completionDate: completed ? localDateKey() : b.completionDate,
      updatedAt: nowISO(),
    });
  };

  const handleDeleteBook = async (b: Book) => {
    await db.transaction('rw', [db.books, db.readingSessions], async () => {
      await db.readingSessions.where('bookId').equals(b.id).delete();
      await db.books.delete(b.id);
    });
  };

  const openLogModal = (book?: Book) => {
    const chosen = book ?? books[0];
    setEditingLog(null);
    setLogBookId(chosen?.id ?? '');
    setLogStudySessionId('');
    setLogStart(toLocalDateTimeInput(new Date(Date.now() - 30 * 60 * 1000).toISOString()));
    setLogMinutes('30');
    setLogStartPage(chosen ? String(chosen.currentPage) : '');
    setLogEndPage('');
    setLogNotes('');
    setLogError('');
    setLogModal(true);
  };

  const openEditLog = (rs: ReadingSession) => {
    setEditingLog(rs);
    setLogBookId(rs.bookId);
    setLogStudySessionId(rs.studySessionId ?? '');
    setLogStart(toLocalDateTimeInput(rs.startTime));
    setLogMinutes(String(Math.max(1, Math.round(rs.durationSeconds / 60))));
    setLogStartPage(rs.startPage !== undefined ? String(rs.startPage) : '');
    setLogEndPage(rs.endPage !== undefined ? String(rs.endPage) : '');
    setLogNotes(rs.notes);
    setLogError('');
    setLogModal(true);
  };

  const handleSaveLog = async (e: FormEvent) => {
    e.preventDefault();
    setLogError('');
    if (!logBookId) {
      setLogError('Choose a book first.');
      return;
    }
    const mins = Number(logMinutes);
    if (!Number.isFinite(mins) || mins <= 0) {
      setLogError('Duration must be greater than 0 minutes.');
      return;
    }
    const startDt = new Date(logStart);
    if (Number.isNaN(startDt.getTime())) {
      setLogError('Enter a valid start time.');
      return;
    }
    const endDt = new Date(startDt.getTime() + Math.round(mins * 60) * 1000);
    const sp = logStartPage.trim() === '' ? undefined : Math.max(0, Number(logStartPage));
    const ep = logEndPage.trim() === '' ? undefined : Math.max(0, Number(logEndPage));
    if (sp !== undefined && ep !== undefined && ep < sp) {
      setLogError('Ending page cannot be less than starting page.');
      return;
    }
    if (editingLog) {
      await db.readingSessions.update(editingLog.id, {
        bookId: logBookId,
        studySessionId: logStudySessionId || undefined,
        startTime: startDt.toISOString(),
        endTime: endDt.toISOString(),
        startPage: sp,
        endPage: ep,
        durationSeconds: Math.round(mins * 60),
        notes: logNotes.trim(),
        updatedAt: nowISO(),
      });
    } else {
      await saveReadingSession({
        bookId: logBookId,
        studySessionId: logStudySessionId || undefined,
        startTime: startDt.toISOString(),
        endTime: endDt.toISOString(),
        startPage: sp,
        endPage: ep,
        durationSeconds: Math.round(mins * 60),
        notes: logNotes.trim(),
      });
    }
    setLogModal(false);
  };

  return (
    <div>
      <PageHeader
        title="Book reading"
        subtitle={`Standalone reading logged: ${formatDurationShort(totalStandaloneSec)}. Linked sessions are excluded from totals to prevent double-counting.`}
        actions={
          <>
            {books.length > 0 && (
              <button type="button" onClick={() => openLogModal()} className={btnSecondary}>
                <BookOpen className="w-4 h-4" />
                Log reading
              </button>
            )}
            <button type="button" onClick={openNewBook} className={btnPrimary}>
              <Plus className="w-4 h-4" />
              Add book
            </button>
          </>
        }
      />

      <TabBar
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'library', label: `Library (${books.length})` },
          { id: 'logs', label: `Reading log (${readingSessions.length})` },
        ]}
      />

      {tab === 'library' && (
        <>
          {books.length > 0 && (
            <div className="mb-4">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | Book['status'])}
                className={`${inputCls} max-w-[180px]`}
              >
                <option value="all">All statuses</option>
                {BOOK_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </div>
          )}

          {visibleBooks.length === 0 ? (
            <EmptyState
              title="No books in your reading list"
              description="Track academic or non-academic books, page progress, pace, and reading sessions."
              action={
                <button type="button" onClick={openNewBook} className={btnPrimary}>
                  <Plus className="w-4 h-4" />
                  Add first book
                </button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {visibleBooks.map((b) => {
                const sub = b.subjectId ? subjectMap.get(b.subjectId) : undefined;
                const statusLabel = BOOK_STATUSES.find((s) => s.value === b.status)?.label ?? b.status;
                const st = statsByBook.get(b.id);
                const pace =
                  st && st.seconds > 0 && st.pagesLogged > 0
                    ? Math.round((st.pagesLogged / st.seconds) * 3600)
                    : null;
                return (
                  <div key={b.id} className={`${panelCls} p-5 flex flex-col justify-between gap-4`}>
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h2 className="text-[15px] font-semibold text-[var(--text)] truncate">
                            {b.title}
                          </h2>
                          <p className="mt-0.5 text-xs text-[var(--muted)]">
                            {b.author || 'Unknown author'}
                            {' · '}
                            {statusLabel}
                            {sub ? ` · ${sub.name}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button type="button" onClick={() => openEditBook(b)} aria-label={`Edit ${b.title}`} className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)]">
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button type="button" onClick={() => setDeleteBook(b)} aria-label={`Delete ${b.title}`} className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)]">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-4">
                        <ProgressBar
                          label="Pages"
                          value={b.currentPage}
                          max={b.totalPages ?? Math.max(1, b.currentPage)}
                          rightText={b.totalPages ? `${b.currentPage} / ${b.totalPages}` : `Page ${b.currentPage}`}
                        />
                      </div>

                      {(st || b.startDate || b.completionDate) && (
                        <p className="mt-2.5 text-xs font-mono tabular-nums text-[var(--muted)]">
                          {st ? `${formatDurationShort(st.seconds)} read` : ''}
                          {pace ? ` · ~${pace} p/hr` : ''}
                          {b.startDate ? ` · Started ${b.startDate}` : ''}
                          {b.completionDate ? ` · Done ${b.completionDate}` : ''}
                        </p>
                      )}

                      {b.notes && (
                        <p className="mt-2 text-xs text-[var(--muted)] line-clamp-2">{b.notes}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--border)]">
                      <div className="flex items-center gap-1.5">
                        <button type="button" onClick={() => nudgePage(b, 5)} className={btnSecondary}>+5p</button>
                        <button type="button" onClick={() => nudgePage(b, 10)} className={btnSecondary}>+10p</button>
                      </div>
                      <button type="button" onClick={() => openLogModal(b)} className={btnSecondary}>
                        Log reading session
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {tab === 'logs' && (
        <>
          {readingSessions.length === 0 ? (
            <EmptyState title="No reading sessions yet" description="Log reading time against any book in your library." />
          ) : (
            <div className={`${panelCls} divide-y divide-[var(--border)]`}>
              {readingSessions.map((rs) => {
                const book = bookMap.get(rs.bookId);
                const linkedSes = rs.studySessionId ? sessionMap.get(rs.studySessionId) : undefined;
                return (
                  <div key={rs.id} className="p-4 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text)]">{book?.title ?? 'Book'}</p>
                      <p className="mt-0.5 text-xs text-[var(--muted)]">
                        {formatDateDisplay(dateKeyFromISO(rs.startTime))}
                        {' · '}
                        <span className="font-mono tabular-nums">{formatDurationShort(rs.durationSeconds)}</span>
                        {rs.startPage !== undefined && rs.endPage !== undefined
                          ? ` · pp. ${rs.startPage}–${rs.endPage}`
                          : rs.endPage !== undefined
                          ? ` · to p. ${rs.endPage}`
                          : ''}
                        {linkedSes
                          ? ` · Linked to “${linkedSes.title}” (not double-counted)`
                          : ' · Standalone'}
                      </p>
                      {rs.notes && <p className="mt-1 text-xs text-[var(--muted)]">{rs.notes}</p>}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button type="button" onClick={() => openEditLog(rs)} aria-label="Edit reading log" className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--text)]">
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button type="button" onClick={() => db.readingSessions.delete(rs.id)} aria-label="Delete reading log" className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)]">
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

      {/* Book Modal */}
      <Modal open={bookModal} title={editingBook ? 'Edit book' : 'Add book'} onClose={() => setBookModal(false)}>
        <form onSubmit={handleSaveBook} className="space-y-3.5">
          <div>
            <label className={labelCls}>Title</label>
            <input required autoFocus value={bTitle} onChange={(e) => setBTitle(e.target.value)} className={inputCls} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Author</label>
              <input value={bAuthor} onChange={(e) => setBAuthor(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Publisher (optional)</label>
              <input value={bPublisher} onChange={(e) => setBPublisher(e.target.value)} className={inputCls} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Status</label>
              <select value={bStatus} onChange={(e) => setBStatus(e.target.value as Book['status'])} className={inputCls}>
                {BOOK_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Related subject (optional)</label>
              <select value={bSubjectId} onChange={(e) => setBSubjectId(e.target.value)} className={inputCls}>
                <option value="">General / non-academic</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Current page</label>
              <input type="number" min={0} value={bCurrentPage} onChange={(e) => setBCurrentPage(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
            </div>
            <div>
              <label className={labelCls}>Total pages</label>
              <input type="number" min={1} value={bTotalPages} onChange={(e) => setBTotalPages(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Start date</label>
              <input type="date" value={bStartDate} onChange={(e) => setBStartDate(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Completion date</label>
              <input type="date" value={bCompletionDate} onChange={(e) => setBCompletionDate(e.target.value)} className={inputCls} />
            </div>
          </div>
          <div>
            <label className={labelCls}>Notes</label>
            <textarea rows={2} value={bNotes} onChange={(e) => setBNotes(e.target.value)} className={inputCls} />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setBookModal(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>{editingBook ? 'Save book' : 'Add book'}</button>
          </div>
        </form>
      </Modal>

      {/* Log / Edit Reading Session Modal */}
      <Modal
        open={logModal}
        title={editingLog ? 'Edit reading session' : 'Log reading session'}
        description="Link to a Study Session if this time was already tracked in your Study Timer."
        onClose={() => setLogModal(false)}
      >
        <form onSubmit={handleSaveLog} className="space-y-3.5">
          <ErrorBanner message={logError} />
          <div>
            <label className={labelCls}>Book</label>
            <select
              required
              value={logBookId}
              onChange={(e) => {
                const id = e.target.value;
                setLogBookId(id);
                const bk = bookMap.get(id);
                if (!editingLog && bk) setLogStartPage(String(bk.currentPage));
              }}
              className={inputCls}
            >
              <option value="">Select book</option>
              {books.map((b) => (
                <option key={b.id} value={b.id}>{b.title}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Start time</label>
              <input type="datetime-local" required value={logStart} onChange={(e) => setLogStart(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Duration (minutes)</label>
              <input type="number" min={1} required value={logMinutes} onChange={(e) => setLogMinutes(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Start page (optional)</label>
              <input type="number" min={0} value={logStartPage} onChange={(e) => setLogStartPage(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
            </div>
            <div>
              <label className={labelCls}>End page (optional)</label>
              <input type="number" min={0} value={logEndPage} onChange={(e) => setLogEndPage(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
            </div>
          </div>
          <div>
            <label className={labelCls}>Link to Study Session (prevents double-counting)</label>
            <select value={logStudySessionId} onChange={(e) => setLogStudySessionId(e.target.value)} className={inputCls}>
              <option value="">Standalone reading session</option>
              {studySessions.slice(0, 30).map((ses) => (
                <option key={ses.id} value={ses.id}>
                  {ses.title} ({formatDateDisplay(dateKeyFromISO(ses.startTime))})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Notes</label>
            <textarea rows={2} value={logNotes} onChange={(e) => setLogNotes(e.target.value)} className={inputCls} />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setLogModal(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>{editingLog ? 'Save changes' : 'Save reading log'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteBook}
        title="Delete book?"
        message={deleteBook ? `Delete “${deleteBook.title}” and all its reading logs?` : ''}
        onConfirm={() => {
          if (deleteBook) handleDeleteBook(deleteBook);
        }}
        onClose={() => setDeleteBook(null)}
      />
    </div>
  );
}

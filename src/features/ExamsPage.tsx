import { FormEvent, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { db } from '../core/db';
import { formatDateDisplay, generateId, localDateKey, nowISO } from '../core/domain/time';
import type { Examination, ExaminationSubject, ExaminationType } from '../core/types';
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
} from '../shared/ui';

const EXAM_TYPES: ExaminationType[] = ['School', 'ModelTest', 'Mock', 'Olympiad', 'Practice', 'Other'];

export function ExamsPage() {
  const exams = useLiveQuery(() => db.examinations.orderBy('startDate').toArray(), []) ?? [];
  const examSubjects = useLiveQuery(() => db.examinationSubjects.toArray(), []) ?? [];
  const examTopics = useLiveQuery(() => db.examinationTopics.toArray(), []) ?? [];
  const subjects = useLiveQuery(() => db.subjects.where('status').equals('active').toArray(), []) ?? [];
  const topics = useLiveQuery(() => db.topics.where('status').equals('active').toArray(), []) ?? [];
  const progressRows = useLiveQuery(() => db.topicProgress.toArray(), []) ?? [];

  // Exam create / edit modal
  const [examModal, setExamModal] = useState(false);
  const [editingExam, setEditingExam] = useState<Examination | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState<ExaminationType>('School');
  const [startDate, setStartDate] = useState(() => localDateKey());
  const [endDate, setEndDate] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<Examination['status']>('upcoming');

  // Paper create / edit modal
  const [subModalFor, setSubModalFor] = useState<Examination | null>(null);
  const [editingPaper, setEditingPaper] = useState<ExaminationSubject | null>(null);
  const [esSubjectId, setEsSubjectId] = useState('');
  const [esDate, setEsDate] = useState('');
  const [esMax, setEsMax] = useState('100');
  const [esObtained, setEsObtained] = useState('');
  const [esDuration, setEsDuration] = useState('180');
  const [esNotes, setEsNotes] = useState('');

  const [topicModalFor, setTopicModalFor] = useState<ExaminationSubject | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Examination | null>(null);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const progressByTopic = useMemo(
    () => new Map(progressRows.map((p) => [p.topicId, p])),
    [progressRows]
  );

  const openNewExam = () => {
    setEditingExam(null);
    setName('');
    setType('School');
    setStartDate(localDateKey());
    setEndDate('');
    setDescription('');
    setStatus('upcoming');
    setExamModal(true);
  };

  const openEditExam = (ex: Examination) => {
    setEditingExam(ex);
    setName(ex.name);
    setType(ex.examinationType);
    setStartDate(ex.startDate);
    setEndDate(ex.endDate ?? '');
    setDescription(ex.description);
    setStatus(ex.status);
    setExamModal(true);
  };

  const handleSaveExam = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const now = nowISO();
    const payload = {
      name: name.trim(),
      examinationType: type,
      startDate,
      endDate: endDate || undefined,
      description: description.trim(),
      status,
    };
    if (editingExam) {
      await db.examinations.update(editingExam.id, { ...payload, updatedAt: now });
    } else {
      await db.examinations.add({ id: generateId(), ...payload, createdAt: now, updatedAt: now });
    }
    setExamModal(false);
  };

  const openNewPaper = (ex: Examination) => {
    setSubModalFor(ex);
    setEditingPaper(null);
    setEsSubjectId(subjects[0]?.id ?? '');
    setEsDate(ex.startDate);
    setEsMax('100');
    setEsObtained('');
    setEsDuration('180');
    setEsNotes('');
  };

  const openEditPaper = (ex: Examination, paper: ExaminationSubject) => {
    setSubModalFor(ex);
    setEditingPaper(paper);
    setEsSubjectId(paper.subjectId);
    setEsDate(paper.examinationDate ?? '');
    setEsMax(paper.maximumMarks !== undefined ? String(paper.maximumMarks) : '');
    setEsObtained(paper.obtainedMarks !== undefined ? String(paper.obtainedMarks) : '');
    setEsDuration(paper.durationMinutes !== undefined ? String(paper.durationMinutes) : '');
    setEsNotes(paper.notes);
  };

  const handleSavePaper = async (e: FormEvent) => {
    e.preventDefault();
    if (!subModalFor || !esSubjectId) return;
    const payload = {
      subjectId: esSubjectId,
      examinationDate: esDate || undefined,
      maximumMarks: esMax !== '' ? Number(esMax) : undefined,
      obtainedMarks: esObtained !== '' ? Number(esObtained) : undefined,
      durationMinutes: esDuration !== '' ? Number(esDuration) : undefined,
      notes: esNotes.trim(),
    };
    if (editingPaper) {
      await db.examinationSubjects.update(editingPaper.id, payload);
    } else {
      await db.examinationSubjects.add({
        id: generateId(),
        examinationId: subModalFor.id,
        ...payload,
      });
    }
    setSubModalFor(null);
    setEditingPaper(null);
  };

  const toggleExamTopic = async (esId: string, topicId: string) => {
    const existing = examTopics.find(
      (et) => et.examinationSubjectId === esId && et.topicId === topicId
    );
    if (existing) {
      await db.examinationTopics.delete(existing.id);
    } else {
      await db.examinationTopics.add({
        id: generateId(),
        examinationSubjectId: esId,
        topicId,
      });
    }
  };

  const handleDeleteExam = async (ex: Examination) => {
    await db.transaction(
      'rw',
      [db.examinations, db.examinationSubjects, db.examinationTopics],
      async () => {
        const subs = await db.examinationSubjects.where('examinationId').equals(ex.id).toArray();
        for (const s of subs) {
          await db.examinationTopics.where('examinationSubjectId').equals(s.id).delete();
        }
        await db.examinationSubjects.where('examinationId').equals(ex.id).delete();
        await db.examinations.delete(ex.id);
      }
    );
  };

  return (
    <div>
      <PageHeader
        title="Examinations"
        subtitle="Track upcoming exams, subject papers, marks totals, percentages, and syllabus coverage readiness."
        actions={
          <button type="button" onClick={openNewExam} className={btnPrimary}>
            <Plus className="w-4 h-4" />
            Add examination
          </button>
        }
      />

      {exams.length === 0 ? (
        <EmptyState
          title="No examinations scheduled"
          description="Add school exams, mock tests, or model exams to plan papers, map syllabus topics, and record marks."
          action={
            <button type="button" onClick={openNewExam} className={btnPrimary}>
              <Plus className="w-4 h-4" />
              Add first exam
            </button>
          }
        />
      ) : (
        <div className="space-y-4">
          {exams.map((ex) => {
            const papers = examSubjects.filter((s) => s.examinationId === ex.id);
            const gradedPapers = papers.filter(
              (p) => p.obtainedMarks !== undefined && p.maximumMarks !== undefined && p.maximumMarks > 0
            );
            const totalObtained = gradedPapers.reduce((a, b) => a + (b.obtainedMarks ?? 0), 0);
            const totalMax = gradedPapers.reduce((a, b) => a + (b.maximumMarks ?? 0), 0);
            const pct = totalMax > 0 ? Math.round((totalObtained / totalMax) * 100) : null;

            return (
              <div key={ex.id} className={`${panelCls} p-5`}>
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-[var(--text)]">{ex.name}</h2>
                    <p className="mt-0.5 text-xs text-[var(--muted)]">
                      {ex.examinationType} · {formatDateDisplay(ex.startDate)} ({ex.startDate}
                      {ex.endDate ? ` → ${ex.endDate}` : ''}) · {ex.status}
                      {pct !== null ? (
                        <span className="font-mono tabular-nums text-[var(--text)]">
                          {' '}· Score: {totalObtained}/{totalMax} ({pct}%)
                        </span>
                      ) : ''}
                    </p>
                    {ex.description && (
                      <p className="mt-1.5 text-sm text-[var(--muted)]">{ex.description}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button type="button" onClick={() => openNewPaper(ex)} className={btnSecondary}>
                      <Plus className="w-3.5 h-3.5" />
                      Add paper
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditExam(ex)}
                      aria-label={`Edit ${ex.name}`}
                      className="p-2 rounded-lg border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(ex)}
                      aria-label={`Delete ${ex.name}`}
                      className="p-2 rounded-lg border border-[var(--border)] text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {papers.length > 0 && (
                  <ul className="mt-4 pt-3 border-t border-[var(--border)] divide-y divide-[var(--border)]">
                    {papers.map((paper) => {
                      const sub = subjectMap.get(paper.subjectId);
                      const mapped = examTopics.filter(
                        (et) => et.examinationSubjectId === paper.id
                      );
                      const coveredCount = mapped.filter(
                        (et) => progressByTopic.get(et.topicId)?.coverageStatus === 'fully_covered'
                      ).length;
                      const paperPct =
                        paper.obtainedMarks !== undefined &&
                        paper.maximumMarks !== undefined &&
                        paper.maximumMarks > 0
                          ? Math.round((paper.obtainedMarks / paper.maximumMarks) * 100)
                          : null;

                      return (
                        <li key={paper.id} className="py-3 space-y-2">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                            <div>
                              <span className="font-medium text-[var(--text)]">
                                {sub?.name ?? 'Subject'}
                              </span>
                              <span className="text-xs text-[var(--muted)]">
                                {paper.examinationDate ? ` · ${paper.examinationDate}` : ''}
                                {paper.durationMinutes ? ` · ${paper.durationMinutes} min` : ''}
                                {paper.maximumMarks !== undefined
                                  ? ` · Marks: ${paper.obtainedMarks ?? '—'}/${paper.maximumMarks}${paperPct !== null ? ` (${paperPct}%)` : ''}`
                                  : ''}
                              </span>
                              {paper.notes && (
                                <p className="text-xs text-[var(--muted)] mt-0.5">{paper.notes}</p>
                              )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => setTopicModalFor(paper)}
                                className="text-xs text-[var(--accent-text)] hover:underline whitespace-nowrap"
                              >
                                Syllabus ({mapped.length})
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditPaper(ex, paper)}
                                aria-label="Edit paper"
                                className="p-1 text-[var(--muted)] hover:text-[var(--text)]"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => db.examinationSubjects.delete(paper.id)}
                                aria-label="Remove paper"
                                className="p-1 text-[var(--muted)] hover:text-[var(--danger)]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          {mapped.length > 0 && (
                            <div className="max-w-xs">
                              <ProgressBar
                                label="Syllabus covered"
                                value={coveredCount}
                                max={mapped.length}
                                color={sub?.color ?? 'var(--accent)'}
                              />
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Exam modal */}
      <Modal
        open={examModal}
        title={editingExam ? 'Edit examination' : 'Add examination'}
        onClose={() => setExamModal(false)}
      >
        <form onSubmit={handleSaveExam} className="space-y-3.5">
          <div>
            <label className={labelCls}>Name</label>
            <input required autoFocus value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Type</label>
              <select value={type} onChange={(e) => setType(e.target.value as ExaminationType)} className={inputCls}>
                {EXAM_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Status</label>
              <select value={status} onChange={(e) => setStatus(e.target.value as Examination['status'])} className={inputCls}>
                <option value="upcoming">Upcoming</option>
                <option value="ongoing">Ongoing</option>
                <option value="completed">Completed</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Start date</label>
              <input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>End date (optional)</label>
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={inputCls} />
            </div>
          </div>
          <div>
            <label className={labelCls}>Description (optional)</label>
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className={inputCls} />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setExamModal(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>{editingExam ? 'Save exam' : 'Add exam'}</button>
          </div>
        </form>
      </Modal>

      {/* Add / Edit Paper modal */}
      <Modal
        open={!!subModalFor}
        title={
          editingPaper
            ? 'Edit exam paper'
            : subModalFor
            ? `Add paper — ${subModalFor.name}`
            : 'Add paper'
        }
        onClose={() => {
          setSubModalFor(null);
          setEditingPaper(null);
        }}
      >
        {subjects.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">Create a subject first under My subjects.</p>
        ) : (
          <form onSubmit={handleSavePaper} className="space-y-3.5">
            <div>
              <label className={labelCls}>Subject</label>
              <select required value={esSubjectId} onChange={(e) => setEsSubjectId(e.target.value)} className={inputCls}>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Paper date</label>
                <input type="date" value={esDate} onChange={(e) => setEsDate(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Duration (minutes)</label>
                <input type="number" min={1} value={esDuration} onChange={(e) => setEsDuration(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Maximum marks</label>
                <input type="number" min={0} value={esMax} onChange={(e) => setEsMax(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
              </div>
              <div>
                <label className={labelCls}>Obtained marks (optional)</label>
                <input type="number" min={0} value={esObtained} onChange={(e) => setEsObtained(e.target.value)} className={`${inputCls} font-mono tabular-nums`} />
              </div>
            </div>
            <div>
              <label className={labelCls}>Notes (optional)</label>
              <textarea rows={2} value={esNotes} onChange={(e) => setEsNotes(e.target.value)} className={inputCls} />
            </div>
            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setSubModalFor(null);
                  setEditingPaper(null);
                }}
                className={btnSecondary}
              >
                Cancel
              </button>
              <button type="submit" className={btnPrimary}>{editingPaper ? 'Save paper' : 'Add paper'}</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Syllabus Topic Mapping modal */}
      <Modal
        open={!!topicModalFor}
        title="Syllabus topics"
        description="Check the topics covered in this exam paper."
        onClose={() => setTopicModalFor(null)}
      >
        {topicModalFor && (
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {topics.filter((t) => t.subjectId === topicModalFor.subjectId).length === 0 ? (
              <p className="text-sm text-[var(--muted)]">No topics found for this subject yet.</p>
            ) : (
              topics
                .filter((t) => t.subjectId === topicModalFor.subjectId)
                .map((t) => {
                  const checked = examTopics.some(
                    (et) => et.examinationSubjectId === topicModalFor.id && et.topicId === t.id
                  );
                  return (
                    <label key={t.id} className="flex items-center gap-2.5 py-1.5 text-sm text-[var(--text)] cursor-pointer">
                      <input type="checkbox" checked={checked} onChange={() => toggleExamTopic(topicModalFor.id, t.id)} />
                      <span>{t.title}</span>
                    </label>
                  );
                })
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete examination?"
        message={deleteTarget ? `Delete “${deleteTarget.name}” and its paper entries?` : ''}
        onConfirm={() => {
          if (deleteTarget) handleDeleteExam(deleteTarget);
        }}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}

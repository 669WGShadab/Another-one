import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { db } from '../core/db';
import { recordQuestionAttempt } from '../core/services/studyActions';
import { formatClock, formatDurationShort, generateId, nowISO } from '../core/domain/time';
import type {
  ErrorCategory,
  PracticeSession,
  Priority,
  Question,
  QuestionAttempt,
  QuestionType,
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
  ProgressBar,
  TabBar,
} from '../shared/ui';

const QUESTION_TYPES: QuestionType[] = [
  'MCQ',
  'Written',
  'Numerical',
  'ShortAnswer',
  'LongAnswer',
  'TrueFalse',
  'Other',
];

const ERROR_CATEGORIES: { value: ErrorCategory; label: string }[] = [
  { value: 'conceptual', label: 'Conceptual gap' },
  { value: 'calculation', label: 'Calculation error' },
  { value: 'careless', label: 'Careless mistake' },
  { value: 'time_pressure', label: 'Time pressure' },
  { value: 'misread', label: 'Misread question' },
  { value: 'memory', label: 'Memory lapse' },
  { value: 'other', label: 'Other' },
];

const ERROR_LABEL_MAP = new Map(ERROR_CATEGORIES.map((c) => [c.value, c.label]));

export function PracticePage() {
  const subjects = useLiveQuery(() => db.subjects.where('status').equals('active').toArray(), []) ?? [];
  const topics = useLiveQuery(() => db.topics.where('status').equals('active').toArray(), []) ?? [];
  const questions = useLiveQuery(() => db.questions.orderBy('createdAt').reverse().toArray(), []) ?? [];
  const attempts = useLiveQuery(() => db.questionAttempts.orderBy('attemptedAt').reverse().toArray(), []) ?? [];
  const practiceSessions = useLiveQuery(
    () => db.practiceSessions.orderBy('startedAt').reverse().toArray(),
    []
  ) ?? [];

  const [tab, setTab] = useState<'bank' | 'wrong' | 'quiz' | 'sessions' | 'history'>('bank');
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState<'' | QuestionType>('');
  const [difficultyFilter, setDifficultyFilter] = useState<'' | Priority>('');
  const [wrongCategoryFilter, setWrongCategoryFilter] = useState<'' | ErrorCategory | 'uncategorized'>('');
  const [attemptResultFilter, setAttemptResultFilter] = useState<'' | QuestionAttempt['correctness']>('');

  // Create / Edit question modal
  const [qModal, setQModal] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
  const [qSubjectId, setQSubjectId] = useState('');
  const [qTopicId, setQTopicId] = useState('');
  const [qType, setQType] = useState<QuestionType>('MCQ');
  const [qText, setQText] = useState('');
  const [qExpected, setQExpected] = useState('');
  const [qDistractors, setQDistractors] = useState('');
  const [qExplanation, setQExplanation] = useState('');
  const [qDifficulty, setQDifficulty] = useState<Priority>('normal');
  const [qMarks, setQMarks] = useState('');
  const [qSource, setQSource] = useState('');
  const [qTags, setQTags] = useState('');
  const [qError, setQError] = useState('');

  // Single attempt modal
  const [attemptTarget, setAttemptTarget] = useState<Question | null>(null);
  const [attAnswer, setAttAnswer] = useState('');
  const [attResult, setAttResult] = useState<QuestionAttempt['correctness']>('correct');
  const [attMarks, setAttMarks] = useState('');
  const [attTimeSec, setAttTimeSec] = useState('');
  const [attErrorCat, setAttErrorCat] = useState<ErrorCategory>('conceptual');
  const [attReflection, setAttReflection] = useState('');

  // Manual practice session modal
  const [psModal, setPsModal] = useState(false);
  const [psTitle, setPsTitle] = useState('');
  const [psSubjectId, setPsSubjectId] = useState('');
  const [psDurationMin, setPsDurationMin] = useState('45');
  const [psTotalMarks, setPsTotalMarks] = useState('');
  const [psObtainedMarks, setPsObtainedMarks] = useState('');
  const [psNotes, setPsNotes] = useState('');
  const [psDeleteTarget, setPsDeleteTarget] = useState<PracticeSession | null>(null);

  // Quiz state
  const [quizSubject, setQuizSubject] = useState('');
  const [quizLimit, setQuizLimit] = useState('10');
  const [quizMinutes, setQuizMinutes] = useState('10');
  const [quizItems, setQuizItems] = useState<Question[]>([]);
  const [quizChoices, setQuizChoices] = useState<Record<string, string[]>>({});
  const [quizAnswers, setQuizAnswers] = useState<Record<string, string>>({});
  const [quizRunning, setQuizRunning] = useState(false);
  const [quizDone, setQuizDone] = useState(false);
  const [quizEndsAt, setQuizEndsAt] = useState<number | null>(null);
  const [quizRemainingSec, setQuizRemainingSec] = useState(0);
  const [quizStartedAtISO, setQuizStartedAtISO] = useState<string>('');
  const quizStartedMsRef = useRef<number>(0);

  const [deleteTarget, setDeleteTarget] = useState<Question | null>(null);
  const finishingQuizRef = useRef(false);
  const finishQuizFnRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    if (!quizRunning || !quizEndsAt) return;
    const id = window.setInterval(() => {
      const left = Math.max(0, Math.round((quizEndsAt - Date.now()) / 1000));
      setQuizRemainingSec(left);
      if (left === 0 && !finishingQuizRef.current) {
        void finishQuizFnRef.current();
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [quizRunning, quizEndsAt]);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const topicMap = useMemo(() => new Map(topics.map((t) => [t.id, t])), [topics]);
  const questionMap = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions]);
  const sessionMap = useMemo(
    () => new Map(practiceSessions.map((p) => [p.id, p])),
    [practiceSessions]
  );

  const attemptsByQuestion = useMemo(() => {
    const map = new Map<string, { total: number; correct: number }>();
    for (const a of attempts) {
      const entry = map.get(a.questionId) ?? { total: 0, correct: 0 };
      entry.total += 1;
      if (a.correctness === 'correct') entry.correct += 1;
      map.set(a.questionId, entry);
    }
    return map;
  }, [attempts]);

  const filteredQuestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return questions.filter((item) => {
      if (subjectFilter && item.subjectId !== subjectFilter) return false;
      if (typeFilter && item.questionType !== typeFilter) return false;
      if (difficultyFilter && item.difficulty !== difficultyFilter) return false;
      if (
        q &&
        !`${item.questionText} ${item.expectedAnswer ?? ''} ${item.explanation ?? ''} ${item.source ?? ''} ${item.tags.join(' ')}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [questions, search, subjectFilter, typeFilter, difficultyFilter]);

  const wrongAttempts = useMemo(
    () => attempts.filter((a) => a.correctness === 'incorrect'),
    [attempts]
  );

  const errorBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of wrongAttempts) {
      const key = a.errorCategory ?? 'uncategorized';
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([key, count]) => ({
        key,
        label: key === 'uncategorized' ? 'Uncategorized' : ERROR_LABEL_MAP.get(key as ErrorCategory) ?? key,
        count,
      }))
      .sort((a, b) => b.count - a.count);
  }, [wrongAttempts]);

  const filteredWrongAttempts = useMemo(() => {
    if (!wrongCategoryFilter) return wrongAttempts;
    return wrongAttempts.filter((a) =>
      wrongCategoryFilter === 'uncategorized'
        ? !a.errorCategory
        : a.errorCategory === wrongCategoryFilter
    );
  }, [wrongAttempts, wrongCategoryFilter]);

  const filteredAttempts = useMemo(() => {
    if (!attemptResultFilter) return attempts;
    return attempts.filter((a) => a.correctness === attemptResultFilter);
  }, [attempts, attemptResultFilter]);

  const mcqPool = useMemo(
    () =>
      questions.filter(
        (q) =>
          q.questionType === 'MCQ' &&
          q.options &&
          q.options.length >= 2 &&
          (!quizSubject || q.subjectId === quizSubject)
      ),
    [questions, quizSubject]
  );

  const openCreateQuestion = () => {
    setEditingQuestion(null);
    setQSubjectId(subjects[0]?.id ?? '');
    setQTopicId('');
    setQType('MCQ');
    setQDifficulty('normal');
    setQMarks('');
    setQSource('');
    setQTags('');
    setQText('');
    setQExpected('');
    setQDistractors('');
    setQExplanation('');
    setQError('');
    setQModal(true);
  };

  const openEditQuestion = (q: Question) => {
    setEditingQuestion(q);
    setQSubjectId(q.subjectId);
    setQTopicId(q.topicId ?? '');
    setQType(q.questionType);
    setQDifficulty(q.difficulty);
    setQMarks(q.marks !== undefined ? String(q.marks) : '');
    setQSource(q.source ?? '');
    setQTags(q.tags.join(', '));
    setQText(q.questionText);
    setQExpected(q.expectedAnswer ?? '');
    const distractors = (q.options ?? []).filter((opt) => opt !== q.expectedAnswer);
    setQDistractors(q.questionType === 'MCQ' ? distractors.join('\n') : '');
    setQExplanation(q.explanation ?? '');
    setQError('');
    setQModal(true);
  };

  const handleSaveQuestion = async (e: FormEvent) => {
    e.preventDefault();
    setQError('');
    if (!qText.trim()) {
      setQError('Question text is required.');
      return;
    }
    const distractors = qDistractors
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const options =
      qType === 'MCQ' && qExpected.trim()
        ? [qExpected.trim(), ...distractors.filter((d) => d !== qExpected.trim())]
        : qType === 'TrueFalse'
        ? ['True', 'False']
        : undefined;
    const parsedMarks = qMarks.trim() === '' ? undefined : Math.max(0, Number(qMarks));
    const tagList = qTags
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const now = nowISO();

    const payload = {
      subjectId: qSubjectId || '',
      topicId: qTopicId || undefined,
      questionType: qType,
      questionText: qText.trim(),
      options,
      expectedAnswer: qExpected.trim() || undefined,
      explanation: qExplanation.trim() || undefined,
      difficulty: qDifficulty,
      marks: parsedMarks !== undefined && !Number.isNaN(parsedMarks) ? parsedMarks : undefined,
      source: qSource.trim() || undefined,
      tags: tagList,
      updatedAt: now,
    };

    if (editingQuestion) {
      await db.questions.update(editingQuestion.id, payload);
    } else {
      await db.questions.add({
        id: generateId(),
        ...payload,
        createdAt: now,
      });
    }
    setQModal(false);
    setEditingQuestion(null);
  };

  const openLogAttempt = (q: Question) => {
    setAttemptTarget(q);
    setAttAnswer('');
    setAttResult('correct');
    setAttMarks(q.marks !== undefined ? String(q.marks) : '');
    setAttTimeSec('');
    setAttErrorCat('conceptual');
    setAttReflection('');
  };

  const handleSaveAttempt = async (e: FormEvent) => {
    e.preventDefault();
    if (!attemptTarget) return;
    const marksNum = attMarks.trim() === '' ? undefined : Math.max(0, Number(attMarks));
    const timeNum = attTimeSec.trim() === '' ? undefined : Math.max(0, Math.round(Number(attTimeSec)));
    await recordQuestionAttempt({
      questionId: attemptTarget.id,
      submittedAnswer: attAnswer.trim(),
      correctness: attResult,
      obtainedMarks: marksNum !== undefined && !Number.isNaN(marksNum) ? marksNum : undefined,
      timeSpentSeconds: timeNum !== undefined && !Number.isNaN(timeNum) ? timeNum : undefined,
      errorCategory:
        attResult === 'incorrect' || attResult === 'partial' ? attErrorCat : undefined,
      reflection: attReflection.trim() || undefined,
    });
    setAttemptTarget(null);
  };

  const handleSavePracticeSession = async (e: FormEvent) => {
    e.preventDefault();
    if (!psTitle.trim()) return;
    const now = nowISO();
    const durationSec = Math.max(0, Math.round((Number(psDurationMin) || 0) * 60));
    const totalNum = psTotalMarks.trim() === '' ? undefined : Math.max(0, Number(psTotalMarks));
    const obtainedNum = psObtainedMarks.trim() === '' ? undefined : Math.max(0, Number(psObtainedMarks));
    await db.practiceSessions.add({
      id: generateId(),
      title: psTitle.trim(),
      subjectId: psSubjectId || undefined,
      startedAt: now,
      completedAt: now,
      status: 'completed',
      totalMarks: totalNum !== undefined && !Number.isNaN(totalNum) ? totalNum : undefined,
      obtainedMarks: obtainedNum !== undefined && !Number.isNaN(obtainedNum) ? obtainedNum : undefined,
      durationSeconds: durationSec,
      notes: psNotes.trim(),
      createdAt: now,
      updatedAt: now,
    });
    setPsTitle('');
    setPsTotalMarks('');
    setPsObtainedMarks('');
    setPsNotes('');
    setPsModal(false);
  };

  const startQuiz = () => {
    const count = Math.min(mcqPool.length, Math.max(1, Number(quizLimit) || 5));
    const selected = [...mcqPool].sort(() => Math.random() - 0.5).slice(0, count);
    const choices: Record<string, string[]> = {};
    for (const q of selected) {
      choices[q.id] = [...(q.options ?? [])].sort(() => Math.random() - 0.5);
    }
    const mins = Math.max(0, Number(quizMinutes) || 0);
    finishingQuizRef.current = false;
    quizStartedMsRef.current = Date.now();
    setQuizStartedAtISO(nowISO());
    setQuizItems(selected);
    setQuizChoices(choices);
    setQuizAnswers({});
    setQuizDone(false);
    setQuizRunning(true);
    if (mins > 0) {
      const end = Date.now() + mins * 60 * 1000;
      setQuizEndsAt(end);
      setQuizRemainingSec(mins * 60);
    } else {
      setQuizEndsAt(null);
      setQuizRemainingSec(0);
    }
  };

  const finishQuiz = async () => {
    if (finishingQuizRef.current) return;
    finishingQuizRef.current = true;
    setQuizRunning(false);
    setQuizDone(true);
    setQuizEndsAt(null);
    const sessionId = generateId();
    const now = nowISO();
    const elapsedSec = quizStartedMsRef.current
      ? Math.max(0, Math.round((Date.now() - quizStartedMsRef.current) / 1000))
      : 0;
    let totalMarks = 0;
    let obtainedMarks = 0;
    for (const q of quizItems) {
      const qMark = q.marks ?? 1;
      totalMarks += qMark;
      const ans = quizAnswers[q.id] ?? '';
      const isRight = Boolean(q.expectedAnswer && ans === q.expectedAnswer);
      if (isRight) obtainedMarks += qMark;
      await recordQuestionAttempt({
        questionId: q.id,
        practiceSessionId: sessionId,
        submittedAnswer: ans,
        correctness: isRight ? 'correct' : 'incorrect',
        obtainedMarks: isRight ? qMark : 0,
      });
    }
    await db.practiceSessions.add({
      id: sessionId,
      title: `Quiz (${quizItems.length} MCQs)`,
      subjectId: quizSubject || undefined,
      startedAt: quizStartedAtISO || now,
      completedAt: now,
      status: 'completed',
      totalMarks,
      obtainedMarks,
      durationSeconds: elapsedSec,
      notes: '',
      createdAt: now,
      updatedAt: now,
    });
  };
  finishQuizFnRef.current = finishQuiz;

  const addableTopics = topics.filter((t) => !qSubjectId || t.subjectId === qSubjectId);

  return (
    <div>
      <PageHeader
        title="Practice & Question bank"
        subtitle="Build your own question bank. Every attempt is append-only so your Wrong Answers view is always accurate."
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                setPsSubjectId(subjects[0]?.id ?? '');
                setPsModal(true);
              }}
              className={btnSecondary}
            >
              Log practice paper
            </button>
            <button type="button" onClick={openCreateQuestion} className={btnPrimary}>
              <Plus className="w-4 h-4" />
              Add question
            </button>
          </>
        }
      />

      <TabBar
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'bank', label: `Question bank (${questions.length})` },
          { id: 'wrong', label: `Wrong answers (${wrongAttempts.length})` },
          { id: 'quiz', label: 'Timed quiz' },
          { id: 'sessions', label: `Practice sessions (${practiceSessions.length})` },
          { id: 'history', label: `Attempts (${attempts.length})` },
        ]}
      />

      {tab === 'bank' && (
        <>
          <div className="flex flex-wrap gap-2.5 mb-4">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search text, answer, source, tags"
              className={`${inputCls} sm:max-w-xs`}
            />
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
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as '' | QuestionType)}
              className={`${inputCls} sm:w-40`}
            >
              <option value="">All types</option>
              {QUESTION_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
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
          </div>

          {filteredQuestions.length === 0 ? (
            <EmptyState
              title={questions.length === 0 ? 'No questions in your bank' : 'No matching questions'}
              description={
                questions.length === 0
                  ? 'Add MCQs, numerical, written, or short-answer questions to practice and track mistakes.'
                  : 'Try clearing one or more filters to view your questions.'
              }
              action={
                questions.length === 0 ? (
                  <button type="button" onClick={openCreateQuestion} className={btnPrimary}>
                    <Plus className="w-4 h-4" />
                    Add question
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className={`${panelCls} divide-y divide-[var(--border)]`}>
              {filteredQuestions.map((q) => {
                const sub = subjectMap.get(q.subjectId);
                const top = q.topicId ? topicMap.get(q.topicId) : undefined;
                const stat = attemptsByQuestion.get(q.id);
                return (
                  <div key={q.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-medium text-[var(--text)] whitespace-pre-wrap">
                        {q.questionText}
                      </p>
                      <p className="text-xs text-[var(--muted)]">
                        {q.questionType} · {q.difficulty}
                        {q.marks !== undefined ? ` · ${q.marks}m` : ''}
                        {sub ? ` · ${sub.name}` : ''}
                        {top ? ` · ${top.title}` : ''}
                        {q.source ? ` · Source: ${q.source}` : ''}
                        {stat
                          ? ` · ${stat.correct}/${stat.total} right (${Math.round((stat.correct / stat.total) * 100)}%)`
                          : ''}
                      </p>
                      {q.tags.length > 0 && (
                        <p className="text-xs text-[var(--muted)]">Tags: {q.tags.join(', ')}</p>
                      )}
                      {q.expectedAnswer && (
                        <p className="text-xs text-[var(--muted)]">
                          Answer: {q.expectedAnswer}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openLogAttempt(q)}
                        className={btnSecondary}
                      >
                        Log attempt
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditQuestion(q)}
                        aria-label="Edit question"
                        className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)]"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(q)}
                        aria-label="Delete question"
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

      {tab === 'wrong' && (
        <div className="space-y-4">
          {wrongAttempts.length === 0 ? (
            <EmptyState
              title="No incorrect attempts recorded"
              description="Wrong answers are derived strictly from your immutable QuestionAttempt history."
            />
          ) : (
            <>
              <div className={`${panelCls} p-5 space-y-3`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[var(--text)]">
                    Error category breakdown ({wrongAttempts.length})
                  </h2>
                  {wrongCategoryFilter && (
                    <button
                      type="button"
                      onClick={() => setWrongCategoryFilter('')}
                      className="text-xs font-medium text-[var(--accent-text)] hover:underline"
                    >
                      Clear filter
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {errorBreakdown.map((item) => {
                    const active = wrongCategoryFilter === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() =>
                          setWrongCategoryFilter(
                            active ? '' : (item.key as ErrorCategory | 'uncategorized')
                          )
                        }
                        className={`text-left rounded-lg p-2.5 border transition-colors ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                            : 'border-[var(--border)] hover:bg-[var(--surface-subtle)]'
                        }`}
                      >
                        <ProgressBar
                          label={item.label}
                          value={item.count}
                          max={wrongAttempts.length}
                          color="var(--danger)"
                          rightText={`${item.count} (${Math.round((item.count / wrongAttempts.length) * 100)}%)`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className={`${panelCls} divide-y divide-[var(--border)]`}>
                {filteredWrongAttempts.map((att) => {
                  const q = questionMap.get(att.questionId);
                  return (
                    <div key={att.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-medium text-[var(--text)]">
                          {q?.questionText ?? 'Removed question'}
                        </p>
                        <p className="text-xs text-[var(--danger)]">
                          Your answer: {att.submittedAnswer || '(blank)'}
                          {att.errorCategory
                            ? ` · ${ERROR_LABEL_MAP.get(att.errorCategory) ?? att.errorCategory}`
                            : ''}
                          {att.timeSpentSeconds !== undefined ? ` · ${att.timeSpentSeconds}s` : ''}
                        </p>
                        {q?.expectedAnswer && (
                          <p className="text-xs text-[var(--success)]">
                            Expected: {q.expectedAnswer}
                          </p>
                        )}
                        {q?.explanation && (
                          <p className="text-xs text-[var(--muted)]">
                            Explanation: {q.explanation}
                          </p>
                        )}
                        {att.reflection && (
                          <p className="text-xs text-[var(--muted)]">
                            Reflection: {att.reflection}
                          </p>
                        )}
                        <p className="text-xs font-mono text-[var(--muted)]">
                          {new Date(att.attemptedAt).toLocaleString()}
                        </p>
                      </div>
                      {q && (
                        <button
                          type="button"
                          onClick={() => openLogAttempt(q)}
                          className={`${btnSecondary} shrink-0`}
                        >
                          Retry
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'quiz' && (
        <div className={`${panelCls} p-5 sm:p-6`}>
          {!quizRunning && !quizDone && (
            <div className="max-w-lg space-y-4">
              <p className="text-sm text-[var(--muted)]">
                Available MCQs with distractors:{' '}
                <strong className="text-[var(--text)] font-mono tabular-nums">
                  {mcqPool.length}
                </strong>
                .
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={labelCls}>Subject</label>
                  <select
                    value={quizSubject}
                    onChange={(e) => setQuizSubject(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">All</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Questions</label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={quizLimit}
                    onChange={(e) => setQuizLimit(e.target.value)}
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Minutes (0 = none)</label>
                  <input
                    type="number"
                    min={0}
                    max={180}
                    value={quizMinutes}
                    onChange={(e) => setQuizMinutes(e.target.value)}
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </div>
              </div>
              <button
                type="button"
                disabled={mcqPool.length === 0}
                onClick={startQuiz}
                className={btnPrimary}
              >
                Start quiz
              </button>
            </div>
          )}

          {quizRunning && (
            <div className="space-y-6">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
                <span className="text-sm font-semibold text-[var(--text)]">
                  Quiz in progress ({quizItems.length} questions)
                </span>
                {quizEndsAt && (
                  <span className="font-mono tabular-nums text-sm font-semibold text-[var(--accent-text)]">
                    {formatClock(quizRemainingSec)}
                  </span>
                )}
              </div>
              {quizItems.map((q, idx) => (
                <div key={q.id} className="space-y-2.5">
                  <p className="text-sm font-medium text-[var(--text)]">
                    {idx + 1}. {q.questionText}
                    {q.marks !== undefined ? (
                      <span className="text-xs text-[var(--muted)] font-mono"> ({q.marks}m)</span>
                    ) : null}
                  </p>
                  <div className="space-y-1.5 pl-4">
                    {(quizChoices[q.id] ?? []).map((opt) => (
                      <label key={opt} className="flex items-center gap-2.5 text-sm text-[var(--text)] cursor-pointer">
                        <input
                          type="radio"
                          name={`q_${q.id}`}
                          value={opt}
                          checked={quizAnswers[q.id] === opt}
                          onChange={() => setQuizAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                        />
                        <span>{opt}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
              <button type="button" onClick={finishQuiz} className={btnPrimary}>
                Submit quiz
              </button>
            </div>
          )}

          {quizDone && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-[var(--text)]">
                Score:{' '}
                <span className="font-mono tabular-nums">
                  {quizItems.filter((q) => quizAnswers[q.id] === q.expectedAnswer).length} /{' '}
                  {quizItems.length}
                </span>
              </h2>
              <p className="text-xs text-[var(--muted)]">
                Saved as a PracticeSession and appended to your immutable QuestionAttempt history.
              </p>
              <ul className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
                {quizItems.map((q) => {
                  const chosen = quizAnswers[q.id] ?? '';
                  const ok = chosen === q.expectedAnswer;
                  return (
                    <li key={q.id} className="py-3 text-sm space-y-0.5">
                      <p className="font-medium text-[var(--text)]">{q.questionText}</p>
                      <p className={`text-xs ${ok ? 'text-[var(--success)]' : 'text-[var(--danger)]'}`}>
                        Your answer: {chosen || '(blank)'} {ok ? '— Correct' : `— Expected: ${q.expectedAnswer}`}
                      </p>
                      {q.explanation && (
                        <p className="text-xs text-[var(--muted)]">{q.explanation}</p>
                      )}
                    </li>
                  );
                })}
              </ul>
              <button
                type="button"
                onClick={() => {
                  setQuizDone(false);
                  setQuizItems([]);
                }}
                className={btnSecondary}
              >
                New quiz
              </button>
            </div>
          )}
        </div>
      )}

      {tab === 'sessions' && (
        <>
          {practiceSessions.length === 0 ? (
            <EmptyState
              title="No practice sessions yet"
              description="Complete a timed quiz or log an offline past paper to track scores and timing."
              action={
                <button type="button" onClick={() => setPsModal(true)} className={btnPrimary}>
                  <Plus className="w-4 h-4" />
                  Log practice paper
                </button>
              }
            />
          ) : (
            <div className={`${panelCls} divide-y divide-[var(--border)]`}>
              {practiceSessions.map((ps) => {
                const sub = ps.subjectId ? subjectMap.get(ps.subjectId) : undefined;
                const pct =
                  ps.totalMarks && ps.totalMarks > 0 && ps.obtainedMarks !== undefined
                    ? Math.round((ps.obtainedMarks / ps.totalMarks) * 100)
                    : null;
                return (
                  <div key={ps.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-semibold text-[var(--text)]">{ps.title}</p>
                      <p className="text-xs text-[var(--muted)]">
                        {new Date(ps.startedAt).toLocaleString()}
                        {sub ? ` · ${sub.name}` : ''}
                        {ps.durationSeconds > 0 ? ` · ${formatDurationShort(ps.durationSeconds)}` : ''}
                      </p>
                      {ps.notes && <p className="text-xs text-[var(--muted)]">{ps.notes}</p>}
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      {ps.totalMarks !== undefined && ps.obtainedMarks !== undefined && (
                        <span className="text-sm font-mono tabular-nums font-semibold text-[var(--text)]">
                          {ps.obtainedMarks} / {ps.totalMarks}
                          {pct !== null ? ` (${pct}%)` : ''}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setPsDeleteTarget(ps)}
                        aria-label="Delete practice session"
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

      {tab === 'history' && (
        <>
          <div className="flex flex-wrap gap-2.5 mb-4">
            <select
              value={attemptResultFilter}
              onChange={(e) =>
                setAttemptResultFilter(e.target.value as '' | QuestionAttempt['correctness'])
              }
              className={`${inputCls} sm:w-44`}
            >
              <option value="">All results</option>
              <option value="correct">Correct</option>
              <option value="partial">Partial</option>
              <option value="incorrect">Incorrect</option>
              <option value="ungraded">Ungraded</option>
            </select>
          </div>

          {filteredAttempts.length === 0 ? (
            <EmptyState
              title="No attempts logged yet"
              description="Attempt questions from the bank or complete a timed quiz."
            />
          ) : (
            <div className={`${panelCls} divide-y divide-[var(--border)]`}>
              {filteredAttempts.map((att) => {
                const q = questionMap.get(att.questionId);
                const ps = att.practiceSessionId ? sessionMap.get(att.practiceSessionId) : undefined;
                return (
                  <div key={att.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--text)] truncate">
                        {q?.questionText ?? 'Removed question'}
                      </p>
                      <p className="text-xs text-[var(--muted)] mt-0.5">
                        <span
                          className={
                            att.correctness === 'correct'
                              ? 'text-[var(--success)] font-medium'
                              : att.correctness === 'incorrect'
                              ? 'text-[var(--danger)] font-medium'
                              : ''
                          }
                        >
                          {att.correctness}
                        </span>
                        {att.obtainedMarks !== undefined ? ` · ${att.obtainedMarks}m` : ''}
                        {att.timeSpentSeconds !== undefined ? ` · ${att.timeSpentSeconds}s` : ''}
                        {att.errorCategory
                          ? ` · ${ERROR_LABEL_MAP.get(att.errorCategory) ?? att.errorCategory}`
                          : ''}
                        {ps ? ` · ${ps.title}` : ''}
                      </p>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-[var(--muted)] shrink-0">
                      {new Date(att.attemptedAt).toLocaleString()}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Create / Edit Question Modal */}
      <Modal
        open={qModal}
        title={editingQuestion ? 'Edit question' : 'Add question'}
        onClose={() => {
          setQModal(false);
          setEditingQuestion(null);
        }}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSaveQuestion} className="space-y-3.5">
          <ErrorBanner message={qError} />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Type</label>
              <select
                value={qType}
                onChange={(e) => setQType(e.target.value as QuestionType)}
                className={inputCls}
              >
                {QUESTION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Difficulty</label>
              <select
                value={qDifficulty}
                onChange={(e) => setQDifficulty(e.target.value as Priority)}
                className={inputCls}
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Marks (optional)</label>
              <input
                type="number"
                min={0}
                step="any"
                value={qMarks}
                onChange={(e) => setQMarks(e.target.value)}
                placeholder="e.g., 1 or 5"
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Subject</label>
              <select
                value={qSubjectId}
                onChange={(e) => {
                  setQSubjectId(e.target.value);
                  setQTopicId('');
                }}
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
              <label className={labelCls}>Topic (optional)</label>
              <select
                value={qTopicId}
                onChange={(e) => setQTopicId(e.target.value)}
                disabled={!qSubjectId || addableTopics.length === 0}
                className={inputCls}
              >
                <option value="">None</option>
                {addableTopics.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className={labelCls}>Question text</label>
            <textarea
              required
              rows={2}
              value={qText}
              onChange={(e) => setQText(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>
              {qType === 'MCQ' ? 'Correct answer' : 'Expected answer (optional)'}
            </label>
            {qType === 'TrueFalse' ? (
              <select
                value={qExpected}
                onChange={(e) => setQExpected(e.target.value)}
                className={inputCls}
              >
                <option value="">Select answer</option>
                <option value="True">True</option>
                <option value="False">False</option>
              </select>
            ) : (
              <input
                value={qExpected}
                onChange={(e) => setQExpected(e.target.value)}
                className={inputCls}
              />
            )}
          </div>
          {qType === 'MCQ' && (
            <div>
              <label className={labelCls}>Wrong options (one per line)</label>
              <textarea
                rows={3}
                value={qDistractors}
                onChange={(e) => setQDistractors(e.target.value)}
                placeholder={'Option B\nOption C\nOption D'}
                className={inputCls}
              />
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Source (optional)</label>
              <input
                value={qSource}
                onChange={(e) => setQSource(e.target.value)}
                placeholder="Past paper 2024, Textbook ch. 3"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Tags (comma-separated)</label>
              <input
                value={qTags}
                onChange={(e) => setQTags(e.target.value)}
                placeholder="optics, board-exam"
                className={inputCls}
              />
            </div>
          </div>
          <div>
            <label className={labelCls}>Explanation (optional)</label>
            <textarea
              rows={2}
              value={qExplanation}
              onChange={(e) => setQExplanation(e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setQModal(false);
                setEditingQuestion(null);
              }}
              className={btnSecondary}
            >
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              {editingQuestion ? 'Save changes' : 'Save question'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Log Attempt Modal */}
      <Modal
        open={!!attemptTarget}
        title="Log question attempt"
        onClose={() => setAttemptTarget(null)}
      >
        {attemptTarget && (
          <form onSubmit={handleSaveAttempt} className="space-y-3.5">
            <p className="text-sm text-[var(--text)] font-medium">{attemptTarget.questionText}</p>
            <div>
              <label className={labelCls}>Your answer</label>
              <textarea
                rows={2}
                value={attAnswer}
                onChange={(e) => setAttAnswer(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={labelCls}>Result</label>
                <select
                  value={attResult}
                  onChange={(e) => setAttResult(e.target.value as typeof attResult)}
                  className={inputCls}
                >
                  <option value="correct">Correct</option>
                  <option value="partial">Partial</option>
                  <option value="incorrect">Incorrect</option>
                  <option value="ungraded">Ungraded</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>
                  Marks{attemptTarget.marks !== undefined ? ` (/ ${attemptTarget.marks})` : ''}
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={attMarks}
                  onChange={(e) => setAttMarks(e.target.value)}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={labelCls}>Time (seconds)</label>
                <input
                  type="number"
                  min={0}
                  value={attTimeSec}
                  onChange={(e) => setAttTimeSec(e.target.value)}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </div>
            </div>
            {(attResult === 'incorrect' || attResult === 'partial') && (
              <div>
                <label className={labelCls}>Error category</label>
                <select
                  value={attErrorCat}
                  onChange={(e) => setAttErrorCat(e.target.value as ErrorCategory)}
                  className={inputCls}
                >
                  {ERROR_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className={labelCls}>Reflection (optional)</label>
              <textarea
                rows={2}
                value={attReflection}
                onChange={(e) => setAttReflection(e.target.value)}
                placeholder="What went wrong or how to remember it"
                className={inputCls}
              />
            </div>
            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAttemptTarget(null)}
                className={btnSecondary}
              >
                Cancel
              </button>
              <button type="submit" className={btnPrimary}>
                Save attempt
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Log Practice Session Modal */}
      <Modal
        open={psModal}
        title="Log practice session / past paper"
        onClose={() => setPsModal(false)}
      >
        <form onSubmit={handleSavePracticeSession} className="space-y-3.5">
          <div>
            <label className={labelCls}>Title</label>
            <input
              required
              autoFocus
              value={psTitle}
              onChange={(e) => setPsTitle(e.target.value)}
              placeholder="e.g., Physics Board Paper 2023"
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Subject (optional)</label>
              <select
                value={psSubjectId}
                onChange={(e) => setPsSubjectId(e.target.value)}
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
              <label className={labelCls}>Duration (minutes)</label>
              <input
                type="number"
                min={0}
                value={psDurationMin}
                onChange={(e) => setPsDurationMin(e.target.value)}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Obtained marks (optional)</label>
              <input
                type="number"
                min={0}
                step="any"
                value={psObtainedMarks}
                onChange={(e) => setPsObtainedMarks(e.target.value)}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className={labelCls}>Total marks (optional)</label>
              <input
                type="number"
                min={0}
                step="any"
                value={psTotalMarks}
                onChange={(e) => setPsTotalMarks(e.target.value)}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>
          </div>
          <div>
            <label className={labelCls}>Notes (optional)</label>
            <textarea
              rows={2}
              value={psNotes}
              onChange={(e) => setPsNotes(e.target.value)}
              placeholder="Weak sections, pacing feedback, or next actions"
              className={inputCls}
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setPsModal(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              Save session
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete question?"
        message="Delete this question from the question bank? Historical attempts stay stored separately."
        onConfirm={() => {
          if (deleteTarget) db.questions.delete(deleteTarget.id);
        }}
        onClose={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={!!psDeleteTarget}
        title="Delete practice session?"
        message="Remove this practice session record? Individual question attempts remain in your history."
        onConfirm={() => {
          if (psDeleteTarget) db.practiceSessions.delete(psDeleteTarget.id);
        }}
        onClose={() => setPsDeleteTarget(null)}
      />
    </div>
  );
}

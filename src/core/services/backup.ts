import { ALL_DB_TABLES, CURRENT_SCHEMA_VERSION, db } from '../db';
import { studyOSBackupSchema } from '../schemas';
import { createDefaultTopicProgress } from '../domain/progress';
import { generateId, localDateKey, nowISO } from '../domain/time';
import type { StudyOSBackup } from '../types';

export function downloadTextFile(text: string, filename: string, mime = 'application/json') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportFullBackup(): Promise<StudyOSBackup> {
  const dataEntries = await Promise.all(
    ALL_DB_TABLES.map(async (tableName) => {
      const rows = await db.table(tableName).toArray();
      return [tableName, rows] as const;
    })
  );
  const data = Object.fromEntries(dataEntries) as StudyOSBackup['data'];
  return {
    app: 'StudyOS',
    backupFormatVersion: 2,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: nowISO(),
    data,
  };
}

export async function downloadBackupJSON(): Promise<void> {
  const backup = await exportFullBackup();
  downloadTextFile(
    JSON.stringify(backup, null, 2),
    `studyos-backup-${localDateKey()}.json`,
    'application/json'
  );
  try {
    localStorage.setItem('studyos-last-export', backup.exportedAt);
  } catch {
    // display-only timestamp
  }
}

export function validateBackupJSON(rawText: string): {
  backup: StudyOSBackup;
  summary: {
    subjects: number;
    topics: number;
    resources: number;
    sessions: number;
    segments: number;
    tasks: number;
    notes: number;
    flashcards: number;
    questions: number;
    books: number;
  };
} {
  let json: unknown;
  try {
    json = JSON.parse(rawText);
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }
  const parsed = studyOSBackupSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error(
      `Invalid StudyOS V2 backup structure: ${parsed.error.issues[0]?.message ?? 'unknown schema error'}`
    );
  }
  const d = parsed.data.data;
  return {
    backup: parsed.data as unknown as StudyOSBackup,
    summary: {
      subjects: d.subjects.length,
      topics: d.topics.length,
      resources: d.resources.length,
      sessions: d.studySessions.length,
      segments: d.studySessionSegments.length,
      tasks: d.tasks.length,
      notes: d.notes.length,
      flashcards: d.flashcards.length,
      questions: d.questions.length,
      books: d.books.length,
    },
  };
}

/**
 * Atomic transactional restore: takes a safety copy of existing JSON first,
 * clears all stores, and loads the validated backup in one Dexie transaction.
 */
export async function restoreBackupAtomic(backup: StudyOSBackup): Promise<void> {
  const safetyCopy = await exportFullBackup();
  try {
    localStorage.setItem('studyos-pre-restore-safety', JSON.stringify({
      exportedAt: safetyCopy.exportedAt,
      subjects: safetyCopy.data.subjects.length,
      topics: safetyCopy.data.topics.length,
    }));
  } catch {
    // Safety metadata only; atomic Dexie rollback protects the database.
  }

  const tables = ALL_DB_TABLES.map((name) => db.table(name));
  await db.transaction('rw', tables, async () => {
    for (const tableName of ALL_DB_TABLES) {
      await db.table(tableName).clear();
      const rows = backup.data[tableName] ?? [];
      if (rows.length > 0) {
        await db.table(tableName).bulkPut(rows);
      }
    }
  });
}

function csvCell(val: unknown): string {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function exportTableCSV(
  table: 'subjects' | 'topics' | 'studySessions' | 'studySessionSegments' | 'revisionResults' | 'questionAttempts' | 'readingSessions'
): Promise<void> {
  const rows = (await db.table(table).toArray()) as Record<string, unknown>[];
  if (rows.length === 0) {
    downloadTextFile('No records yet\n', `studyos-${table}-${localDateKey()}.csv`, 'text/csv');
    return;
  }
  const headers = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const lines = [
    headers.map(csvCell).join(','),
    ...rows.map((row) => headers.map((h) => csvCell(row[h])).join(',')),
  ];
  downloadTextFile(lines.join('\n'), `studyos-${table}-${localDateKey()}.csv`, 'text/csv');
}

/**
 * Legacy prototype localStorage detector & safe importer.
 * Ready to accept exact records created by the user's previous prototype
 * (studyos-subjects, studyos-work) once the missing helper files confirm exact keys/shapes.
 */
export interface LegacyImportReport {
  found: boolean;
  subjectCount: number;
  taskCount: number;
  sessionCount: number;
  itemCount: number;
}

export function detectLegacyLocalStorage(): LegacyImportReport {
  try {
    const rawSubjects = localStorage.getItem('studyos-subjects') ?? localStorage.getItem('studyos_subjects');
    const rawWork = localStorage.getItem('studyos-work') ?? localStorage.getItem('studyos_work');
    const subjects = rawSubjects ? JSON.parse(rawSubjects) : [];
    const work = rawWork ? JSON.parse(rawWork) : {};
    const subjectCount = Array.isArray(subjects) ? subjects.length : 0;
    const taskCount = Array.isArray(work?.tasks) ? work.tasks.length : 0;
    const sessionCount = Array.isArray(work?.sessions) ? work.sessions.length : 0;
    const itemCount = Array.isArray(work?.items) ? work.items.length : 0;
    return {
      found: subjectCount + taskCount + sessionCount + itemCount > 0,
      subjectCount,
      taskCount,
      sessionCount,
      itemCount,
    };
  } catch {
    return { found: false, subjectCount: 0, taskCount: 0, sessionCount: 0, itemCount: 0 };
  }
}

export async function importLegacyPrototypeJSON(
  subjectsRaw: unknown,
  workRaw?: unknown
): Promise<{ importedSubjects: number; importedTopics: number; importedTasks: number; importedItems: number }> {
  const now = nowISO();
  let importedSubjects = 0;
  let importedTopics = 0;
  let importedTasks = 0;
  let importedItems = 0;

  const subjectIdMap = new Map<string, string>();
  const covMap = ['not_started', 'partly_covered', 'fully_covered'] as const;
  const learnMap = ['not_started', 'reading_watching', 'understood', 'solid'] as const;
  const pracMap = ['not_started', 'attempted', 'practised', 'confident'] as const;
  const revMap = ['not_revised', 'revised_once', 'revised_twice', 'retained'] as const;
  const mastMap = ['not_assessed', 'developing', 'proficient', 'mastered'] as const;

  await db.transaction(
    'rw',
    [db.subjects, db.topics, db.topicProgress, db.tasks, db.notes, db.flashcards, db.questions, db.resources, db.examinations, db.goals, db.studySessions, db.studySessionSegments],
    async () => {
      if (Array.isArray(subjectsRaw)) {
        for (const s of subjectsRaw as Record<string, unknown>[]) {
          const newSubId = generateId();
          if (s.id !== undefined) subjectIdMap.set(String(s.id), newSubId);
          const name = String(s.name ?? 'Untitled Subject');
          await db.subjects.add({
            id: newSubId,
            name,
            shortName: name.slice(0, 6).toUpperCase(),
            description: '',
            color: '#5b4bd6',
            sortOrder: importedSubjects,
            status: 'active',
            catalogueId: typeof s.catalogueId === 'string' ? s.catalogueId : undefined,
            createdAt: now,
            updatedAt: now,
          });
          importedSubjects++;

          const chapters = Array.isArray(s.chapters) ? (s.chapters as Record<string, unknown>[]) : [];
          for (let ci = 0; ci < chapters.length; ci++) {
            const c = chapters[ci];
            const topicId = generateId();
            const prog = (c.progress ?? {}) as Record<string, number>;
            await db.topics.add({
              id: topicId,
              subjectId: newSubId,
              title: String(c.name ?? `Chapter ${ci + 1}`),
              description: '',
              learningObjectives: '',
              priority: 'normal',
              difficulty: typeof c.difficulty === 'number' ? c.difficulty : undefined,
              confidence: typeof c.confidence === 'number' ? c.confidence : undefined,
              notes: typeof c.notes === 'string' ? c.notes : undefined,
              sortOrder: ci,
              status: 'active',
              createdAt: now,
              updatedAt: now,
            });
            const tp = createDefaultTopicProgress(topicId);
            tp.coverageStatus = covMap[Math.min(2, Math.max(0, prog.coverage ?? 0))];
            tp.learningStatus = learnMap[Math.min(3, Math.max(0, prog.learning ?? 0))];
            tp.practiceStatus = pracMap[Math.min(3, Math.max(0, prog.practice ?? 0))];
            tp.revisionStatus = revMap[Math.min(3, Math.max(0, prog.revision ?? 0))];
            tp.masteryStatus = mastMap[Math.min(3, Math.max(0, prog.mastery ?? 0))];
            await db.topicProgress.add(tp);
            importedTopics++;

            const subtopics = Array.isArray(c.topics) ? (c.topics as Record<string, unknown>[]) : [];
            for (let ti = 0; ti < subtopics.length; ti++) {
              const t = subtopics[ti];
              const subId = generateId();
              await db.topics.add({
                id: subId,
                subjectId: newSubId,
                parentTopicId: topicId,
                title: String(t.name ?? `Topic ${ti + 1}`),
                description: '',
                learningObjectives: '',
                priority: 'normal',
                sortOrder: ti,
                status: 'active',
                createdAt: now,
                updatedAt: now,
              });
              await db.topicProgress.add(createDefaultTopicProgress(subId));
              importedTopics++;
            }
          }
        }
      }

      const w = (workRaw ?? {}) as Record<string, unknown>;
      if (Array.isArray(w.tasks)) {
        for (const t of w.tasks as Record<string, unknown>[]) {
          await db.tasks.add({
            id: generateId(),
            title: String(t.title ?? 'Task'),
            description: '',
            taskType: 'Assignment',
            subjectId: t.subjectId !== undefined ? subjectIdMap.get(String(t.subjectId)) : undefined,
            dueDate: typeof t.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.due) ? t.due : undefined,
            priority: String(t.priority).toLowerCase() === 'high' ? 'high' : String(t.priority).toLowerCase() === 'low' ? 'low' : 'normal',
            status: t.status === 'Completed' ? 'Completed' : t.status === 'In progress' ? 'InProgress' : 'NotStarted',
            notes: '',
            createdAt: now,
            updatedAt: now,
          });
          importedTasks++;
        }
      }

      if (Array.isArray(w.sessions)) {
        for (const ses of w.sessions as Record<string, unknown>[]) {
          const sid = generateId();
          const seconds = Math.max(0, Number(ses.seconds) || 0);
          const ended = typeof ses.endedAt === 'string' ? ses.endedAt : now;
          const started = new Date(new Date(ended).getTime() - seconds * 1000).toISOString();
          await db.studySessions.add({
            id: sid,
            title: String(ses.activity ?? 'Study session'),
            startTime: started,
            endTime: ended,
            durationSeconds: seconds,
            recordingMethod: 'Timer',
            status: 'completed',
            notes: typeof ses.notes === 'string' ? ses.notes : '',
            createdAt: ended,
            updatedAt: ended,
          });
          await db.studySessionSegments.add({
            id: generateId(),
            studySessionId: sid,
            subjectId: ses.subjectId !== undefined ? subjectIdMap.get(String(ses.subjectId)) : undefined,
            activityType: 'Other',
            startTime: started,
            endTime: ended,
            durationSeconds: seconds,
            notes: typeof ses.notes === 'string' ? ses.notes : '',
            outcome: '',
            createdAt: ended,
            updatedAt: ended,
          });
        }
      }

      if (Array.isArray(w.items)) {
        for (const item of w.items as Record<string, unknown>[]) {
          const subId = item.subjectId !== undefined ? subjectIdMap.get(String(item.subjectId)) : undefined;
          const title = String(item.title ?? '');
          const body = String(item.body ?? '');
          if (item.type === 'note') {
            await db.notes.add({
              id: generateId(),
              title,
              content: body,
              noteType: 'General',
              subjectId: subId,
              tags: [],
              isFavourite: false,
              createdAt: now,
              updatedAt: now,
            });
            importedItems++;
          } else if (item.type === 'card') {
            await db.flashcards.add({
              id: generateId(),
              front: title,
              back: body,
              subjectId: subId,
              tags: [],
              difficulty: 'normal',
              currentGapDays: 0,
              createdAt: now,
              updatedAt: now,
            });
            importedItems++;
          } else if (item.type === 'question') {
            const distractors =
              typeof item.choices === 'string'
                ? item.choices.split('\n').map((s) => s.trim()).filter(Boolean)
                : [];
            await db.questions.add({
              id: generateId(),
              subjectId: subId ?? '',
              questionType: distractors.length > 0 ? 'MCQ' : 'ShortAnswer',
              questionText: title,
              options: distractors.length > 0 ? [body, ...distractors] : undefined,
              expectedAnswer: body,
              difficulty: 'normal',
              tags: [],
              createdAt: now,
              updatedAt: now,
            });
            importedItems++;
          } else if (item.type === 'resource') {
            await db.resources.add({
              id: generateId(),
              title,
              resourceType: 'Other',
              description: body,
              provider: '',
              author: '',
              trackingMethod: 'Manual',
              totalUnits: typeof item.total === 'number' ? item.total : undefined,
              status: 'in_progress',
              notes: body,
              createdAt: now,
              updatedAt: now,
            });
            importedItems++;
          } else if (item.type === 'exam') {
            await db.examinations.add({
              id: generateId(),
              name: title,
              examinationType: 'School',
              startDate: typeof item.date === 'string' ? item.date : localDateKey(),
              description: body,
              status: 'upcoming',
              createdAt: now,
              updatedAt: now,
            });
            importedItems++;
          } else if (item.type === 'goal') {
            await db.goals.add({
              id: generateId(),
              title,
              description: body,
              subjectId: subId,
              targetDate: typeof item.date === 'string' ? item.date : undefined,
              currentValue: Number(item.num) || 0,
              targetValue: Math.max(1, Number(item.total) || 100),
              unit: 'units',
              status: 'active',
              createdAt: now,
              updatedAt: now,
            });
            importedItems++;
          }
        }
      }
    }
  );

  return { importedSubjects, importedTopics, importedTasks, importedItems };
}

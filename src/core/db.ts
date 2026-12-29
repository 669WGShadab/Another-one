import Dexie, { type Table } from 'dexie';
import type {
  AcademicUnit,
  AcademicYear,
  Book,
  CalendarEvent,
  Examination,
  ExaminationSubject,
  ExaminationTopic,
  Flashcard,
  FlashcardReview,
  Note,
  PracticeSession,
  ProgressHistory,
  ProgressSuggestion,
  Question,
  QuestionAttempt,
  ReadingSession,
  Reminder,
  Resource,
  ResourceItem,
  ResourceProgress,
  RevisionConfiguration,
  RevisionInstance,
  RevisionResult,
  RevisionSchedule,
  StudyGoal,
  StudyPlan,
  StudySession,
  StudySessionSegment,
  Subject,
  Task,
  Topic,
  TopicProgress,
  TopicResource,
  UserSettings,
} from './types';
import { DEFAULT_REVISION_CONFIG } from './domain/revision';
import { nowISO } from './domain/time';

export const CURRENT_SCHEMA_VERSION = 1;

export class StudyOSDatabase extends Dexie {
  academicYears!: Table<AcademicYear, string>;
  subjects!: Table<Subject, string>;
  academicUnits!: Table<AcademicUnit, string>;
  topics!: Table<Topic, string>;

  resources!: Table<Resource, string>;
  resourceItems!: Table<ResourceItem, string>;
  resourceProgress!: Table<ResourceProgress, string>;
  topicResources!: Table<TopicResource, string>;

  studyPlans!: Table<StudyPlan, string>;
  calendarEvents!: Table<CalendarEvent, string>;

  studySessions!: Table<StudySession, string>;
  studySessionSegments!: Table<StudySessionSegment, string>;

  topicProgress!: Table<TopicProgress, string>;
  progressHistory!: Table<ProgressHistory, string>;
  progressSuggestions!: Table<ProgressSuggestion, string>;

  revisionConfigs!: Table<RevisionConfiguration, string>;
  revisionSchedules!: Table<RevisionSchedule, string>;
  revisionInstances!: Table<RevisionInstance, string>;
  revisionResults!: Table<RevisionResult, string>;

  questions!: Table<Question, string>;
  practiceSessions!: Table<PracticeSession, string>;
  questionAttempts!: Table<QuestionAttempt, string>;

  tasks!: Table<Task, string>;
  examinations!: Table<Examination, string>;
  examinationSubjects!: Table<ExaminationSubject, string>;
  examinationTopics!: Table<ExaminationTopic, string>;

  notes!: Table<Note, string>;
  flashcards!: Table<Flashcard, string>;
  flashcardReviews!: Table<FlashcardReview, string>;
  goals!: Table<StudyGoal, string>;

  books!: Table<Book, string>;
  readingSessions!: Table<ReadingSession, string>;

  reminders!: Table<Reminder, string>;
  userSettings!: Table<UserSettings, string>;

  constructor() {
    super('StudyOS_V1');

    this.version(CURRENT_SCHEMA_VERSION).stores({
      academicYears: 'id, status, startDate',
      subjects: 'id, academicYearId, status, sortOrder, catalogueId',
      academicUnits: 'id, subjectId, parentId, status, sortOrder',
      topics: 'id, subjectId, academicUnitId, parentTopicId, status, sortOrder',

      resources: 'id, resourceType, status, updatedAt',
      resourceItems: 'id, resourceId, parentItemId, status, sortOrder',
      resourceProgress: 'id, resourceId, resourceItemId, status',
      topicResources: 'id, topicId, resourceId, resourceItemId',

      studyPlans: 'id, scheduledStart, status, subjectId',
      calendarEvents: 'id, startDateTime, eventType, status, subjectId',

      studySessions: 'id, startTime, status, recordingMethod',
      studySessionSegments: 'id, studySessionId, subjectId, topicId, resourceId, activityType, startTime',

      topicProgress: 'id, &topicId, coverageStatus, learningStatus, practiceStatus, revisionStatus, masteryStatus',
      progressHistory: 'id, topicId, dimension, changedAt',
      progressSuggestions: 'id, topicId, status, createdAt, sourceId',

      revisionConfigs: 'id, isDefault',
      revisionSchedules: 'id, &topicId, configurationId, nextRevisionDate, status',
      revisionInstances: 'id, revisionScheduleId, topicId, scheduledDate, status',
      revisionResults: 'id, revisionInstanceId, topicId, completedAt',

      questions: 'id, subjectId, topicId, questionType, difficulty',
      practiceSessions: 'id, subjectId, startedAt, status',
      questionAttempts: 'id, practiceSessionId, questionId, correctness, attemptedAt',

      tasks: 'id, subjectId, topicId, dueDate, status, priority',
      examinations: 'id, startDate, status',
      examinationSubjects: 'id, examinationId, subjectId',
      examinationTopics: 'id, examinationSubjectId, topicId',

      notes: 'id, subjectId, topicId, noteType, isFavourite, updatedAt',
      flashcards: 'id, subjectId, topicId, nextReviewDate',
      flashcardReviews: 'id, flashcardId, reviewedAt',
      goals: 'id, subjectId, status, targetDate',

      books: 'id, subjectId, status',
      readingSessions: 'id, bookId, studySessionId, startTime',

      reminders: 'id, scheduledAt, status, reminderType',
      userSettings: 'id',
    });
  }
}

export const db = new StudyOSDatabase();

export function createDefaultSettings(): UserSettings {
  const now = nowISO();
  let preferredTheme: 'light' | 'dark' = 'light';
  try {
    const legacy = localStorage.getItem('studyos-theme');
    if (legacy === 'dark' || legacy === 'light') {
      preferredTheme = legacy;
    } else if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
      preferredTheme = 'dark';
    }
  } catch {
    // ignore storage errors
  }

  return {
    id: 'default',
    theme: preferredTheme,
    dateFormat: 'MMM D, YYYY',
    timeFormat: '12h',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    defaultDailyGoalMinutes: 180,
    subjectsView: 'grid',
    notificationsEnabled: false,
    defaultRevisionConfigId: DEFAULT_REVISION_CONFIG.id,
    weekStartsOn: 'saturday',
    createdAt: now,
    updatedAt: now,
  };
}

let bootPromise: Promise<void> | null = null;

export function ensureDatabaseReady(): Promise<void> {
  if (bootPromise) return bootPromise;
  bootPromise = (async () => {
    await db.open();
    const existingCfg = await db.revisionConfigs.get(DEFAULT_REVISION_CONFIG.id);
    if (!existingCfg) {
      await db.revisionConfigs.put(DEFAULT_REVISION_CONFIG);
    }
    const existingSettings = await db.userSettings.get('default');
    if (!existingSettings) {
      await db.userSettings.put(createDefaultSettings());
    }
  })();
  return bootPromise;
}

export const ALL_DB_TABLES = [
  'academicYears',
  'subjects',
  'academicUnits',
  'topics',
  'resources',
  'resourceItems',
  'resourceProgress',
  'topicResources',
  'studyPlans',
  'calendarEvents',
  'studySessions',
  'studySessionSegments',
  'topicProgress',
  'progressHistory',
  'progressSuggestions',
  'revisionConfigs',
  'revisionSchedules',
  'revisionInstances',
  'revisionResults',
  'questions',
  'practiceSessions',
  'questionAttempts',
  'tasks',
  'examinations',
  'examinationSubjects',
  'examinationTopics',
  'notes',
  'flashcards',
  'flashcardReviews',
  'goals',
  'books',
  'readingSessions',
  'reminders',
  'userSettings',
] as const;

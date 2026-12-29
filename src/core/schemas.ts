import { z } from 'zod';

const dateOnlySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format');
const isoStringSchema = z.string().min(1);
const statusSchema = z.enum(['active', 'archived']);
const prioritySchema = z.enum(['low', 'normal', 'high']);

export const activityTypeSchema = z.enum([
  'Lecture',
  'Reading',
  'NoteTaking',
  'Practice',
  'Revision',
  'ProblemSolving',
  'Research',
  'Memorization',
  'Other',
]);

export const resourceTypeSchema = z.enum([
  'Course',
  'Class',
  'YouTubeChannel',
  'YouTubePlaylist',
  'Video',
  'Textbook',
  'ReferenceBook',
  'PDF',
  'Website',
  'Article',
  'LectureNotes',
  'Other',
]);

export const trackingMethodSchema = z.enum([
  'ItemBased',
  'PageBased',
  'DurationBased',
  'PercentageBased',
  'Manual',
]);

export const recallRatingSchema = z.enum(['again', 'hard', 'good', 'easy']);

export const subjectInputSchema = z.object({
  name: z.string().trim().min(1, 'Subject name is required').max(120),
  shortName: z.string().trim().max(24).default(''),
  description: z.string().trim().max(500).default(''),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#5b4bd6'),
  academicYearId: z.string().optional(),
});

export const topicInputSchema = z.object({
  subjectId: z.string().min(1),
  academicUnitId: z.string().optional(),
  parentTopicId: z.string().optional(),
  title: z.string().trim().min(1, 'Topic title is required').max(160),
  description: z.string().trim().max(1000).default(''),
  learningObjectives: z.string().trim().max(1000).default(''),
  priority: prioritySchema.default('normal'),
  estimatedDurationSeconds: z.number().int().min(0).optional(),
});

export const resourceInputSchema = z.object({
  title: z.string().trim().min(1, 'Resource title is required').max(160),
  resourceType: resourceTypeSchema,
  description: z.string().trim().max(1000).default(''),
  provider: z.string().trim().max(120).default(''),
  author: z.string().trim().max(120).default(''),
  url: z
    .string()
    .trim()
    .refine(
      (v) => v === '' || /^https?:\/\//i.test(v),
      'URL must start with http:// or https://'
    )
    .optional(),
  trackingMethod: trackingMethodSchema.default('Manual'),
  totalUnits: z.number().min(0).optional(),
});

export const studySessionSegmentInputSchema = z.object({
  subjectId: z.string().optional(),
  topicId: z.string().optional(),
  resourceId: z.string().optional(),
  resourceItemId: z.string().optional(),
  activityType: activityTypeSchema,
  startTime: isoStringSchema,
  endTime: isoStringSchema,
  durationSeconds: z.number().int().min(1, 'Segment duration must be at least 1 second'),
  notes: z.string().max(1000).default(''),
  outcome: z.string().max(400).default(''),
});

export const taskInputSchema = z.object({
  title: z.string().trim().min(1, 'Task title is required').max(200),
  description: z.string().max(1000).default(''),
  taskType: z.enum(['Assignment', 'Homework', 'StudyBlock', 'Revision', 'Exam', 'Personal']),
  subjectId: z.string().optional(),
  topicId: z.string().optional(),
  dueDate: dateOnlySchema.optional(),
  priority: prioritySchema.default('normal'),
  status: z.enum(['NotStarted', 'InProgress', 'Completed', 'Cancelled']).default('NotStarted'),
  notes: z.string().max(1000).default(''),
});

const recordArray = z.array(z.record(z.string(), z.unknown()));

export const studyOSBackupSchema = z.object({
  app: z.literal('StudyOS'),
  backupFormatVersion: z.literal(2),
  schemaVersion: z.number().int().min(1),
  exportedAt: isoStringSchema,
  data: z.object({
    academicYears: recordArray.default([]),
    subjects: recordArray.default([]),
    academicUnits: recordArray.default([]),
    topics: recordArray.default([]),
    resources: recordArray.default([]),
    resourceItems: recordArray.default([]),
    resourceProgress: recordArray.default([]),
    topicResources: recordArray.default([]),
    studyPlans: recordArray.default([]),
    calendarEvents: recordArray.default([]),
    studySessions: recordArray.default([]),
    studySessionSegments: recordArray.default([]),
    topicProgress: recordArray.default([]),
    progressHistory: recordArray.default([]),
    progressSuggestions: recordArray.default([]),
    revisionConfigs: recordArray.default([]),
    revisionSchedules: recordArray.default([]),
    revisionInstances: recordArray.default([]),
    revisionResults: recordArray.default([]),
    questions: recordArray.default([]),
    practiceSessions: recordArray.default([]),
    questionAttempts: recordArray.default([]),
    tasks: recordArray.default([]),
    examinations: recordArray.default([]),
    examinationSubjects: recordArray.default([]),
    examinationTopics: recordArray.default([]),
    notes: recordArray.default([]),
    flashcards: recordArray.default([]),
    flashcardReviews: recordArray.default([]),
    goals: recordArray.default([]),
    books: recordArray.default([]),
    readingSessions: recordArray.default([]),
    reminders: recordArray.default([]),
    userSettings: recordArray.default([]),
  }),
});

// Sanity validator for core entity shapes used in legacy/import checks
export const entityIdSchema = z.object({
  id: z.string().min(1),
  status: statusSchema.optional(),
});

export type EntityStatus = 'active' | 'archived';

export type Priority = 'low' | 'normal' | 'high';

// --- Academics ---

export interface AcademicYear {
  id: string;
  name: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  status: EntityStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Subject {
  id: string;
  academicYearId?: string;
  name: string;
  shortName: string;
  description: string;
  color: string;
  sortOrder: number;
  status: EntityStatus;
  catalogueId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AcademicUnit {
  id: string;
  subjectId: string;
  parentId?: string;
  title: string;
  description: string;
  sortOrder: number;
  status: EntityStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Topic {
  id: string;
  subjectId: string;
  academicUnitId?: string;
  parentTopicId?: string;
  title: string;
  description: string;
  learningObjectives: string;
  priority: Priority;
  estimatedDurationSeconds?: number;
  difficulty?: number; // 0-5
  confidence?: number; // 0-5
  notes?: string;
  sortOrder: number;
  status: EntityStatus;
  createdAt: string;
  updatedAt: string;
}

// --- Resources ---

export type ResourceType =
  | 'Course'
  | 'Class'
  | 'YouTubeChannel'
  | 'YouTubePlaylist'
  | 'Video'
  | 'Textbook'
  | 'ReferenceBook'
  | 'PDF'
  | 'Website'
  | 'Article'
  | 'LectureNotes'
  | 'Other';

export type ResourceItemType =
  | 'Module'
  | 'Lesson'
  | 'Video'
  | 'Chapter'
  | 'Section'
  | 'Item';

export type ResourceTrackingMethod =
  | 'ItemBased'
  | 'PageBased'
  | 'DurationBased'
  | 'PercentageBased'
  | 'Manual';

export type ResourceStatus = 'not_started' | 'in_progress' | 'completed' | 'paused' | 'archived';

export interface Resource {
  id: string;
  title: string;
  resourceType: ResourceType;
  description: string;
  provider: string;
  author: string;
  publisher?: string;
  url?: string;
  startDate?: string;
  completionDate?: string;
  trackingMethod: ResourceTrackingMethod;
  totalUnits?: number; // total pages, minutes, or % (100)
  status: ResourceStatus;
  rating?: number; // 1-5
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface ResourceItem {
  id: string;
  resourceId: string;
  parentItemId?: string;
  title: string;
  itemType: ResourceItemType;
  sortOrder: number;
  estimatedDurationSeconds?: number;
  totalDurationSeconds?: number;
  pageStart?: number;
  pageEnd?: number;
  url?: string;
  status: 'not_started' | 'in_progress' | 'completed';
  createdAt: string;
  updatedAt: string;
}

export interface ResourceProgress {
  id: string;
  resourceId: string;
  resourceItemId?: string;
  trackingMethod: ResourceTrackingMethod;
  status: 'not_started' | 'in_progress' | 'completed';
  progressValue: number;
  progressUnit?: string;
  startedAt?: string;
  completedAt?: string;
  lastAccessedAt?: string;
  notes: string;
  updatedAt: string;
}

export interface TopicResource {
  id: string;
  topicId: string;
  resourceId: string;
  resourceItemId?: string;
  relationshipType: 'primary' | 'supplementary' | 'reference' | 'practice';
  notes: string;
  createdAt: string;
}

// --- Planning & Timetable ---

export type ActivityType =
  | 'Lecture'
  | 'Reading'
  | 'NoteTaking'
  | 'Practice'
  | 'Revision'
  | 'ProblemSolving'
  | 'Research'
  | 'Memorization'
  | 'Other';

export interface StudyPlan {
  id: string;
  title: string;
  description: string;
  activityType: ActivityType;
  subjectId?: string;
  topicIds: string[];
  resourceIds: string[];
  scheduledStart: string; // ISO datetime
  scheduledEnd: string; // ISO datetime
  status: 'planned' | 'completed' | 'skipped' | 'cancelled';
  priority: Priority;
  recurrenceRule?: 'none' | 'daily' | 'weekly';
  createdAt: string;
  updatedAt: string;
}

export type CalendarEventType = 'Class' | 'Coaching' | 'Exam' | 'Commitment' | 'Deadline' | 'Other';

export interface CalendarEvent {
  id: string;
  title: string;
  description: string;
  eventType: CalendarEventType;
  subjectId?: string;
  startDateTime: string; // ISO datetime
  endDateTime: string; // ISO datetime
  recurrenceRule: 'none' | 'daily' | 'weekly';
  status: 'scheduled' | 'completed' | 'cancelled';
  createdAt: string;
  updatedAt: string;
}

// --- Study Sessions & Segments ---

export type RecordingMethod = 'Timer' | 'Manual';

export interface StudySession {
  id: string;
  title: string;
  startTime: string; // ISO UTC
  endTime?: string; // ISO UTC
  durationSeconds: number;
  recordingMethod: RecordingMethod;
  status: 'completed' | 'in_progress';
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface StudySessionSegment {
  id: string;
  studySessionId: string;
  subjectId?: string;
  topicId?: string;
  resourceId?: string;
  resourceItemId?: string;
  activityType: ActivityType;
  startTime: string; // ISO UTC
  endTime: string; // ISO UTC
  durationSeconds: number;
  notes: string;
  outcome: string;
  createdAt: string;
  updatedAt: string;
}

// --- 5-Dimension Progress ---

export type ProgressDimension = 'coverage' | 'learning' | 'practice' | 'revision' | 'mastery';

export type CoverageStatus = 'not_started' | 'partly_covered' | 'fully_covered';
export type LearningStatus = 'not_started' | 'reading_watching' | 'understood' | 'solid';
export type PracticeStatus = 'not_started' | 'attempted' | 'practised' | 'confident';
export type RevisionStatus = 'not_revised' | 'revised_once' | 'revised_twice' | 'retained';
export type MasteryStatus = 'not_assessed' | 'developing' | 'proficient' | 'mastered';

export interface TopicProgress {
  id: string;
  topicId: string;
  coverageStatus: CoverageStatus;
  learningStatus: LearningStatus;
  practiceStatus: PracticeStatus;
  revisionStatus: RevisionStatus;
  masteryStatus: MasteryStatus;
  updatedAt: string;
}

export interface ProgressHistory {
  id: string;
  topicId: string;
  dimension: ProgressDimension;
  previousValue: string;
  newValue: string;
  changedAt: string;
  sourceType: 'manual' | 'suggestion_accepted' | 'migration' | 'revision';
  sourceId?: string;
  notes?: string;
}

export interface ProgressSuggestion {
  id: string;
  topicId: string;
  dimension: ProgressDimension;
  suggestedValue: string;
  reason: string;
  sourceType: 'study_session' | 'resource' | 'practice' | 'revision';
  sourceId: string;
  status: 'pending' | 'accepted' | 'dismissed';
  createdAt: string;
  resolvedAt?: string;
}

// --- Adaptive Revision ---

export type RecallRating = 'again' | 'hard' | 'good' | 'easy';

export interface RevisionConfiguration {
  id: string;
  name: string;
  schedulingMethod: 'adaptive_sm2' | 'fixed_intervals';
  initialInterval: number; // days
  intervalSettings: number[]; // days e.g. [1, 3, 7, 14, 30]
  easeMultiplier: number; // e.g. 2.5
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RevisionSchedule {
  id: string;
  topicId: string;
  configurationId: string;
  nextRevisionDate: string; // YYYY-MM-DD
  currentInterval: number; // days
  easeFactor: number;
  consecutiveSuccessfulReviews: number;
  lastReviewedAt?: string;
  status: 'active' | 'paused' | 'archived';
  createdAt: string;
  updatedAt: string;
}

export type RevisionInstanceStatus =
  | 'upcoming'
  | 'due'
  | 'overdue'
  | 'completed'
  | 'rescheduled'
  | 'cancelled';

export interface RevisionInstance {
  id: string;
  revisionScheduleId: string;
  topicId: string;
  scheduledDate: string; // YYYY-MM-DD
  status: RevisionInstanceStatus;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RevisionResult {
  id: string;
  revisionInstanceId: string;
  topicId: string;
  recallRating: RecallRating;
  notes: string;
  durationSeconds: number;
  completedAt: string;
  createdAt: string;
}

// --- Practice & Question Bank ---

export type QuestionType =
  | 'MCQ'
  | 'Written'
  | 'Numerical'
  | 'ShortAnswer'
  | 'LongAnswer'
  | 'TrueFalse'
  | 'Other';

export type ErrorCategory =
  | 'conceptual'
  | 'calculation'
  | 'careless'
  | 'time_pressure'
  | 'misread'
  | 'memory'
  | 'other';

export interface Question {
  id: string;
  subjectId: string;
  topicId?: string;
  questionType: QuestionType;
  questionText: string;
  options?: string[]; // MCQ choices including correct answer or distractors
  difficulty: Priority;
  marks?: number;
  expectedAnswer?: string;
  explanation?: string;
  source?: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface PracticeSession {
  id: string;
  title: string;
  subjectId?: string;
  startedAt: string;
  completedAt?: string;
  status: 'in_progress' | 'completed';
  totalMarks?: number;
  obtainedMarks?: number;
  durationSeconds: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface QuestionAttempt {
  id: string;
  practiceSessionId?: string;
  questionId: string;
  submittedAnswer: string;
  correctness: 'correct' | 'partial' | 'incorrect' | 'ungraded';
  obtainedMarks?: number;
  timeSpentSeconds?: number;
  errorCategory?: ErrorCategory;
  reflection?: string;
  attemptedAt: string;
  createdAt: string;
}

// --- Assignments & Tasks ---

export type TaskType = 'Assignment' | 'Homework' | 'StudyBlock' | 'Revision' | 'Exam' | 'Personal';
export type TaskStatus = 'NotStarted' | 'InProgress' | 'Completed' | 'Cancelled';

export interface Task {
  id: string;
  title: string;
  description: string;
  taskType: TaskType;
  subjectId?: string;
  topicId?: string;
  dueDate?: string; // YYYY-MM-DD
  priority: Priority;
  status: TaskStatus;
  completedAt?: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

// --- Examinations ---

export type ExaminationType = 'School' | 'ModelTest' | 'Mock' | 'Olympiad' | 'Practice' | 'Other';

export interface Examination {
  id: string;
  name: string;
  examinationType: ExaminationType;
  startDate: string; // YYYY-MM-DD
  endDate?: string;
  description: string;
  status: 'upcoming' | 'ongoing' | 'completed';
  createdAt: string;
  updatedAt: string;
}

export interface ExaminationSubject {
  id: string;
  examinationId: string;
  subjectId: string;
  maximumMarks?: number;
  obtainedMarks?: number;
  durationMinutes?: number;
  examinationDate?: string;
  notes: string;
}

export interface ExaminationTopic {
  id: string;
  examinationSubjectId: string;
  topicId: string;
}

// --- Notes, Flashcards, Goals ---

export type NoteType =
  | 'General'
  | 'Definition'
  | 'Explanation'
  | 'Formula'
  | 'Summary'
  | 'LectureNote'
  | 'Research'
  | 'Other';

export interface Note {
  id: string;
  title: string;
  content: string;
  noteType: NoteType;
  subjectId?: string;
  topicId?: string;
  tags: string[];
  isFavourite: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Flashcard {
  id: string;
  front: string;
  back: string;
  subjectId?: string;
  topicId?: string;
  tags: string[];
  difficulty: Priority;
  nextReviewDate?: string; // YYYY-MM-DD
  currentGapDays: number;
  createdAt: string;
  updatedAt: string;
}

export interface FlashcardReview {
  id: string;
  flashcardId: string;
  recallRating: RecallRating;
  reviewedAt: string;
  nextReviewDate?: string;
}

export interface StudyGoal {
  id: string;
  title: string;
  description: string;
  subjectId?: string;
  targetDate?: string;
  currentValue: number;
  targetValue: number;
  unit: string;
  status: 'active' | 'completed' | 'archived';
  createdAt: string;
  updatedAt: string;
}

// --- Book Reading ---

export interface Book {
  id: string;
  title: string;
  author: string;
  publisher?: string;
  subjectId?: string;
  totalPages?: number;
  currentPage: number;
  startDate?: string;
  completionDate?: string;
  status: 'to_read' | 'reading' | 'completed' | 'paused';
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReadingSession {
  id: string;
  bookId: string;
  studySessionId?: string; // Explicit link — prevents double counting in analytics!
  startTime: string; // ISO UTC
  endTime: string; // ISO UTC
  startPage?: number;
  endPage?: number;
  durationSeconds: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

// --- Reminders & Settings ---

export interface Reminder {
  id: string;
  title: string;
  description: string;
  reminderType: 'study' | 'assignment' | 'revision' | 'exam' | 'reading' | 'other';
  scheduledAt: string; // ISO datetime
  relatedEntityType?: string;
  relatedEntityId?: string;
  status: 'pending' | 'done' | 'dismissed';
  createdAt: string;
  updatedAt: string;
}

export interface UserSettings {
  id: string; // 'default'
  theme: 'light' | 'dark';
  dateFormat: 'YYYY-MM-DD' | 'MMM D, YYYY' | 'DD/MM/YYYY';
  timeFormat: '12h' | '24h';
  timezone: string;
  defaultDailyGoalMinutes: number;
  subjectsView: 'grid' | 'list';
  notificationsEnabled: boolean;
  defaultRevisionConfigId?: string;
  weekStartsOn: 'saturday' | 'sunday' | 'monday';
  createdAt: string;
  updatedAt: string;
}

// --- Backup Envelope ---

export interface StudyOSBackup {
  app: 'StudyOS';
  backupFormatVersion: 2;
  schemaVersion: number;
  exportedAt: string;
  data: {
    academicYears: AcademicYear[];
    subjects: Subject[];
    academicUnits: AcademicUnit[];
    topics: Topic[];
    resources: Resource[];
    resourceItems: ResourceItem[];
    resourceProgress: ResourceProgress[];
    topicResources: TopicResource[];
    studyPlans: StudyPlan[];
    calendarEvents: CalendarEvent[];
    studySessions: StudySession[];
    studySessionSegments: StudySessionSegment[];
    topicProgress: TopicProgress[];
    progressHistory: ProgressHistory[];
    progressSuggestions: ProgressSuggestion[];
    revisionConfigs: RevisionConfiguration[];
    revisionSchedules: RevisionSchedule[];
    revisionInstances: RevisionInstance[];
    revisionResults: RevisionResult[];
    questions: Question[];
    practiceSessions: PracticeSession[];
    questionAttempts: QuestionAttempt[];
    tasks: Task[];
    examinations: Examination[];
    examinationSubjects: ExaminationSubject[];
    examinationTopics: ExaminationTopic[];
    notes: Note[];
    flashcards: Flashcard[];
    flashcardReviews: FlashcardReview[];
    goals: StudyGoal[];
    books: Book[];
    readingSessions: ReadingSession[];
    reminders: Reminder[];
    userSettings: UserSettings[];
  };
}

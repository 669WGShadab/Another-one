import { db } from '../db';
import {
  applyProgressPatch,
  createDefaultTopicProgress,
  getProgressValue,
  suggestProgressFromActivity,
} from '../domain/progress';
import {
  calculateNextRevision,
  DEFAULT_REVISION_CONFIG,
  nextFlashcardGapDays,
} from '../domain/revision';
import { addDaysToDateKey, generateId, localDateKey, nowISO } from '../domain/time';
import type {
  ActivityType,
  ErrorCategory,
  ProgressDimension,
  ProgressHistory,
  ProgressSuggestion,
  ReadingSession,
  RecallRating,
  RevisionInstance,
  RevisionSchedule,
  StudySession,
  StudySessionSegment,
} from '../types';

export interface SegmentDraft {
  subjectId?: string;
  topicId?: string;
  resourceId?: string;
  resourceItemId?: string;
  activityType: ActivityType;
  startTime: string;
  endTime: string;
  durationSeconds: number;
  notes: string;
  outcome: string;
}

/**
 * Atomically saves a StudySession with its activity segments and generates
 * non-destructive hybrid progress suggestions (never silently overwriting user choices).
 */
export async function saveStudySessionWithSegments(
  sessionInput: Omit<StudySession, 'id' | 'createdAt' | 'updatedAt'>,
  segments: SegmentDraft[]
): Promise<string> {
  const now = nowISO();
  const sessionId = generateId();

  await db.transaction(
    'rw',
    [db.studySessions, db.studySessionSegments, db.topicProgress, db.progressSuggestions],
    async () => {
      const session: StudySession = {
        ...sessionInput,
        id: sessionId,
        createdAt: now,
        updatedAt: now,
      };
      await db.studySessions.add(session);

      for (const seg of segments) {
        const record: StudySessionSegment = {
          id: generateId(),
          studySessionId: sessionId,
          subjectId: seg.subjectId || undefined,
          topicId: seg.topicId || undefined,
          resourceId: seg.resourceId || undefined,
          resourceItemId: seg.resourceItemId || undefined,
          activityType: seg.activityType,
          startTime: seg.startTime,
          endTime: seg.endTime,
          durationSeconds: Math.max(0, Math.round(seg.durationSeconds)),
          notes: seg.notes.trim(),
          outcome: seg.outcome.trim(),
          createdAt: now,
          updatedAt: now,
        };
        await db.studySessionSegments.add(record);

        if (record.topicId) {
          let current = await db.topicProgress.where('topicId').equals(record.topicId).first();
          if (!current) {
            current = createDefaultTopicProgress(record.topicId);
            await db.topicProgress.add(current);
          }
          const suggestion = suggestProgressFromActivity(record.activityType, current);
          if (suggestion) {
            const exists = await db.progressSuggestions
              .where('topicId')
              .equals(record.topicId)
              .filter(
                (s) =>
                  s.status === 'pending' &&
                  s.dimension === suggestion.dimension &&
                  s.suggestedValue === suggestion.suggestedValue
              )
              .first();
            if (!exists) {
              const sugRecord: ProgressSuggestion = {
                id: generateId(),
                topicId: record.topicId,
                dimension: suggestion.dimension,
                suggestedValue: suggestion.suggestedValue,
                reason: suggestion.reason,
                sourceType: 'study_session',
                sourceId: sessionId,
                status: 'pending',
                createdAt: now,
              };
              await db.progressSuggestions.add(sugRecord);
            }
          }
        }
      }
    }
  );

  return sessionId;
}

export async function deleteStudySessionCascade(sessionId: string): Promise<void> {
  await db.transaction(
    'rw',
    [db.studySessions, db.studySessionSegments, db.readingSessions],
    async () => {
      await db.studySessionSegments.where('studySessionId').equals(sessionId).delete();
      // Preserve reading history by detaching the link rather than deleting the reading session.
      const linkedReading = await db.readingSessions.where('studySessionId').equals(sessionId).toArray();
      for (const rs of linkedReading) {
        await db.readingSessions.update(rs.id, { studySessionId: undefined, updatedAt: nowISO() });
      }
      await db.studySessions.delete(sessionId);
    }
  );
}

/**
 * Updates one independent progress dimension for a topic and appends to ProgressHistory.
 */
export async function updateTopicProgressDimension(
  topicId: string,
  dimension: ProgressDimension,
  newValue: string,
  sourceType: ProgressHistory['sourceType'] = 'manual',
  sourceId?: string,
  notes?: string
): Promise<void> {
  const now = nowISO();
  await db.transaction('rw', [db.topicProgress, db.progressHistory], async () => {
    let current = await db.topicProgress.where('topicId').equals(topicId).first();
    if (!current) {
      current = createDefaultTopicProgress(topicId);
    }
    const previousValue = getProgressValue(current, dimension);
    if (previousValue === newValue) return;

    const updated = applyProgressPatch(current, dimension, newValue);
    await db.topicProgress.put(updated);

    await db.progressHistory.add({
      id: generateId(),
      topicId,
      dimension,
      previousValue,
      newValue,
      changedAt: now,
      sourceType,
      sourceId,
      notes,
    });
  });
}

export async function resolveProgressSuggestion(
  suggestionId: string,
  decision: 'accepted' | 'dismissed'
): Promise<void> {
  const now = nowISO();
  await db.transaction(
    'rw',
    [db.progressSuggestions, db.topicProgress, db.progressHistory],
    async () => {
      const sug = await db.progressSuggestions.get(suggestionId);
      if (!sug || sug.status !== 'pending') return;

      await db.progressSuggestions.update(suggestionId, {
        status: decision,
        resolvedAt: now,
      });

      if (decision === 'accepted') {
        let current = await db.topicProgress.where('topicId').equals(sug.topicId).first();
        if (!current) {
          current = createDefaultTopicProgress(sug.topicId);
        }
        const prev = getProgressValue(current, sug.dimension);
        const updated = applyProgressPatch(current, sug.dimension, sug.suggestedValue);
        await db.topicProgress.put(updated);
        await db.progressHistory.add({
          id: generateId(),
          topicId: sug.topicId,
          dimension: sug.dimension,
          previousValue: prev,
          newValue: sug.suggestedValue,
          changedAt: now,
          sourceType: 'suggestion_accepted',
          sourceId: sug.sourceId,
          notes: sug.reason,
        });
      }
    }
  );
}

/**
 * Enrolls a topic in adaptive spaced-repetition scheduling (creates initial instance).
 */
export async function enrollTopicInRevision(
  topicId: string,
  startDateKey: string = localDateKey(),
  configId?: string
): Promise<void> {
  const now = nowISO();
  await db.transaction(
    'rw',
    [db.revisionConfigs, db.revisionSchedules, db.revisionInstances],
    async () => {
      const existing = await db.revisionSchedules.where('topicId').equals(topicId).first();
      if (existing) {
        await db.revisionSchedules.update(existing.id, { status: 'active', updatedAt: now });
        return;
      }

      const cfg =
        (configId ? await db.revisionConfigs.get(configId) : null) ??
        (await db.revisionConfigs.where('isDefault').equals(1).first().catch(() => undefined)) ??
        (await db.revisionConfigs.toCollection().first()) ??
        DEFAULT_REVISION_CONFIG;

      const schedule: RevisionSchedule = {
        id: generateId(),
        topicId,
        configurationId: cfg.id,
        nextRevisionDate: startDateKey,
        currentInterval: cfg.initialInterval,
        easeFactor: cfg.easeMultiplier,
        consecutiveSuccessfulReviews: 0,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      };
      await db.revisionSchedules.add(schedule);

      const instance: RevisionInstance = {
        id: generateId(),
        revisionScheduleId: schedule.id,
        topicId,
        scheduledDate: startDateKey,
        status: startDateKey < localDateKey() ? 'overdue' : startDateKey === localDateKey() ? 'due' : 'upcoming',
        createdAt: now,
        updatedAt: now,
      };
      await db.revisionInstances.add(instance);
    }
  );
}

/**
 * Completes a revision instance, writes an immutable RevisionResult, schedules the next instance,
 * and suggests updating the topic's Revision progress dimension.
 */
export async function completeRevisionInstance(
  instanceId: string,
  recallRating: RecallRating,
  durationSeconds: number,
  notes: string
): Promise<void> {
  const now = nowISO();
  const today = localDateKey();

  await db.transaction(
    'rw',
    [
      db.revisionInstances,
      db.revisionResults,
      db.revisionSchedules,
      db.revisionConfigs,
      db.topicProgress,
      db.progressSuggestions,
    ],
    async () => {
      const instance = await db.revisionInstances.get(instanceId);
      if (!instance) return;
      const schedule = await db.revisionSchedules.get(instance.revisionScheduleId);
      if (!schedule) return;
      const config =
        (await db.revisionConfigs.get(schedule.configurationId)) ?? DEFAULT_REVISION_CONFIG;

      await db.revisionInstances.update(instanceId, {
        status: 'completed',
        completedAt: now,
        updatedAt: now,
      });

      await db.revisionResults.add({
        id: generateId(),
        revisionInstanceId: instanceId,
        topicId: instance.topicId,
        recallRating,
        notes: notes.trim(),
        durationSeconds: Math.max(0, Math.round(durationSeconds)),
        completedAt: now,
        createdAt: now,
      });

      const next = calculateNextRevision(schedule, config, recallRating, today);
      await db.revisionSchedules.update(schedule.id, {
        nextRevisionDate: next.nextDate,
        currentInterval: next.nextIntervalDays,
        easeFactor: next.nextEaseFactor,
        consecutiveSuccessfulReviews: next.nextConsecutive,
        lastReviewedAt: now,
        updatedAt: now,
      });

      await db.revisionInstances.add({
        id: generateId(),
        revisionScheduleId: schedule.id,
        topicId: instance.topicId,
        scheduledDate: next.nextDate,
        status: next.nextDate === today ? 'due' : 'upcoming',
        createdAt: now,
        updatedAt: now,
      });

      if (recallRating !== 'again') {
        let progress = await db.topicProgress.where('topicId').equals(instance.topicId).first();
        if (!progress) {
          progress = createDefaultTopicProgress(instance.topicId);
          await db.topicProgress.add(progress);
        }
        const suggested =
          progress.revisionStatus === 'not_revised'
            ? 'revised_once'
            : progress.revisionStatus === 'revised_once'
            ? 'revised_twice'
            : null;
        if (suggested) {
          await db.progressSuggestions.add({
            id: generateId(),
            topicId: instance.topicId,
            dimension: 'revision',
            suggestedValue: suggested,
            reason: `Revision completed with "${recallRating}" recall rating.`,
            sourceType: 'revision',
            sourceId: instanceId,
            status: 'pending',
            createdAt: now,
          });
        }
      }
    }
  );
}

/** Manual rescheduling preserves the old RevisionInstance as 'rescheduled' rather than erasing it. */
export async function rescheduleRevisionInstance(
  instanceId: string,
  newDateKey: string
): Promise<void> {
  const now = nowISO();
  await db.transaction('rw', [db.revisionInstances, db.revisionSchedules], async () => {
    const instance = await db.revisionInstances.get(instanceId);
    if (!instance) return;
    await db.revisionInstances.update(instanceId, {
      status: 'rescheduled',
      updatedAt: now,
    });
    await db.revisionInstances.add({
      id: generateId(),
      revisionScheduleId: instance.revisionScheduleId,
      topicId: instance.topicId,
      scheduledDate: newDateKey,
      status: newDateKey < localDateKey() ? 'overdue' : newDateKey === localDateKey() ? 'due' : 'upcoming',
      createdAt: now,
      updatedAt: now,
    });
    await db.revisionSchedules.update(instance.revisionScheduleId, {
      nextRevisionDate: newDateKey,
      updatedAt: now,
    });
  });
}

/** Records an append-only QuestionAttempt (never overwrites prior attempts). */
export async function recordQuestionAttempt(input: {
  questionId: string;
  practiceSessionId?: string;
  submittedAnswer: string;
  correctness: 'correct' | 'partial' | 'incorrect' | 'ungraded';
  obtainedMarks?: number;
  timeSpentSeconds?: number;
  errorCategory?: ErrorCategory;
  reflection?: string;
}): Promise<void> {
  const now = nowISO();
  await db.questionAttempts.add({
    id: generateId(),
    practiceSessionId: input.practiceSessionId,
    questionId: input.questionId,
    submittedAnswer: input.submittedAnswer,
    correctness: input.correctness,
    obtainedMarks: input.obtainedMarks,
    timeSpentSeconds: input.timeSpentSeconds,
    errorCategory: input.errorCategory,
    reflection: input.reflection?.trim(),
    attemptedAt: now,
    createdAt: now,
  });
}

export async function reviewFlashcard(flashcardId: string, rating: RecallRating): Promise<void> {
  const now = nowISO();
  const today = localDateKey();
  await db.transaction('rw', [db.flashcards, db.flashcardReviews], async () => {
    const card = await db.flashcards.get(flashcardId);
    if (!card) return;
    const gap = nextFlashcardGapDays(rating, card.currentGapDays);
    const nextDate = addDaysToDateKey(today, gap);
    await db.flashcards.update(flashcardId, {
      currentGapDays: gap,
      nextReviewDate: nextDate,
      updatedAt: now,
    });
    await db.flashcardReviews.add({
      id: generateId(),
      flashcardId,
      recallRating: rating,
      reviewedAt: now,
      nextReviewDate: nextDate,
    });
  });
}

/** Saves a ReadingSession and updates book currentPage if higher. */
export async function saveReadingSession(
  input: Omit<ReadingSession, 'id' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const now = nowISO();
  await db.transaction('rw', [db.readingSessions, db.books], async () => {
    await db.readingSessions.add({
      ...input,
      id: generateId(),
      createdAt: now,
      updatedAt: now,
    });
    if (input.endPage !== undefined) {
      const book = await db.books.get(input.bookId);
      if (book) {
        const nextPage = Math.max(book.currentPage || 0, input.endPage);
        const completed =
          book.totalPages !== undefined && book.totalPages > 0 && nextPage >= book.totalPages;
        await db.books.update(book.id, {
          currentPage: nextPage,
          status: completed ? 'completed' : book.status === 'to_read' ? 'reading' : book.status,
          completionDate: completed ? localDateKey() : book.completionDate,
          updatedAt: now,
        });
      }
    }
  });
}

export async function createTopicWithProgress(input: {
  subjectId: string;
  academicUnitId?: string;
  parentTopicId?: string;
  title: string;
  description?: string;
  learningObjectives?: string;
  priority?: 'low' | 'normal' | 'high';
  sortOrder: number;
}): Promise<string> {
  const now = nowISO();
  const id = generateId();
  await db.transaction('rw', [db.topics, db.topicProgress], async () => {
    await db.topics.add({
      id,
      subjectId: input.subjectId,
      academicUnitId: input.academicUnitId,
      parentTopicId: input.parentTopicId,
      title: input.title.trim(),
      description: input.description?.trim() ?? '',
      learningObjectives: input.learningObjectives?.trim() ?? '',
      priority: input.priority ?? 'normal',
      sortOrder: input.sortOrder,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });
    await db.topicProgress.add(createDefaultTopicProgress(id));
  });
  return id;
}

export async function updateResourceProgressWithSuggestion(
  resourceId: string,
  progressValue: number,
  status: 'not_started' | 'in_progress' | 'completed',
  totalUnits?: number
): Promise<void> {
  const now = nowISO();
  await db.transaction(
    'rw',
    [db.resources, db.resourceProgress, db.topicResources, db.topicProgress, db.progressSuggestions],
    async () => {
      await db.resources.update(resourceId, {
        status: status === 'completed' ? 'completed' : status === 'in_progress' ? 'in_progress' : 'not_started',
        completionDate: status === 'completed' ? localDateKey() : undefined,
        updatedAt: now,
      });

      const existing = await db.resourceProgress
        .where('resourceId')
        .equals(resourceId)
        .filter((p) => !p.resourceItemId)
        .first();
      const resource = await db.resources.get(resourceId);

      if (existing) {
        await db.resourceProgress.update(existing.id, {
          progressValue,
          status,
          completedAt: status === 'completed' ? now : undefined,
          lastAccessedAt: now,
          updatedAt: now,
        });
      } else {
        await db.resourceProgress.add({
          id: generateId(),
          resourceId,
          trackingMethod: resource?.trackingMethod ?? 'Manual',
          status,
          progressValue,
          progressUnit: totalUnits ? `/ ${totalUnits}` : undefined,
          startedAt: now,
          completedAt: status === 'completed' ? now : undefined,
          lastAccessedAt: now,
          notes: '',
          updatedAt: now,
        });
      }

      // Suggest Coverage/Learning updates for linked topics — NEVER auto-mark Mastery!
      if (status === 'in_progress' || status === 'completed') {
        const links = await db.topicResources.where('resourceId').equals(resourceId).toArray();
        for (const link of links) {
          const tp = await db.topicProgress.where('topicId').equals(link.topicId).first();
          if (!tp) continue;
          if (tp.coverageStatus === 'not_started') {
            const exists = await db.progressSuggestions
              .where('topicId')
              .equals(link.topicId)
              .filter((s) => s.status === 'pending' && s.dimension === 'coverage')
              .first();
            if (!exists) {
              await db.progressSuggestions.add({
                id: generateId(),
                topicId: link.topicId,
                dimension: 'coverage',
                suggestedValue: status === 'completed' ? 'fully_covered' : 'partly_covered',
                reason: `Progress updated on resource "${resource?.title ?? 'resource'}".`,
                sourceType: 'resource',
                sourceId: resourceId,
                status: 'pending',
                createdAt: now,
              });
            }
          }
        }
      }
    }
  );
}

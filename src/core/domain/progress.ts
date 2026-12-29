import type {
  ActivityType,
  CoverageStatus,
  LearningStatus,
  MasteryStatus,
  PracticeStatus,
  ProgressDimension,
  RevisionStatus,
  TopicProgress,
} from '../types';
import { generateId, nowISO } from './time';

export interface DimensionDefinition {
  key: ProgressDimension;
  label: string;
  field: keyof Pick<
    TopicProgress,
    'coverageStatus' | 'learningStatus' | 'practiceStatus' | 'revisionStatus' | 'masteryStatus'
  >;
  levels: { value: string; label: string }[];
  targetIndex: number; // threshold index for summary bars
}

export const PROGRESS_DIMENSIONS: DimensionDefinition[] = [
  {
    key: 'coverage',
    label: 'Coverage',
    field: 'coverageStatus',
    levels: [
      { value: 'not_started', label: 'Not started' },
      { value: 'partly_covered', label: 'Partly covered' },
      { value: 'fully_covered', label: 'Fully covered' },
    ],
    targetIndex: 2,
  },
  {
    key: 'learning',
    label: 'Learning',
    field: 'learningStatus',
    levels: [
      { value: 'not_started', label: 'Not started' },
      { value: 'reading_watching', label: 'Reading / watching' },
      { value: 'understood', label: 'Understood' },
      { value: 'solid', label: 'Solid grasp' },
    ],
    targetIndex: 2,
  },
  {
    key: 'practice',
    label: 'Practice',
    field: 'practiceStatus',
    levels: [
      { value: 'not_started', label: 'Not started' },
      { value: 'attempted', label: 'Attempted' },
      { value: 'practised', label: 'Practised' },
      { value: 'confident', label: 'Confident' },
    ],
    targetIndex: 2,
  },
  {
    key: 'revision',
    label: 'Revision',
    field: 'revisionStatus',
    levels: [
      { value: 'not_revised', label: 'Not revised' },
      { value: 'revised_once', label: 'Revised once' },
      { value: 'revised_twice', label: 'Revised twice' },
      { value: 'retained', label: 'Retained' },
    ],
    targetIndex: 1,
  },
  {
    key: 'mastery',
    label: 'Mastery',
    field: 'masteryStatus',
    levels: [
      { value: 'not_assessed', label: 'Not assessed' },
      { value: 'developing', label: 'Developing' },
      { value: 'proficient', label: 'Proficient' },
      { value: 'mastered', label: 'Mastered' },
    ],
    targetIndex: 2,
  },
];

export function createDefaultTopicProgress(topicId: string): TopicProgress {
  return {
    id: generateId(),
    topicId,
    coverageStatus: 'not_started',
    learningStatus: 'not_started',
    practiceStatus: 'not_started',
    revisionStatus: 'not_revised',
    masteryStatus: 'not_assessed',
    updatedAt: nowISO(),
  };
}

export function getDimensionIndex(dim: ProgressDimension, value: string): number {
  const def = PROGRESS_DIMENSIONS.find((d) => d.key === dim);
  if (!def) return 0;
  const idx = def.levels.findIndex((l) => l.value === value);
  return idx >= 0 ? idx : 0;
}

export function getDimensionLabel(dim: ProgressDimension, value: string): string {
  const def = PROGRESS_DIMENSIONS.find((d) => d.key === dim);
  return def?.levels.find((l) => l.value === value)?.label ?? value;
}

export function getProgressValue(progress: TopicProgress, dim: ProgressDimension): string {
  const def = PROGRESS_DIMENSIONS.find((d) => d.key === dim)!;
  return progress[def.field];
}

export function applyProgressPatch(
  progress: TopicProgress,
  dim: ProgressDimension,
  newValue: string
): TopicProgress {
  const updated = { ...progress, updatedAt: nowISO() };
  switch (dim) {
    case 'coverage':
      updated.coverageStatus = newValue as CoverageStatus;
      break;
    case 'learning':
      updated.learningStatus = newValue as LearningStatus;
      break;
    case 'practice':
      updated.practiceStatus = newValue as PracticeStatus;
      break;
    case 'revision':
      updated.revisionStatus = newValue as RevisionStatus;
      break;
    case 'mastery':
      updated.masteryStatus = newValue as MasteryStatus;
      break;
  }
  return updated;
}

/**
 * Pure hybrid progress suggestion rule.
 * IMPORTANT (PRODUCT_SPEC §28.6 & CLAUDE.md §7):
 * Completing a lecture, video, or resource NEVER suggests or marks Mastery automatically.
 */
export function suggestProgressFromActivity(
  activityType: ActivityType,
  current: TopicProgress
): { dimension: ProgressDimension; suggestedValue: string; reason: string } | null {
  if (activityType === 'Lecture' || activityType === 'Reading' || activityType === 'NoteTaking') {
    if (current.coverageStatus === 'not_started') {
      return {
        dimension: 'coverage',
        suggestedValue: 'partly_covered',
        reason: `You logged a ${activityType.toLowerCase()} session on this topic.`,
      };
    }
    if (current.learningStatus === 'not_started') {
      return {
        dimension: 'learning',
        suggestedValue: 'reading_watching',
        reason: `You logged a ${activityType.toLowerCase()} session on this topic.`,
      };
    }
  }

  if (activityType === 'Practice' || activityType === 'ProblemSolving') {
    if (current.practiceStatus === 'not_started') {
      return {
        dimension: 'practice',
        suggestedValue: 'attempted',
        reason: 'You logged a practice / problem-solving session on this topic.',
      };
    }
  }

  if (activityType === 'Revision' || activityType === 'Memorization') {
    if (current.revisionStatus === 'not_revised') {
      return {
        dimension: 'revision',
        suggestedValue: 'revised_once',
        reason: 'You completed a revision session on this topic.',
      };
    }
  }

  return null;
}

export function summarizeProgress(
  topicIds: string[],
  progressByTopic: Map<string, TopicProgress>
): { dimension: DimensionDefinition; met: number; total: number; percent: number }[] {
  const total = topicIds.length;
  return PROGRESS_DIMENSIONS.map((def) => {
    let met = 0;
    for (const id of topicIds) {
      const p = progressByTopic.get(id);
      if (!p) continue;
      if (getDimensionIndex(def.key, getProgressValue(p, def.key)) >= def.targetIndex) {
        met += 1;
      }
    }
    return {
      dimension: def,
      met,
      total,
      percent: total === 0 ? 0 : Math.round((met / total) * 100),
    };
  });
}

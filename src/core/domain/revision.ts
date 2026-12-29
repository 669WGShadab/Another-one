import type { RecallRating, RevisionConfiguration, RevisionInstance, RevisionSchedule } from '../types';
import { addDaysToDateKey, localDateKey, nowISO } from './time';

export const DEFAULT_REVISION_CONFIG: RevisionConfiguration = {
  id: 'rev-cfg-default',
  name: 'Balanced Spaced Repetition',
  schedulingMethod: 'adaptive_sm2',
  initialInterval: 1,
  intervalSettings: [1, 3, 7, 14, 30, 60],
  easeMultiplier: 2.5,
  isDefault: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

export interface NextRevisionCalculation {
  nextDate: string;
  nextIntervalDays: number;
  nextEaseFactor: number;
  nextConsecutive: number;
}

/**
 * Deterministic, testable adaptive spaced-repetition scheduler.
 * Considers recall rating, current interval, consecutive successes, ease factor,
 * and configured intervals.
 */
export function calculateNextRevision(
  schedule: Pick<RevisionSchedule, 'currentInterval' | 'easeFactor' | 'consecutiveSuccessfulReviews'>,
  config: RevisionConfiguration,
  rating: RecallRating,
  referenceDateKey: string = localDateKey()
): NextRevisionCalculation {
  let ease = schedule.easeFactor || config.easeMultiplier || 2.5;
  let consecutive = schedule.consecutiveSuccessfulReviews || 0;
  let interval = schedule.currentInterval || config.initialInterval || 1;

  if (config.schedulingMethod === 'fixed_intervals') {
    const steps = config.intervalSettings.length > 0 ? config.intervalSettings : [1, 3, 7, 14, 30];
    if (rating === 'again') {
      consecutive = 0;
      interval = steps[0];
    } else if (rating === 'hard') {
      const idx = Math.min(steps.length - 1, Math.max(0, consecutive - 1));
      interval = steps[idx];
    } else if (rating === 'good') {
      const idx = Math.min(steps.length - 1, consecutive);
      interval = steps[idx];
      consecutive += 1;
    } else {
      const idx = Math.min(steps.length - 1, consecutive + 1);
      interval = steps[idx];
      consecutive += 2;
    }
    return {
      nextDate: addDaysToDateKey(referenceDateKey, interval),
      nextIntervalDays: interval,
      nextEaseFactor: ease,
      nextConsecutive: consecutive,
    };
  }

  // Adaptive SM-2 inspired scheduling
  if (rating === 'again') {
    consecutive = 0;
    ease = Math.max(1.3, Number((ease - 0.2).toFixed(2)));
    interval = Math.max(1, config.initialInterval || 1);
  } else if (rating === 'hard') {
    ease = Math.max(1.3, Number((ease - 0.12).toFixed(2)));
    interval = consecutive === 0 ? Math.max(1, config.initialInterval) : Math.max(1, Math.round(interval * 1.2));
  } else if (rating === 'good') {
    consecutive += 1;
    if (consecutive === 1) interval = config.initialInterval || 1;
    else if (consecutive === 2) interval = Math.max(3, config.intervalSettings[1] ?? 3);
    else interval = Math.max(2, Math.round(interval * ease));
  } else {
    // easy
    consecutive += 1;
    ease = Math.min(3.2, Number((ease + 0.15).toFixed(2)));
    if (consecutive === 1) interval = Math.max(3, config.intervalSettings[1] ?? 4);
    else if (consecutive === 2) interval = Math.max(7, config.intervalSettings[2] ?? 7);
    else interval = Math.max(4, Math.round(interval * ease * 1.25));
  }

  return {
    nextDate: addDaysToDateKey(referenceDateKey, interval),
    nextIntervalDays: Math.min(365, interval),
    nextEaseFactor: ease,
    nextConsecutive: consecutive,
  };
}

export function deriveInstanceDisplayStatus(
  instance: RevisionInstance,
  todayKey: string = localDateKey()
): RevisionInstance['status'] {
  if (
    instance.status === 'completed' ||
    instance.status === 'rescheduled' ||
    instance.status === 'cancelled'
  ) {
    return instance.status;
  }
  if (instance.scheduledDate < todayKey) return 'overdue';
  if (instance.scheduledDate === todayKey) return 'due';
  return 'upcoming';
}

export function nextRevisionPreviewLabel(
  schedule: RevisionSchedule,
  config: RevisionConfiguration,
  rating: RecallRating
): string {
  const calc = calculateNextRevision(schedule, config, rating);
  return `${calc.nextIntervalDays}d`;
}

export function nextFlashcardGapDays(rating: RecallRating, currentGapDays = 0): number {
  if (rating === 'again') return 0;
  if (rating === 'hard') return 1;
  if (rating === 'good') return Math.max(3, currentGapDays * 2);
  return Math.max(7, currentGapDays * 3);
}

export function touchTimestamp() {
  return nowISO();
}

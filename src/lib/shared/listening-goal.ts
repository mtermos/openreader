import { calendarDay } from '@/lib/shared/word-review';

/** Minutes a reader can aim to listen each day. Zero turns the goal off. */
export const LISTENING_GOAL_MINUTES = [0, 10, 20, 30, 60] as const;

const DAY_SECONDS = 24 * 60 * 60;

export type ListeningGoal = {
  /** The daily goal in minutes. Zero means no goal, and nothing is counted. */
  minutes: number;
  /** The calendar day `seconds` belongs to. */
  day: string | null;
  seconds: number;
};

export const NO_LISTENING_GOAL: ListeningGoal = { minutes: 0, day: null, seconds: 0 };

export function normalizeListeningGoal(value: unknown): ListeningGoal {
  if (!value || typeof value !== 'object') return NO_LISTENING_GOAL;
  const record = value as Record<string, unknown>;
  const minutes = typeof record.minutes === 'number' && Number.isFinite(record.minutes)
    ? Math.min(24 * 60, Math.max(0, Math.round(record.minutes)))
    : 0;
  const day = typeof record.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(record.day) ? record.day : null;
  const seconds = day !== null && typeof record.seconds === 'number' && Number.isFinite(record.seconds)
    ? Math.min(DAY_SECONDS, Math.max(0, Math.round(record.seconds)))
    : 0;
  return { minutes, day, seconds };
}

/** A new goal keeps what was already heard today. */
export function setListeningGoalMinutes(state: ListeningGoal, minutes: number): ListeningGoal {
  return normalizeListeningGoal({ ...state, minutes });
}

/** Time the player actually ran. A new day starts from zero, and no goal counts nothing. */
export function addListeningSeconds(
  state: ListeningGoal,
  seconds: number,
  today = calendarDay(new Date()),
): ListeningGoal {
  const whole = Number.isFinite(seconds) ? Math.round(seconds) : 0;
  if (state.minutes <= 0 || whole <= 0) return state;
  const heard = state.day === today ? state.seconds : 0;
  return { minutes: state.minutes, day: today, seconds: Math.min(DAY_SECONDS, heard + whole) };
}

export type ListeningGoalProgress = {
  goalMinutes: number;
  /** Whole minutes heard today. */
  heardMinutes: number;
  /** From 0 to 1. */
  fraction: number;
  met: boolean;
};

/** Today's progress, or null when there is no goal. Yesterday's time does not carry over. */
export function listeningGoalProgress(
  state: ListeningGoal,
  today = calendarDay(new Date()),
): ListeningGoalProgress | null {
  if (state.minutes <= 0) return null;
  const seconds = state.day === today ? state.seconds : 0;
  const goalSeconds = state.minutes * 60;
  return {
    goalMinutes: state.minutes,
    heardMinutes: Math.floor(seconds / 60),
    fraction: Math.min(1, seconds / goalSeconds),
    met: seconds >= goalSeconds,
  };
}

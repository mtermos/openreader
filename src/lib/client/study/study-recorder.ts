import { addCalendarDays, calendarDay } from '@/lib/shared/calendar-day';
import type { StudyEntry, StudyLanguage } from '@/lib/shared/study-progress';

/** The server takes entries this many days back. Older ones could never be saved. */
const KEPT_DAYS = 7;

type Send = (today: string, entries: StudyEntry[], options: { keepalive: boolean }) => Promise<void>;

/**
 * Holds listening time and answers until they are sent. Each addition belongs
 * to the day it happened, so an evening that crosses midnight fills both days.
 * What could not be sent stays here and goes with the next send.
 */
export class StudyRecorder {
  private pending = new Map<string, StudyEntry>();
  private sending: Promise<void> | null = null;
  private send: Send | null = null;

  constructor(private readonly now: () => Date = () => new Date()) {}

  connect(send: Send) {
    this.send = send;
  }

  listened(language: StudyLanguage, seconds: number) {
    if (Number.isFinite(seconds) && seconds > 0) {
      this.add({ day: calendarDay(this.now()), language, listenedSeconds: seconds, answers: 0, correctAnswers: 0 });
    }
  }

  answered(language: StudyLanguage, correct: boolean) {
    this.add({ day: calendarDay(this.now()), language, listenedSeconds: 0, answers: 1, correctAnswers: correct ? 1 : 0 });
  }

  /** Sends whole seconds and keeps the fraction for next time. */
  async flush(options: { keepalive?: boolean } = {}): Promise<void> {
    // A closing page cannot wait for a send that is still on its way.
    if (this.sending && !options.keepalive) await this.sending;
    if (!this.send) return;
    const today = calendarDay(this.now());
    const oldest = addCalendarDays(today, -KEPT_DAYS);
    const entries: StudyEntry[] = [];
    for (const [key, entry] of this.pending) {
      // The computer's date moved back. This waits for that day to come round again.
      if (entry.day > today) continue;
      const listenedSeconds = Math.floor(entry.listenedSeconds);
      if (entry.day < oldest || (entry.day < today && listenedSeconds === 0 && entry.answers === 0)) {
        this.pending.delete(key);
      } else if (listenedSeconds > 0 || entry.answers > 0) {
        entries.push({ ...entry, listenedSeconds });
        this.pending.set(key, { ...entry, listenedSeconds: entry.listenedSeconds - listenedSeconds, answers: 0, correctAnswers: 0 });
      }
    }
    if (entries.length === 0) return;
    const sending = this.send(today, entries, { keepalive: options.keepalive === true })
      .catch(() => { entries.forEach((entry) => this.add(entry)); })
      .finally(() => { if (this.sending === sending) this.sending = null; });
    this.sending = sending;
    await sending;
  }

  private add(entry: StudyEntry) {
    const key = `${entry.day}|${entry.language}`;
    const held = this.pending.get(key);
    this.pending.set(key, held ? {
      ...entry,
      listenedSeconds: held.listenedSeconds + entry.listenedSeconds,
      answers: held.answers + entry.answers,
      correctAnswers: held.correctAnswers + entry.correctAnswers,
    } : entry);
  }
}

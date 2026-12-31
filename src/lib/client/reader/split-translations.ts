import {
  fetchTranslation,
  TRANSLATION_TEXT_MAX_CHARS,
  translatorDownloadNote,
  type TranslationAnswer,
  type TranslationQuery,
} from '@/lib/client/api/translate';
import type { TranslationLanguage } from '@/lib/shared/translation-model';

/** One failed sentence is skipped; this many in a row mean the translator itself is failing. */
const FAILURES_MAX = 3;
/** Between two requests while the model downloads, should the server answer at once. */
const DOWNLOAD_PAUSE_MS = 1_000;

export type SplitTranslationsState = {
  /** Changes with every answer. */
  version: number;
  /** Set while the translator is still downloading. */
  note: string;
  /** Set when translating stopped; `retry` starts it again. */
  failure: { reason: string | null } | null;
};

/**
 * The translations of one open book, a sentence per request and one request at
 * a time, because the translator works on one thread. The reader names what is
 * wanted, nearest first; the queue always takes the first sentence still
 * missing, so a jump is served next. A request under way is always let finish:
 * the translator completes it regardless, and its answer is kept with the rest.
 */
export class SplitTranslations {
  private readonly answers = new Map<string, string>();
  private readonly failed = new Set<string>();
  private readonly listeners = new Set<() => void>();
  private wanted: readonly string[] = [];
  private active = false;
  private failures = 0;
  private stopped = false;
  private state: SplitTranslationsState = { version: 0, note: '', failure: null };

  constructor(
    private readonly languages: { source: TranslationLanguage; target: TranslationLanguage },
    private readonly translate: (query: TranslationQuery) => Promise<TranslationAnswer> = (query) => fetchTranslation(query),
  ) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  snapshot = (): SplitTranslationsState => this.state;

  get(text: string): string | null {
    return this.answers.get(text) ?? null;
  }

  hasFailed(text: string): boolean {
    return this.failed.has(text);
  }

  /** What to translate, nearest to the reader first. */
  want(texts: readonly string[]): void {
    this.stopped = false;
    this.wanted = texts;
    void this.run();
  }

  retry(): void {
    this.failed.clear();
    this.failures = 0;
    this.publish({ failure: null });
    void this.run();
  }

  stop(): void {
    this.stopped = true;
  }

  private publish(change: Partial<SplitTranslationsState>) {
    this.state = { ...this.state, ...change, version: this.state.version + 1 };
    for (const listener of this.listeners) listener();
  }

  private next(): string | undefined {
    if (this.stopped || this.state.failure) return undefined;
    return this.wanted.find((text) => !this.answers.has(text) && !this.failed.has(text));
  }

  private async run(): Promise<void> {
    if (this.active) return;
    this.active = true;
    for (let text = this.next(); text !== undefined; text = this.next()) {
      if (text.length > TRANSLATION_TEXT_MAX_CHARS) {
        // Longer than a request may be: shown as written, as a copy keeps what it cannot translate.
        this.answers.set(text, text);
        this.publish({});
        continue;
      }
      const answer = await this.translate({ text, ...this.languages });
      if (answer.kind === 'translated') {
        this.failures = 0;
        this.answers.set(text, answer.translation);
        this.publish({ note: '' });
      } else if (answer.kind === 'downloading') {
        // The server holds each request for up to 30 seconds while the model downloads.
        this.publish({ note: translatorDownloadNote(answer) });
        await new Promise((resolve) => setTimeout(resolve, DOWNLOAD_PAUSE_MS));
      } else {
        this.failures += 1;
        this.failed.add(text);
        this.publish({ note: '', failure: this.failures >= FAILURES_MAX ? { reason: answer.reason ?? null } : null });
      }
    }
    this.active = false;
  }
}

'use client';

import {
  memo, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore,
  type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode,
} from 'react';
import type { SplitHear } from '@/components/reader/SplitControls';
import { Button, cn } from '@/components/ui';
import { useReaderHighlights } from '@/components/reader/ReaderHighlights';
import { useReaderAppearance } from '@/contexts/ReaderAppearanceContext';
import { useSplitReading, type SplitPlace } from '@/contexts/SplitReadingContext';
import { useTTS, useTTSHighlight } from '@/contexts/TTSContext';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';
import { useTranslationClip } from '@/hooks/useTranslationClip';
import { elementAt, positionOnLine, scrollToLine } from '@/lib/client/reader/reading-line';
import { markedPairs } from '@/lib/client/reader/split-marks';
import type { SplitTranslations } from '@/lib/client/reader/split-translations';
import { READER_FONT_FAMILIES, highlightBackground } from '@/lib/shared/reader-appearance';
import { needsTranslation, pairsAt, type SplitModel, type SplitPair } from '@/lib/shared/split-reading';
import type { TranslationLanguage } from '@/lib/shared/translation-model';

/** Paragraphs laid out beyond each edge of the pane, so scrolling meets text. */
const NEARBY = 12;
/** How much of the book beyond the screen is translated ahead of the reader. */
const AHEAD_CHARS = 4_000;
/** A page turn asked for while the pane is still moving would be one of many. */
const PAGE_TURN_MS = 150;
/** Room for a paragraph not laid out yet. */
const CHARS_PER_LINE = 55;

/** Matching sentences: a paragraph and the pairs in it. */
type Lit = { paragraph: number; pairs: readonly number[] };
const NONE: readonly number[] = [];
const sameLit = (a: Lit | null, b: Lit | null) => a === b
  || (a !== null && b !== null && a.paragraph === b.paragraph && a.pairs.join() === b.pairs.join());

const LIT_COLOR = 'color-mix(in srgb, var(--accent) 24%, transparent)';

/** The translated text, kept level with the book. One side leads at a time: the one the reader last moved. */
export function SplitText({ target, model, translations, controls }: {
  target: TranslationLanguage;
  model: SplitModel;
  translations: SplitTranslations;
  /** The split's controls, given how to speak a sentence of this text. */
  controls: (hear: SplitHear) => ReactNode;
}) {
  const { text } = useInterfaceLanguage();
  const { bridge, speaking } = useSplitReading();
  const { followingNarration, playbackSegments, setFollowingNarration, skipToOrdinal } = useTTS();
  const { highlights: savedHighlights } = useReaderHighlights();
  const { typography, highlights: appearance, presentation, readerType } = useReaderAppearance();
  const state = useSyncExternalStore(translations.subscribe, translations.snapshot, translations.snapshot);
  const clip = useTranslationClip(target);

  const scrollerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const leaderRef = useRef<'book' | 'pane'>('book');
  /** The reader's hand is on the pane, so a scroll there is theirs. */
  const touchedRef = useRef(false);
  /** Where this component last scrolled to, to tell its own scrolling from the reader's. */
  const ownTopRef = useRef(0);
  /** The paragraph being read, held still when text above it changes height. */
  const holdRef = useRef<{ index: number; top: number } | null>(null);
  const placeRef = useRef<string>('');
  const askedRef = useRef<number | null>(null);
  const turnTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const [near, setNear] = useState({ from: 0, to: 0 });
  const [laidOut, setLaidOut] = useState<ReadonlySet<number>>(() => new Set());
  const [pointed, setPointed] = useState<Lit | null>(null);
  const [spoken, setSpoken] = useState<Lit | null>(null);
  const [heard, setHeard] = useState<Lit | null>(null);

  const rows = () => (listRef.current?.children ?? []) as unknown as ArrayLike<HTMLElement>;
  const translationOf = (pair: SplitPair) => pair.translation ?? translations.get(pair.source);

  /** Records what is on screen after any movement or change of height. */
  const settle = () => {
    const scroller = scrollerRef.current;
    const all = rows();
    if (!scroller || all.length === 0) return;
    const box = scroller.getBoundingClientRect();
    const from = elementAt(all, box.top);
    const to = elementAt(all, box.bottom);
    ownTopRef.current = scroller.scrollTop;
    const read = positionOnLine(scroller, all)!.index;
    holdRef.current = { index: read, top: all[read].getBoundingClientRect().top - box.top };
    setNear((current) => (current.from === from && current.to === to ? current : { from, to }));
    setLaidOut((current) => {
      const missing: number[] = [];
      for (let index = Math.max(0, from - NEARBY); index <= Math.min(all.length - 1, to + NEARBY); index += 1) {
        if (!current.has(index)) missing.push(index);
      }
      return missing.length > 0 ? new Set([...current, ...missing]) : current;
    });
  };

  /** Brings the pane to the book's place. */
  const alignTo = (place: SplitPlace) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const row = rows()[model.paragraphAt(place.line?.ordinal ?? place.first)];
    if (!row) return;
    if (place.line) scrollToLine(scroller, row, place.line.fraction, place.line.y);
    else scroller.scrollTop += row.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 12;
    settle();
  };

  const bookMoved = useEffectEvent((force = false) => {
    const place = bridge.surface?.place();
    if (!place) return;
    if (place.line) {
      if (leaderRef.current === 'book') alignTo(place);
      return;
    }
    // A book in pages reports the same page more than once, and also the page this pane asked for.
    const key = `${place.first}-${place.last}`;
    if (key === placeRef.current && !force) return;
    placeRef.current = key;
    const asked = askedRef.current;
    if (leaderRef.current === 'pane' && asked !== null && asked >= place.first && asked <= place.last) return;
    leaderRef.current = 'book';
    askedRef.current = null;
    alignTo(place);
  });
  const bookLed = useEffectEvent(() => {
    leaderRef.current = 'book';
    touchedRef.current = false;
  });
  const bookPointed = useEffectEvent((at: { ordinal: number; offset: number | null } | null) => {
    const paragraph = at ? model.paragraphAt(at.ordinal) : -1;
    const next = at && paragraph >= 0 ? { paragraph, pairs: pairsAt(model.pairs(paragraph), at.ordinal, at.offset) } : null;
    setPointed((current) => (sameLit(current, next) ? current : next));
  });
  useEffect(() => bridge.attachPane({
    bookMoved: () => bookMoved(),
    bookLed: () => bookLed(),
    bookPointed: (at) => bookPointed(at),
  }), [bridge]);

  // Following narration again, or starting it somewhere, hands the lead back to the book.
  useEffect(() => {
    if (!followingNarration) return;
    bookLed();
    bookMoved(true);
  }, [followingNarration]);

  const leadBook = () => {
    const scroller = scrollerRef.current;
    const at = scroller ? positionOnLine(scroller, rows()) : null;
    const surface = bridge.surface;
    const place = surface?.place();
    const segments = at ? model.paragraphs[at.index]?.segments : undefined;
    if (!at || !surface || !segments) return;
    if (place?.line) {
      surface.show({ ordinal: segments[0].ordinal, fraction: at.fraction, y: at.y });
      return;
    }
    const { ordinal } = segments[Math.min(segments.length - 1, Math.floor(at.fraction * segments.length))];
    clearTimeout(turnTimer.current);
    if (place && ordinal >= place.first && ordinal <= place.last) return;
    turnTimer.current = setTimeout(() => {
      askedRef.current = ordinal;
      surface.show({ ordinal, fraction: 0 });
    }, PAGE_TURN_MS);
  };
  useEffect(() => () => clearTimeout(turnTimer.current), []);

  const onScroll = () => {
    const scroller = scrollerRef.current;
    if (!scroller || Math.abs(scroller.scrollTop - ownTopRef.current) < 1) return;
    settle();
    if (!touchedRef.current) return;
    leaderRef.current = 'pane';
    setFollowingNarration(false);
    leadBook();
  };

  // Arriving text changes the height above the reader. A pane that follows
  // stays level with the book; one that leads keeps its paragraph where it is.
  const holdStill = useEffectEvent(() => {
    const place = leaderRef.current === 'book' ? bridge.surface?.place() : null;
    if (place?.line) {
      alignTo(place);
      return;
    }
    const scroller = scrollerRef.current;
    const held = holdRef.current;
    const row = held ? rows()[held.index] : undefined;
    if (!scroller || !held || !row) return;
    const moved = row.getBoundingClientRect().top - scroller.getBoundingClientRect().top - held.top;
    if (Math.abs(moved) >= 1) scroller.scrollTop += moved;
    settle();
  });
  useLayoutEffect(() => { holdStill(); }, [laidOut, model, state.version, typography]);
  const onResize = useEffectEvent(() => {
    if (leaderRef.current === 'book') bookMoved(true);
    else settle();
  });
  useEffect(() => {
    const observer = new ResizeObserver(() => onResize());
    if (scrollerRef.current) observer.observe(scrollerRef.current);
    return () => observer.disconnect();
  }, []);

  // What is on screen first, then the pages ahead, then the paragraph before.
  useEffect(() => {
    const wanted: string[] = [];
    const add = (index: number) => {
      for (const pair of model.pairs(index)) {
        if (pair.translation === null && needsTranslation(pair.source)) wanted.push(pair.source);
      }
    };
    for (let index = near.from; index <= Math.min(near.to, model.paragraphs.length - 1); index += 1) add(index);
    let ahead = 0;
    for (let index = near.to + 1; index < model.paragraphs.length && ahead < AHEAD_CHARS; index += 1) {
      ahead += model.paragraphs[index].chars;
      add(index);
    }
    if (near.from > 0) add(near.from - 1);
    translations.want([...new Set(wanted)]);
  }, [model, near, translations]);

  // Narration that leaves the pane brings it along, as the book does.
  const showSpoken = useEffectEvent(() => {
    const scroller = scrollerRef.current;
    if (!spoken || !scroller || !followingNarration || leaderRef.current !== 'book') return;
    const row = rows()[spoken.paragraph];
    const element = row?.querySelector<HTMLElement>(`[data-pair="${spoken.pairs[0]}"]`) ?? row;
    if (!element) return;
    const box = scroller.getBoundingClientRect();
    const rect = element.getBoundingClientRect();
    if (rect.top >= box.top && rect.bottom <= box.bottom) return;
    scrollToLine(scroller, element, 0);
    settle();
  });
  useEffect(() => { showSpoken(); }, [spoken]);

  const spokenHere = speaking ? heard : spoken;
  const lit = pointed ?? (speaking ? heard : null);
  useEffect(() => {
    const pairs = lit ? model.pairs(lit.paragraph) : [];
    bridge.surface?.light(lit ? lit.pairs.flatMap((index) => pairs[index]?.parts ?? []) : []);
  }, [bridge, lit, model]);

  const pairFrom = (event: { target: EventTarget }): Lit | null => {
    const element = (event.target as Element).closest?.<HTMLElement>('[data-pair]');
    const row = element?.closest<HTMLElement>('[data-paragraph]');
    return element && row ? { paragraph: Number(row.dataset.paragraph), pairs: [Number(element.dataset.pair)] } : null;
  };
  const choose = (at: Lit) => {
    const source = model.pairs(at.paragraph)[at.pairs[0]]?.parts[0];
    if (!source) return;
    clip.stop();
    leaderRef.current = 'book';
    touchedRef.current = false;
    skipToOrdinal(source.ordinal, source.start);
  };
  const onClick = (event: MouseEvent) => {
    const at = pairFrom(event);
    const selection = window.getSelection();
    if (at && (!selection || selection.isCollapsed)) choose(at);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const at = pairFrom(event);
    if (at && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      choose(at);
      return;
    }
    touchedRef.current = true;
  };

  const toHearText = spoken
    ? spoken.pairs.map((index) => model.pairs(spoken.paragraph)[index]).map((pair) => (pair ? translationOf(pair) : null)).filter(Boolean).join(' ')
    : '';

  const texts = useMemo(() => new Map(playbackSegments.map((segment) => [segment.ordinal, segment.text])), [playbackSegments]);
  const marks = useMemo(() => {
    const byParagraph = new Map<number, readonly number[]>();
    if (savedHighlights.length === 0) return byParagraph;
    for (const index of laidOut) {
      const marked = markedPairs(model.pairs(index), savedHighlights, (ordinal) => texts.get(ordinal));
      if (marked.length > 0) byParagraph.set(index, marked);
    }
    return byParagraph;
  }, [laidOut, model, savedHighlights, texts]);
  const reportSpoken = useCallback((next: Lit | null) => {
    setSpoken((current) => (sameLit(current, next) ? current : next));
  }, []);

  const arabic = target === 'ar';
  const markColor = highlightBackground(appearance, 'mark');
  // Pages keep their own layout and paint narration in grey; text the app lays out uses the accent.
  const spokenColor = presentation.showsLayout
    ? highlightBackground(appearance, 'segment', '#808080', readerType === 'pdf' ? 0.4 : 0.32)
    : highlightBackground(appearance, 'segment');
  return (
    <>
      <SpokenPair model={model} onChange={reportSpoken} />
      {controls({
        speaking,
        disabled: !toHearText,
        onStop: clip.stop,
        onHear: () => {
          setHeard(spoken);
          clip.speak(toHearText);
        },
      })}
      <div
        ref={scrollerRef}
        tabIndex={0}
        role="region"
        aria-label={text('yourTranslation')}
        data-testid="split-translation"
        className="min-h-0 flex-1 overflow-y-auto [overflow-anchor:none]"
        onScroll={onScroll}
        onWheel={() => { touchedRef.current = true; }}
        onTouchMove={() => { touchedRef.current = true; }}
        onPointerDown={() => { touchedRef.current = true; }}
        onKeyDown={onKeyDown}
        onClick={onClick}
        onMouseMove={(event) => {
          const at = event.buttons === 0 ? pairFrom(event) : null;
          // The gap between two lines of a sentence is still that sentence.
          const row = (event.target as Element).closest<HTMLElement>('[data-paragraph]');
          setPointed((current) => (sameLit(current, at) || (!at && row && current?.paragraph === Number(row.dataset.paragraph)) ? current : at));
        }}
        onMouseLeave={() => setPointed(null)}
      >
        <div
          ref={listRef}
          dir={arabic ? 'rtl' : 'ltr'}
          lang={target}
          className="prose prose-base max-w-none px-6 py-4"
          style={{
            fontFamily: READER_FONT_FAMILIES[typography.fontFamily] || undefined,
            fontSize: typography.sizePercent === 100 ? undefined : `${typography.sizePercent / 100}rem`,
            lineHeight: typography.lineMultiplier,
            letterSpacing: typography.letterSpacing ? `${typography.letterSpacing}em` : undefined,
            textAlign: typography.alignment === 'default' ? 'start' : typography.alignment,
            '--reader-paragraph-spacing': `${typography.paragraphSpacing}em`,
          } as CSSProperties}
        >
          {model.paragraphs.map((paragraph, index) => (
            <Paragraph
              key={paragraph.segments[0].ordinal}
              index={index}
              model={model}
              translations={translations}
              shown={laidOut.has(index)}
              lines={Math.ceil(paragraph.chars / CHARS_PER_LINE)}
              lineHeight={typography.lineMultiplier}
              lit={lit?.paragraph === index ? lit.pairs : NONE}
              spoken={spokenHere?.paragraph === index ? spokenHere.pairs : NONE}
              marked={marks.get(index) ?? NONE}
              markColor={markColor}
              spokenColor={spokenColor}
              failedLabel={text('sentenceNotTranslated')}
              waitingLabel={text('translating')}
            />
          ))}
        </div>
      </div>
      {/* Over the text, not above it: a note that comes and goes must not move the line being read. */}
      {state.note || state.failure ? (
        <div className="absolute inset-x-4 bottom-3 z-10 mx-auto flex w-fit max-w-full items-center gap-2 rounded-md border border-line-soft bg-surface-solid px-3 py-1.5 text-xs shadow-elev-2">
          {state.failure ? (
            <>
              <p role="alert" className="text-danger">{state.failure.reason ?? text('translationUnavailable')}</p>
              <Button size="xs" variant="outline" onClick={() => translations.retry()}>{text('retryTranslation')}</Button>
            </>
          ) : <p role="status" className="min-w-0 truncate text-soft">{state.note}</p>}
        </div>
      ) : null}
    </>
  );
}

/** Follows the spoken sentence, so only this renders again with each one. */
function SpokenPair({ model, onChange }: { model: SplitModel; onChange: (spoken: Lit | null) => void }) {
  const { currentSegment, spokenSentence } = useTTSHighlight();
  const ordinal = currentSegment?.ordinal ?? null;
  const offset = spokenSentence?.start ?? null;
  useEffect(() => {
    const paragraph = ordinal === null ? -1 : model.paragraphAt(ordinal);
    onChange(paragraph < 0 ? null : { paragraph, pairs: pairsAt(model.pairs(paragraph), ordinal!, offset) });
  }, [model, offset, onChange, ordinal]);
  return null;
}

type ParagraphProps = {
  index: number;
  model: SplitModel;
  translations: SplitTranslations;
  shown: boolean;
  lines: number;
  lineHeight: number;
  lit: readonly number[];
  spoken: readonly number[];
  marked: readonly number[];
  markColor: string;
  spokenColor: string;
  failedLabel: string;
  waitingLabel: string;
};

/** One paragraph: only its height until it comes near the screen, then its sentences. */
const Paragraph = memo(function Paragraph({ index, model, shown, lines, lineHeight, ...rest }: ParagraphProps) {
  return (
    <div data-paragraph={index} className="split-paragraph" style={shown ? undefined : { height: `${lines * lineHeight}em` }}>
      {shown ? <Sentences pairs={model.pairs(index)} {...rest} /> : null}
    </div>
  );
});

function Sentences({ pairs, translations, lit, spoken, marked, markColor, spokenColor, failedLabel, waitingLabel }: {
  pairs: readonly SplitPair[];
} & Omit<ParagraphProps, 'index' | 'model' | 'shown' | 'lines' | 'lineHeight'>) {
  // A string, so an answer for another paragraph does not render this one again.
  const read = () => pairs.map((pair) => (
    pair.translation !== null || translations.get(pair.source) !== null ? 't' : translations.hasFailed(pair.source) ? 'f' : '-'
  )).join('');
  const answered = useSyncExternalStore(translations.subscribe, read, read);
  return (
    <>
      {pairs.map((pair, index) => {
        const translation = pair.translation ?? translations.get(pair.source);
        const color = spoken.includes(index) ? spokenColor : lit.includes(index) ? LIT_COLOR : null;
        return (
          <span key={index}>
            {index > 0 ? ' ' : null}
            <span
              data-pair={index}
              role="button"
              tabIndex={spoken[0] === index ? 0 : -1}
              aria-current={spoken.includes(index) ? 'true' : undefined}
              aria-label={translation === null && answered[index] !== 'f' ? waitingLabel : undefined}
              data-lit={lit.includes(index) ? '' : undefined}
              data-marked={marked.includes(index) ? '' : undefined}
              title={answered[index] === 'f' ? failedLabel : undefined}
              className={cn(
                'cursor-pointer rounded-xs box-decoration-clone',
                translation === null && (answered[index] === 'f' ? 'text-faint' : 'select-none bg-surface-sunken text-transparent'),
              )}
              style={{
                backgroundColor: marked.includes(index) ? markColor : undefined,
                backgroundImage: color ? `linear-gradient(${color}, ${color})` : undefined,
              }}
            >
              {translation ?? pair.source}
            </span>
          </span>
        );
      })}
    </>
  );
}

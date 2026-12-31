'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { SplitPart } from '@/lib/shared/split-reading';
import type { TranslationLanguage } from '@/lib/shared/translation-model';

/** A place in flowing text: a block, by its first segment, and how far through it. `y` is where it was on screen. */
export type SplitLine = { ordinal: number; fraction: number; y?: number };

export type SplitPlace = {
  /** The first and last segments on screen. */
  first: number;
  last: number;
  /** What is on the reading line, for a book that scrolls. Null for one shown in pages. */
  line: SplitLine | null;
};

/** The open book, as each renderer offers it to the translation beside it. */
export type SplitSurface = {
  place: () => SplitPlace | null;
  /** Brings a place into view without moving narration. */
  show: (line: SplitLine) => void;
  /** Lights these sentences in the book, and nothing else. */
  light: (parts: readonly SplitPart[]) => void;
};

/** The translation, as the book reports to it. */
export type SplitPaneHandle = {
  /** The book scrolled or turned a page. */
  bookMoved: () => void;
  /** The reader is moving the book by hand. */
  bookLed: () => void;
  /** The pointer is on this character of the book, or on none. A null offset is the whole segment. */
  bookPointed: (at: { ordinal: number; offset: number | null } | null) => void;
};

/** Joins the two sides without state, so neither renders again when the other moves. */
export class SplitBridge {
  surface: SplitSurface | null = null;
  pane: SplitPaneHandle | null = null;
  private kept: SplitLine | null = null;

  attachSurface(surface: SplitSurface): () => void {
    this.surface = surface;
    this.pane?.bookMoved();
    return () => { if (this.surface === surface) this.surface = null; };
  }

  attachPane(pane: SplitPaneHandle): () => void {
    this.pane = pane;
    pane.bookMoved();
    return () => {
      if (this.pane === pane) this.pane = null;
      this.surface?.light([]);
    };
  }

  /** Text that scrolls is laid out again when the split opens or closes; hold its place meanwhile. */
  keepPlace(): void {
    this.kept = this.surface?.place()?.line ?? null;
  }

  restorePlace(): void {
    if (this.kept) this.surface?.show(this.kept);
    this.kept = null;
  }
}

type SplitReadingValue = {
  /** The translation is open beside the book. */
  open: boolean;
  setOpen: (open: boolean) => void;
  /** The language chosen for the translation, kept while the book is open. */
  target: TranslationLanguage | null;
  setTarget: (target: TranslationLanguage) => void;
  bridge: SplitBridge;
  /** A translated sentence is being spoken, on a clip beside the timeline. */
  speaking: boolean;
  setSpeaking: (speaking: boolean) => void;
  /** Where the reader's top bar shows the split's controls, so neither text has a bar above it. */
  controlsHost: HTMLElement | null;
};

const SplitReadingContext = createContext<SplitReadingValue>({
  open: false, setOpen: () => {}, target: null, setTarget: () => {}, bridge: new SplitBridge(), speaking: false, setSpeaking: () => {},
  controlsHost: null,
});

export function useSplitReading(): SplitReadingValue {
  return useContext(SplitReadingContext);
}

export function SplitReadingProvider({ controlsHost, children }: { controlsHost: HTMLElement | null; children: ReactNode }) {
  const [open, setOpenState] = useState(false);
  const [target, setTarget] = useState<TranslationLanguage | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [bridge] = useState(() => new SplitBridge());
  const setOpen = useCallback((next: boolean) => {
    bridge.keepPlace();
    setOpenState(next);
  }, [bridge]);
  const value = useMemo(
    () => ({ open, setOpen, target, setTarget, bridge, speaking, setSpeaking, controlsHost }),
    [bridge, controlsHost, open, setOpen, speaking, target],
  );
  return <SplitReadingContext.Provider value={value}>{children}</SplitReadingContext.Provider>;
}

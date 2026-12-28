'use client';

import type { Bounds } from '@/lib/client/place-beside';
import { clearRangeHighlight, paintRangeHighlight } from '@/lib/client/highlight-range-painter';
import {
  createTapGuard,
  SEEK_HOVER_DECLARATIONS,
  SEEK_HOVER_HIGHLIGHT,
} from '@/lib/client/reader/segment-hit';

export type TapSeekTarget = {
  ordinal: number;
  /** The rendered extent of the sentence, painted as the hover affordance. */
  range: Range | null;
};

export type TapSeekPoint = {
  clientX: number;
  clientY: number;
  target: EventTarget | null;
};

/** A sentence the pointer is resting on, in top-viewport coordinates. */
export type SentenceRest = {
  ordinal: number;
  /** Its lines around the pointer, for placing something beside it. */
  bounds: Bounds;
  /** Where the pointer rests along the line. */
  x: number;
};

/** Still long enough to mean "this sentence", short enough to feel immediate. */
const REST_MS = 250;

/** How far from the pointer a long sentence's own edge can be and still be reached. */
const REACH_PX = 96;

/**
 * The sentence's lines around a point. A long sentence is cut near the pointer,
 * and lines in another column of a paginated book are left out.
 */
function boundsAtPoint(range: Range | null, { clientX, clientY }: TapSeekPoint): Bounds {
  const rects = Array.from(range?.getClientRects() ?? []).filter((rect) => rect.width > 0);
  const line = rects.find((rect) => clientY >= rect.top - 4 && clientY <= rect.bottom + 4)
    ?? { left: clientX, top: clientY - 12, right: clientX, bottom: clientY + 12 };
  const near = rects.filter((rect) => rect.left < line.right && rect.right > line.left
    && rect.top >= line.top - REACH_PX && rect.bottom <= line.bottom + REACH_PX);
  return {
    left: Math.min(line.left, ...near.map((rect) => rect.left)),
    top: Math.min(line.top, ...near.map((rect) => rect.top)),
    right: Math.max(line.right, ...near.map((rect) => rect.right)),
    bottom: Math.max(line.bottom, ...near.map((rect) => rect.bottom)),
  };
}

export type TapToSeekOptions = {
  /** Resolve a point to the plan segment a tap there would seek to. */
  resolve: (point: TapSeekPoint) => TapSeekTarget | null;
  seek: (ordinal: number) => void;
  /** The sentence the pointer came to rest on, or null once it leaves that sentence. */
  onRest?: (rest: SentenceRest | null) => void;
  /** Moves a frame document's coordinates into the top viewport. */
  offset?: () => { x: number; y: number };
};

/**
 * Bind tap-to-seek and its hover affordance to a reader surface (an element of
 * the app document, or an EPUB section document). The reader owns hit testing;
 * this owns the gesture: taps seek, drags/selections/links do not, and a
 * pointer over seekable text shows which sentence a tap would play.
 */
export function bindTapToSeek(
  surface: HTMLElement | Document,
  { resolve, seek, onRest, offset }: TapToSeekOptions,
): () => void {
  // Compare node types rather than `instanceof`: EPUB sections live in iframes
  // with their own Document constructor.
  const isDocument = surface.nodeType === 9;
  const doc = isDocument ? surface as Document : (surface as HTMLElement).ownerDocument;
  const cursorHost = (isDocument ? doc.body : surface) as HTMLElement | null;
  const leaveHost: EventTarget = isDocument ? doc.documentElement : surface;
  const guard = createTapGuard();
  let frame = 0;
  let pending: TapSeekPoint | null = null;
  let hovered: number | null = null;
  let restTimer: ReturnType<typeof setTimeout> | null = null;
  let resting: number | null = null;

  const leaveRest = () => {
    if (restTimer !== null) clearTimeout(restTimer);
    restTimer = null;
    if (resting === null) return;
    resting = null;
    onRest?.(null);
  };
  const awaitRest = (hit: TapSeekTarget, point: TapSeekPoint) => {
    if (!onRest || hit.ordinal === resting) return;
    leaveRest();
    restTimer = setTimeout(() => {
      restTimer = null;
      resting = hit.ordinal;
      const bounds = boundsAtPoint(hit.range, point);
      const { x, y } = offset?.() ?? { x: 0, y: 0 };
      onRest({
        ordinal: hit.ordinal,
        bounds: { left: bounds.left + x, top: bounds.top + y, right: bounds.right + x, bottom: bounds.bottom + y },
        x: point.clientX + x,
      });
    }, REST_MS);
  };

  const clearHover = () => {
    leaveRest();
    if (hovered === null) return;
    hovered = null;
    clearRangeHighlight(doc, SEEK_HOVER_HIGHLIGHT);
    if (cursorHost) cursorHost.style.cursor = '';
  };

  const applyHover = () => {
    frame = 0;
    const point = pending;
    pending = null;
    if (!point) return;
    const hit = resolve(point);
    if (!hit) {
      clearHover();
      return;
    }
    awaitRest(hit, point);
    if (hit.ordinal === hovered) return;
    hovered = hit.ordinal;
    if (hit.range) paintRangeHighlight(hit.range, SEEK_HOVER_HIGHLIGHT, SEEK_HOVER_DECLARATIONS);
    else clearRangeHighlight(doc, SEEK_HOVER_HIGHLIGHT);
    if (cursorHost) cursorHost.style.cursor = 'pointer';
  };

  const onPointerDown = (event: Event) => guard.pointerDown(event as PointerEvent);
  const onClick = (event: Event) => {
    const mouse = event as MouseEvent;
    if (!guard.isTap(mouse)) return;
    const hit = resolve(mouse);
    if (!hit) return;
    clearHover();
    seek(hit.ordinal);
  };
  const onMouseMove = (event: Event) => {
    const mouse = event as MouseEvent;
    // Buttons held means a drag or a selection in progress, never a tap.
    if (mouse.buttons !== 0) {
      clearHover();
      return;
    }
    pending = { clientX: mouse.clientX, clientY: mouse.clientY, target: mouse.target };
    if (!frame) frame = (doc.defaultView ?? window).requestAnimationFrame(applyHover);
  };

  surface.addEventListener('pointerdown', onPointerDown);
  surface.addEventListener('click', onClick);
  surface.addEventListener('mousemove', onMouseMove);
  leaveHost.addEventListener('mouseleave', clearHover);
  doc.addEventListener('scroll', clearHover, true);
  return () => {
    if (frame) (doc.defaultView ?? window).cancelAnimationFrame(frame);
    surface.removeEventListener('pointerdown', onPointerDown);
    surface.removeEventListener('click', onClick);
    surface.removeEventListener('mousemove', onMouseMove);
    leaveHost.removeEventListener('mouseleave', clearHover);
    doc.removeEventListener('scroll', clearHover, true);
    clearHover();
  };
}

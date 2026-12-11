'use client';

type CaretView = Window & {
  caretRangeFromPoint?: (x: number, y: number) => Range | null;
  caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
};

function caretRange(doc: Document, position: { offsetNode: Node; offset: number } | null): Range | null {
  if (!position || position.offsetNode.nodeType !== Node.TEXT_NODE) return null;
  const text = position.offsetNode as Text;
  const offset = Math.min(position.offset, text.data.length);
  const range = doc.createRange();
  range.setStart(text, offset);
  range.setEnd(text, offset);
  return range;
}

/** The book text node under the pointer, and the offset inside it. Reader chrome is not book text. */
export function bookTextAtPoint(root: HTMLElement, event: PointerEvent): { text: Text; offset: number } | null {
  const doc = root.ownerDocument;
  const view = doc.defaultView as CaretView | null;
  const range = view?.caretRangeFromPoint?.(event.clientX, event.clientY)
    ?? caretRange(doc, view?.caretPositionFromPoint?.(event.clientX, event.clientY) ?? null);
  const node = range?.startContainer;
  if (!range || !node || node.nodeType !== Node.TEXT_NODE || !root.contains(node)) return null;
  const text = node as Text;
  if (text.parentElement?.closest('[data-openreader-ui], script, style')) return null;
  return { text, offset: range.startOffset };
}

/**
 * A hover note over book text. It ignores the pointer, so a click still seeks.
 * An EPUB chapter is its own document without the app stylesheet, so the note
 * carries its look inline and takes its colours from the app theme when shown.
 */
export function createReaderTip(doc: Document, maxWidthRem: number, zIndex = 30): HTMLDivElement {
  const tip = doc.createElement('div');
  tip.dataset.openreaderUi = '';
  tip.setAttribute('role', 'status');
  tip.style.cssText = [
    'position:fixed',
    `z-index:${zIndex}`,
    `max-width:${maxWidthRem}rem`,
    'pointer-events:none',
    'padding:6px 9px',
    'border-radius:6px',
    'border:1px solid GrayText',
    'background:Canvas',
    'color:CanvasText',
    'box-shadow:0 8px 24px rgb(0 0 0 / 18%)',
    'font:12px/1.4 system-ui, sans-serif',
    'text-align:start',
  ].join(';');
  tip.hidden = true;
  doc.documentElement.appendChild(tip);
  return tip;
}

function themeValue(theme: CSSStyleDeclaration, name: string): string {
  return theme.getPropertyValue(name).trim();
}

/** Shows the note beside the word, above it when there is no room below (or always, with `above`). */
export function showReaderTip(
  tip: HTMLDivElement,
  wordRect: DOMRect,
  maxWidthPx: number,
  above = false,
): void {
  // This module runs in the app window, whichever document holds the note.
  const theme = getComputedStyle(document.documentElement);
  const surface = themeValue(theme, '--surface-solid') || themeValue(theme, '--background');
  const foreground = themeValue(theme, '--foreground');
  const line = themeValue(theme, '--line');
  const family = getComputedStyle(document.body).fontFamily;
  if (surface) tip.style.background = surface;
  if (foreground) tip.style.color = foreground;
  if (line) tip.style.borderColor = line;
  if (family) tip.style.fontFamily = family;
  tip.hidden = false;
  const view = tip.ownerDocument.defaultView;
  const viewWidth = view?.innerWidth ?? wordRect.left + maxWidthPx;
  const viewHeight = view?.innerHeight ?? wordRect.bottom + 48;
  tip.style.left = `${Math.max(8, Math.min(wordRect.left, viewWidth - maxWidthPx - 8))}px`;
  if (above || wordRect.bottom + 8 > viewHeight - 64) {
    tip.style.top = 'auto';
    tip.style.bottom = `${Math.max(8, viewHeight - wordRect.top + 6)}px`;
  } else {
    tip.style.bottom = 'auto';
    tip.style.top = `${wordRect.bottom + 6}px`;
  }
}

/** A quiet second line under the bold word. */
export function readerTipLine(doc: Document, text: string, quiet = false): HTMLDivElement {
  const line = doc.createElement('div');
  line.textContent = text;
  if (quiet) line.style.opacity = '0.7';
  return line;
}

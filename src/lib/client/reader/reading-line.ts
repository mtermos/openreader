/**
 * The line two scrolling texts are kept level on, as a share of the visible
 * height: a little above the middle, where people read.
 */
const READING_LINE = 0.35;

export type LinePosition = {
  index: number;
  /** How far through the element the line is. */
  fraction: number;
  /** Where the line is on screen, so text beside this one can use the same. */
  y: number;
};

/** The other side's line when it crosses this text too, so matching text is level on screen; else its own. */
function lineOf(scroller: HTMLElement, level?: number): number {
  const { top } = scroller.getBoundingClientRect();
  return level !== undefined && level > top && level < top + scroller.clientHeight
    ? level : top + scroller.clientHeight * READING_LINE;
}

/** The last of these stacked elements that starts at or above `y`, or the first one. */
export function elementAt(elements: ArrayLike<HTMLElement>, y: number): number {
  let low = 0;
  let high = elements.length - 1;
  let found = 0;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (elements[mid].getBoundingClientRect().top <= y) {
      found = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return found;
}

/** What is on the reading line. */
export function positionOnLine(scroller: HTMLElement, elements: ArrayLike<HTMLElement>): LinePosition | null {
  if (elements.length === 0) return null;
  const y = lineOf(scroller);
  const index = elementAt(elements, y);
  const rect = elements[index].getBoundingClientRect();
  const fraction = rect.height > 0 ? (y - rect.top) / rect.height : 0;
  return { index, fraction: Math.min(1, Math.max(0, fraction)), y };
}

/** Scrolls so that point of the element is on the reading line. */
export function scrollToLine(scroller: HTMLElement, element: HTMLElement, fraction: number, level?: number): void {
  const rect = element.getBoundingClientRect();
  const distance = rect.top + rect.height * fraction - lineOf(scroller, level);
  if (Math.abs(distance) >= 1) scroller.scrollTop += distance;
}

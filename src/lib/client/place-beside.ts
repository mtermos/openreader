export type Bounds = { left: number; top: number; right: number; bottom: number };

/**
 * Place a fixed element above or below `bounds` without covering it: on the
 * preferred side, on the other when only that one has room, and otherwise
 * wherever it stays wholly on screen.
 */
export function placeBeside(
  element: HTMLElement,
  bounds: Bounds,
  { x, prefer, gap }: { x: number; prefer: 'above' | 'below'; gap: number },
): void {
  const edge = 8;
  const { offsetWidth: width, offsetHeight: height } = element;
  const { innerWidth, innerHeight } = window;
  const above = bounds.top - gap - height;
  const below = bounds.bottom + gap;
  const fits = { above: above >= edge, below: below + height <= innerHeight - edge };
  const other = prefer === 'above' ? 'below' : 'above';
  const side = fits[prefer] ? prefer : fits[other] ? other : null;
  const top = side === 'above' ? above : side === 'below' ? below : innerHeight - height - edge;
  element.style.left = `${Math.max(edge, Math.min(x - width / 2, innerWidth - width - edge))}px`;
  element.style.top = `${Math.max(edge, top)}px`;
}

import { expect, type Locator, type Page } from '@playwright/test';

/** Read glyph geometry, then select with the mouse exactly as in the visible journey. */
export async function selectPassage(page: Page, surface: Locator, text: string) {
  const points = await surface.evaluate(async (element, selected) => {
    const doc = element.ownerDocument;
    await doc.fonts.ready;
    // Coordinate-driven mouse actions need the same stable-layout guarantee
    // as Playwright's locator actions. PDF fonts and the fit-to-page resize
    // can finish after the first text layer becomes visible.
    let previous = '';
    let stable = 0;
    while (stable < 2) {
      await new Promise<void>((resolve) => doc.defaultView!.requestAnimationFrame(() => resolve()));
      const rect = element.getBoundingClientRect();
      const current = `${rect.x}:${rect.y}:${rect.width}:${rect.height}`;
      stable = current === previous ? stable + 1 : 0;
      previous = current;
    }
    const walker = doc.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    let node: Node | null;
    let content = '';
    while ((node = walker.nextNode())) { nodes.push(node as Text); content += node.textContent; }
    const start = content.indexOf(selected);
    if (start < 0) throw new Error(`Visible passage not found: ${selected}`);
    // Where a painted sentence ends, the browser may name the start of the next text node: the same caret.
    function sameCaret(node: Text, offset: number, caretNode: Node, caretOffset: number) {
      const between = doc.createRange();
      between.setStart(node, offset);
      if (between.comparePoint(caretNode, caretOffset) < 0) between.setStart(caretNode, caretOffset);
      else between.setEnd(caretNode, caretOffset);
      return between.toString() === '';
    }
    function point(at: number, trailing: boolean) {
      let cursor = 0;
      for (const node of nodes) {
        if (at < cursor + node.length) {
          const range = doc.createRange();
          range.setStart(node, at - cursor); range.setEnd(node, at - cursor + 1);
          const rect = range.getBoundingClientRect();
          const frame = doc.defaultView?.frameElement?.getBoundingClientRect();
          const caretDoc = doc as Document & {
            caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
            caretRangeFromPoint?: (x: number, y: number) => Range | null;
          };
          // The PDF text layer uses a selection font whose box need not have
          // its glyph at the midpoint. Ask the browser where the native caret
          // actually lands, then drive that point with the mouse.
          for (const yPart of [0.5, 0.25, 0.75, 0.1, 0.9]) {
            for (const xPart of trailing ? [0.8, 0.95, 0.6] : [0.2, 0.05, 0.4]) {
              const x = rect.left + rect.width * xPart, y = rect.top + rect.height * yPart;
              const hit = doc.elementFromPoint(x, y);
              if (!hit || (!hit.contains(node) && !node.parentElement?.contains(hit))) continue;
              const position = caretDoc.caretPositionFromPoint?.(x, y);
              const fallback = position ? null : caretDoc.caretRangeFromPoint?.(x, y);
              const caretNode = position?.offsetNode ?? fallback?.startContainer;
              if (caretNode && sameCaret(node, at - cursor + (trailing ? 1 : 0), caretNode, position?.offset ?? fallback?.startOffset ?? 0)) {
                return { x: x + (frame?.left ?? 0), y: y + (frame?.top ?? 0) };
              }
            }
          }
          throw new Error(`No selectable caret at the passage ${trailing ? 'end' : 'start'}`);
        }
        cursor += node.length;
      }
      throw new Error('Selection boundary missing');
    }
    return { start: point(start, false), end: point(start + selected.length - 1, true) };
  }, text);
  await page.mouse.move(points.start.x, points.start.y);
  await page.mouse.down();
  await page.mouse.move(points.end.x, points.end.y, { steps: 12 });
  await page.mouse.up();
  await expect.poll(() => surface.evaluate((element) => element.ownerDocument.getSelection()?.toString() ?? '')).toBe(text);
}

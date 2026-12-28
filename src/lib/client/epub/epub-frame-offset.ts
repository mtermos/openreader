/** How far a section document's own coordinates sit from the top viewport's. */
export function epubFrameOffset(doc: Document): { x: number; y: number } {
  const frame = doc.defaultView?.frameElement?.getBoundingClientRect();
  return { x: frame?.left ?? 0, y: frame?.top ?? 0 };
}

/** The following document in an already ordered folder list, or null at the end. */
export function nextDocumentAfter<T extends { id: string }>(documents: readonly T[], currentId: string): T | null {
  const index = documents.findIndex((document) => document.id === currentId);
  if (index < 0) return null;
  return documents[index + 1] ?? null;
}

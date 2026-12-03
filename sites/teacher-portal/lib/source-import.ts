/** Parse local PDF extraction or retrieval output for teacher selection. */
export type SourceChoice = { content: string; page: number | null; printedPage: string | null };

export function parseSourceChoices(text: string): SourceChoice[] {
  const document: unknown = JSON.parse(text);
  if (!document || typeof document !== "object") throw new Error("Invalid source file.");
  const data = document as Record<string, unknown>;
  const entries = data.format === "qge-source-v1" ? data.chunks : data.format === "qge-search-v1" ? data.matches : null;
  if (!Array.isArray(entries) || entries.length === 0 || entries.length > 50) throw new Error("Choose an extracted source or search results file.");
  return entries.map((entry: unknown) => {
    if (!entry || typeof entry !== "object") throw new Error("Invalid source passage.");
    const chunk = entry as Record<string, unknown>;
    if (typeof chunk.content !== "string" || !chunk.content.trim() || chunk.content.length > 10000) throw new Error("Invalid source passage.");
    if (chunk.pdf_page != null && (!Number.isInteger(chunk.pdf_page) || (chunk.pdf_page as number) < 1)) throw new Error("Invalid PDF page number.");
    if (chunk.printed_page != null && typeof chunk.printed_page !== "string") throw new Error("Invalid printed page number.");
    return { content: chunk.content, page: (chunk.pdf_page as number | null) ?? null, printedPage: (chunk.printed_page as string | null) ?? null };
  });
}

/** Teacher-defined syllabus labels are explicit scope, not proof of source support. */
export type SyllabusOutcome = { id: string; label: string };
export type SyllabusCoverageSlot = { id: string; topics: readonly string[] };
export type SyllabusCoverageItem = { question?: string };
export type OutcomeCoverage = SyllabusOutcome & {
  plannedQuestionIds: string[];
  draftedQuestionIds: string[];
  status: "unplanned" | "planned" | "drafted";
};

const normalize = (value: string): string => value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLocaleLowerCase();

/** Parse one outcome per line; reject ambiguous duplicates and bound stored input. */
export function parseSyllabusOutcomes(text: string): SyllabusOutcome[] {
  if (typeof text !== "string" || text.length > 20000) throw new Error("Syllabus outcomes must be text under 20,000 characters.");
  const labels = text.split(/\r?\n/u).map(line => line.trim()).filter(Boolean);
  if (labels.length > 100) throw new Error("Add at most 100 syllabus outcomes.");
  if (labels.some(label => label.length > 200)) throw new Error("Each outcome must be 200 characters or less.");
  const seen = new Set<string>();
  return labels.map((label, index) => {
    const key = normalize(label);
    if (seen.has(key)) throw new Error(`Outcome ${index + 1} duplicates another outcome.`);
    seen.add(key);
    return { id: `outcome-${index + 1}`, label };
  });
}

/** Exact normalized label assignment only; does not assess understanding or citations. */
export function inspectSyllabusCoverage(
  outcomes: readonly SyllabusOutcome[],
  slots: readonly SyllabusCoverageSlot[],
  items: Readonly<Record<string, SyllabusCoverageItem | undefined>>,
): { outcomes: OutcomeCoverage[]; unplanned: number; planned: number; drafted: number } {
  const rows: OutcomeCoverage[] = outcomes.map(outcome => {
    const key = normalize(outcome.label);
    const assigned = slots.filter(slot => slot.topics.some(topic => normalize(topic) === key));
    const plannedQuestionIds = assigned.map(slot => slot.id);
    const draftedQuestionIds = assigned.filter(slot => !!items[slot.id]?.question?.trim()).map(slot => slot.id);
    return { ...outcome, plannedQuestionIds, draftedQuestionIds, status: draftedQuestionIds.length ? "drafted" : plannedQuestionIds.length ? "planned" : "unplanned" };
  });
  return {
    outcomes: rows,
    unplanned: rows.filter(row => row.status === "unplanned").length,
    planned: rows.filter(row => row.status !== "unplanned").length,
    drafted: rows.filter(row => row.status === "drafted").length,
  };
}

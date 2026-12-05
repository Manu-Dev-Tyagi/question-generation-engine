// Static sample data for the Question Studio design prototype. No real generation happens.
export type Difficulty = "Easy" | "Medium" | "Hard";
export type Format = "MCQ" | "Assertion–Reason" | "Short answer" | "Long answer" | "Case-based";

export const chapters = [
  { id: "ch1", name: "Chemical Reactions and Equations" },
  { id: "ch2", name: "Acids, Bases and Salts" },
  { id: "ch6", name: "Life Processes" },
  { id: "ch9", name: "Light – Reflection and Refraction" },
  { id: "ch11", name: "Electricity" },
  { id: "ch13", name: "Our Environment" },
];

export type Material = { id: string; name: string; kind: string; pages: number; status: "ready" | "processing" | "error" };
export const sampleMaterials: Material[] = [
  { id: "m1", name: "Electricity – class notes.pdf", kind: "PDF", pages: 14, status: "ready" },
  { id: "m2", name: "NCERT Ch 9 Light (highlighted).pdf", kind: "PDF", pages: 22, status: "ready" },
  { id: "m3", name: "Lab worksheet – Ohm's law.docx", kind: "DOCX", pages: 3, status: "processing" },
  { id: "m4", name: "Board photo – refraction.jpg", kind: "Image", pages: 1, status: "error" },
];

export type Section = { id: string; label: string; format: Format; count: number; marks: number };
export const defaultSections: Section[] = [
  { id: "A", label: "Section A", format: "MCQ", count: 10, marks: 1 },
  { id: "B", label: "Section B", format: "Short answer", count: 5, marks: 2 },
  { id: "C", label: "Section C", format: "Long answer", count: 3, marks: 5 },
  { id: "D", label: "Section D", format: "Case-based", count: 1, marks: 5 },
];

export function totalMarks(sections: Pick<Section, "count" | "marks">[]) {
  return sections.reduce((s, x) => s + Math.max(0, x.count) * Math.max(0, x.marks), 0);
}
export function totalQuestions(sections: Pick<Section, "count">[]) {
  return sections.reduce((s, x) => s + Math.max(0, x.count), 0);
}

export const topics = [
  "Ohm's law", "Resistors in series & parallel", "Heating effect of current", "Electric power",
  "Laws of refraction", "Lens formula", "Mirror formula", "Power of a lens",
];
export const sources = ["Class notes", "NCERT Ch 9", "Lab worksheet", "Curriculum only"];

export type PlanItem = { id: string; section: string; n: number; topic: string; difficulty: Difficulty; source: string; format: Format; marks: number };

export function buildPlan(sections: Section[]): PlanItem[] {
  const diffs: Difficulty[] = ["Easy", "Medium", "Medium", "Hard"];
  let n = 0;
  return sections.flatMap((s) =>
    Array.from({ length: Math.max(0, s.count) }, () => {
      n++;
      return { id: `q${n}`, section: s.id, n, topic: topics[(n * 3) % topics.length]!, difficulty: diffs[n % 4]!, source: sources[n % 3]!, format: s.format, marks: s.marks };
    }),
  );
}

const bank: Record<string, string> = {
  "Ohm's law": "A wire of resistance 4 Ω carries a current of 0.5 A. Calculate the potential difference across it and state the law you used.",
  "Resistors in series & parallel": "Three resistors of 2 Ω, 3 Ω and 6 Ω are connected in parallel. Find their equivalent resistance.",
  "Heating effect of current": "Why is the coil of an electric toaster made of an alloy rather than a pure metal?",
  "Electric power": "An electric iron is rated 1000 W at 220 V. How much energy does it use in 2 hours, in kWh?",
  "Laws of refraction": "State Snell's law. A ray passes from air into glass (n = 1.5). Does it bend towards or away from the normal?",
  "Lens formula": "An object is placed 30 cm from a convex lens of focal length 20 cm. Find the image position and nature.",
  "Mirror formula": "A concave mirror forms a real image at 40 cm when the object is at 20 cm. Find the focal length.",
  "Power of a lens": "Find the power of a concave lens of focal length 2 m. What does the sign indicate?",
};
export const mcqOptions = ["(a) 0.125 V", "(b) 2 V", "(c) 4.5 V", "(d) 8 V"];

export function sampleQuestion(p: PlanItem) {
  return bank[p.topic] ?? "Explain the concept with a labelled diagram.";
}

export const reviewNotes = [
  { id: "r1", q: 3, kind: "Clarity", text: "Q3 does not say whether resistors are ideal. Consider adding “assume ideal conditions”." },
  { id: "r2", q: 8, kind: "Balance", text: "Two questions test the lens formula. You may want to swap one to mirror formula for coverage." },
  { id: "r3", q: 12, kind: "Difficulty", text: "Section C may run long for 5 marks. Typical answer time looks close to 9 minutes." },
];


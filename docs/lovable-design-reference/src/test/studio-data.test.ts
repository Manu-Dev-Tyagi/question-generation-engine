import { describe, expect, it } from "vitest";
import { buildPlan, defaultSections, totalMarks, totalQuestions } from "../lib/studio-data";

describe("paper totals", () => {
  it("multiplies count by marks per section", () => {
    expect(totalMarks([{ count: 6, marks: 1 }, { count: 4, marks: 2 }, { count: 2, marks: 5 }])).toBe(24);
  });
  it("ignores negative counts", () => {
    expect(totalQuestions([{ count: -2 }, { count: 3 }])).toBe(3);
  });
  it("plan has one row per question", () => {
    expect(buildPlan(defaultSections)).toHaveLength(totalQuestions(defaultSections));
  });
});


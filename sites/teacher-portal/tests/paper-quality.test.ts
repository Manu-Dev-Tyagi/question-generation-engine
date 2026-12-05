import { test } from "node:test";
import assert from "node:assert/strict";
import { inspectPaperQuality, plannedTopicCoverage, type QualitySlot, type QualityItem } from "../lib/paper-quality";

const slot = (id: string, format = "short_answer", marks = 3, topics = ["Physics"]): QualitySlot => ({ id, type: format === "mcq" ? "mcq" : "short_answer", format, marks, topics });
const item = (question: string, answer = "An answer", criteria: string[] = []): QualityItem => ({ question, answer, marking_points: criteria.map(criterion => ({ criterion, marks: 1 })) });

test("flags rubric points that may request more than the question", () => {
  const slots = [slot("q7"), slot("q9"), slot("q16", "long_answer", 7)];
  const items = {
    q7: item("How are capacitance, charge, and voltage related, and what happens to stored energy when capacitance doubles?", "Answer", ["States the energy storage formula for a charged capacitor"]),
    q9: item("How is induced emf given by Faraday's law, and what does Lenz's law state?", "Answer", ["Define ΦB as magnetic flux in the formula"]),
    q16: item("Compare the potential energy at θ = 0° and θ = 180°.", "Answer", ["Reference to the zero energy point at θ = 90°"]),
  };
  const codes = inspectPaperQuality(slots, items).map(f => `${f.questionId}:${f.code}`);
  for (const expected of ["q7:rubric_formula", "q9:rubric_definition", "q16:rubric_specific_angle"]) assert.ok(codes.includes(expected));
});

test("flags high-mark one-step numericals and missing worked answers without blocking", () => {
  const slots = [slot("q1", "numerical", 5)];
  const items = { q1: item("Calculate the energy and show your working.", "14 microjoules", ["State the correct formula"]) };
  assert.deepEqual(inspectPaperQuality(slots, items).map(f => f.code), ["missing_working", "numerical_marks"]);
  items.q1.answer = "U = qV = 14 microjoules";
  assert.deepEqual(inspectPaperQuality(slots, items).map(f => f.code), ["numerical_marks"]);
});

test("reviews skewed correct positions only when enough MCQs have valid answers", () => {
  const slots = Array.from({length: 5}, (_, i) => slot(`q${i}`, "mcq", 1));
  const items = Object.fromEntries(slots.map((s, i) => [s.id, { question: "Which?", options: ["A", "B", "C", "D"], answer: i === 4 ? "B" : "A" }]));
  assert.ok(inspectPaperQuality(slots, items).some(f => f.code === "choice_balance"));
  items.q2.answer = "C"; items.q3.answer = "D";
  assert.ok(!inspectPaperQuality(slots, items).some(f => f.code === "choice_balance"));
});

test("reports only planned topic coverage and warns about missing drafts and unseen source", () => {
  const slots = [slot("q1", "short_answer", 3, ["Optics", "Light"]), slot("q2", "short_answer", 3, [" optics ", "Electricity"])];
  const items = { q1: item("According to the provided text, what is light?") };
  assert.deepEqual(plannedTopicCoverage(slots, items), { planned: 3, drafted: 2 });
  assert.deepEqual(inspectPaperQuality(slots, items).map(f => f.code), ["missing_drafts", "source_reference"]);
});

test("does not warn about a requested formula, definition or worked multistep numerical", () => {
  const slots = [slot("q1"),slot("q2","numerical",5)];
  const items = {q1:item("Define flux and state the formula.","Answer",["Define flux", "State the formula"]),q2:item("Calculate the current, then determine the power. Show working.","I = V/R; P = VI")};
  assert.deepEqual(inspectPaperQuality(slots,items),[]);
});

test("flags answer-length clues and sparsely described high-mark extended responses", () => {
  const slots = [slot("q1", "mcq", 1),slot("q2", "long_answer", 7)];
  const correct = "A substantially longer answer that gives the complete explanation and reveals itself by its detail.";
  const items = {q1:{question:"Which is correct?",answer:correct,options:[correct,"A plausible but shorter response.","Another shorter possible response.","A third possible shorter response."]},q2:item("Explain drift velocity.","An answer",["Defines the term", "Explains the relationship", "States a direction"])};
  const codes = inspectPaperQuality(slots,items).map(f=>f.code);
  assert.ok(codes.includes("choice_length")); assert.ok(codes.includes("extended_marks"));
});


test("warns about repeated question wording while allowing related questions", () => {
  const slots = [slot("q1"), slot("q2"), slot("q3"), slot("q4")];
  const items = {
    q1: item("Explain the role of light in photosynthesis."),
    q2: item("  EXPLAIN the role of light\n in photosynthesis.  "),
    q3: item("Explain the role of water in photosynthesis."),
    q4: item(""),
  };
  const duplicates = inspectPaperQuality(slots, items).filter(f => f.code === "duplicate_question");
  assert.equal(duplicates.length, 1);
  assert.equal(duplicates[0].questionId, "q2");
  assert.match(duplicates[0].message, /Question 2.*Question 1/);
});

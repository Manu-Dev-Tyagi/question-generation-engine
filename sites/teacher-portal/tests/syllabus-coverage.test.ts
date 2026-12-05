import { test } from "node:test";
import assert from "node:assert/strict";
import { inspectSyllabusCoverage, parseSyllabusOutcomes } from "../lib/syllabus-coverage";

test("identifies missing, planned and drafted teacher-defined outcomes", () => {
  const outcomes = parseSyllabusOutcomes("Electric field\nPotential energy\nMagnetic force");
  const slots = [{id:"q1",topics:[" electric   FIELD ","Potential energy"]},{id:"q2",topics:["potential energy"]}];
  const result = inspectSyllabusCoverage(outcomes,slots,{q1:{question:"What is the field?"},q2:{question:" "}});
  assert.equal(result.planned,2); assert.equal(result.drafted,2); assert.equal(result.unplanned,1);
  assert.deepEqual(result.outcomes[1].plannedQuestionIds,["q1","q2"]);
  assert.deepEqual(result.outcomes[1].draftedQuestionIds,["q1"]);
  assert.equal(result.outcomes[2].status,"unplanned");
});

test("does not treat synonyms or a blank item as verified coverage", () => {
  const result = inspectSyllabusCoverage(parseSyllabusOutcomes("Photosynthesis\nGravity"),[{id:"q1",topics:["plant food production"]},{id:"q2",topics:["Gravity"]}],{q2:{question:"  "}});
  assert.deepEqual(result.outcomes.map(row=>row.status),["unplanned","planned"]);
  assert.equal(result.drafted,0);
});

test("rejects duplicate or oversized syllabus input without changing any existing plan", () => {
  assert.throws(()=>parseSyllabusOutcomes("Electric field\n electric   FIELD "),/duplicates/);
  assert.throws(()=>parseSyllabusOutcomes("x".repeat(201)),/200 characters/);
  assert.throws(()=>parseSyllabusOutcomes(Array.from({length:101},(_,i)=>`topic ${i}`).join("\n")),/100/);
  assert.deepEqual(parseSyllabusOutcomes(" \n"),[]);
});

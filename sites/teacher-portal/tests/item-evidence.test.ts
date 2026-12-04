import { test } from "node:test";
import assert from "node:assert/strict";
import { validateEvidenceAndMarks } from "../lib/item-evidence";
import { parseTopicFindings } from "../lib/slot-review";

const source = "Arteries carry blood away from the heart. Xylem carries water from roots.";
const topics = ["human transport", "plant transport"];
const item = () => ({quote:"Arteries carry blood away from the heart.",evidence:[
  {topic:"human transport",quote:"Arteries carry blood away from the heart."},
  {topic:"plant transport",quote:"Xylem carries water from roots."}
],marking_points:[{criterion:"Human circulation",marks:1.5},{criterion:"Plant transport",marks:"1.5"}]});

test("accepts separate exact spans for multiple topics and fractional rubric totals",()=>{
  assert.deepEqual(validateEvidenceAndMarks(item(),source,topics,3),[]);
});

test("rejects joined non-contiguous quotes, missing topic evidence and incorrect mark totals",()=>{
  const merged=item();
  merged.evidence[0].quote="Arteries carry blood away from the heart... Xylem carries water from roots.";
  merged.quote=merged.evidence[0].quote;
  assert.ok(validateEvidenceAndMarks(merged,source,topics,3).length);
  const omitted=item(); omitted.evidence.pop();
  assert.ok(validateEvidenceAndMarks(omitted,source,topics,3).some(error=>error.includes("Each assigned topic")));
  const marks=item(); marks.marking_points[1].marks="1.4";
  assert.ok(validateEvidenceAndMarks(marks,source,topics,3).some(error=>error.includes("sum exactly")));
  const repeated=item(); repeated.marking_points[1].criterion=" Human circulation ";
  assert.ok(validateEvidenceAndMarks(repeated,source,topics,3).some(error=>error.includes("distinct")));
});

test("review requires one specific finding for each assigned topic",()=>{
  const findings=[{topic:"human transport",verdict:"fits",reason:"The comparison requires blood flow."},{topic:"plant transport",verdict:"concern",reason:"Plant direction is omitted."}];
  assert.equal(parseTopicFindings(findings,topics).length,2);
  assert.throws(()=>parseTopicFindings([findings[0],findings[0]],topics));
  assert.throws(()=>parseTopicFindings([{...findings[0],verdict:"approved"},findings[1]],topics));
});

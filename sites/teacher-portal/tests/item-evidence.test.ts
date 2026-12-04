import { test } from "node:test";
import assert from "node:assert/strict";
import { repairQuoteAlias, validateEvidenceAndMarks } from "../lib/item-evidence";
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

test("repairs only a redundant exact quote alias and records the original",()=>{
  const draft=item();
  draft.quote="Xylem carries water from roots.";
  const repaired=repairQuoteAlias(draft,source,topics,3);
  assert.equal(repaired.item.quote,"Arteries carry blood away from the heart.");
  assert.deepEqual(repaired.repair_metadata,{kind:"quote_alias",original_quote:"Xylem carries water from roots."});
  assert.equal(draft.quote,"Xylem carries water from roots.");
  assert.deepEqual(validateEvidenceAndMarks(repaired.item,source,topics,3),[]);
});

test("does not repair a fabricated original or conceal unrelated failures",()=>{
  const fabricated=item(); fabricated.quote="Invented quotation.";
  assert.equal(repairQuoteAlias(fabricated,source,topics,3).repair_metadata,null);
  const incomplete=item(); incomplete.quote="Xylem carries water from roots."; incomplete.evidence.pop();
  assert.equal(repairQuoteAlias(incomplete,source,topics,3).repair_metadata,null);
  const wrongMarks=item(); wrongMarks.quote="Xylem carries water from roots."; wrongMarks.marking_points[0].marks=1;
  assert.equal(repairQuoteAlias(wrongMarks,source,topics,3).repair_metadata,null);
});

test("does not repair an original quote from a different source",()=>{
  const sources=[{id:"human",text:"Arteries carry blood away from the heart."},{id:"plant",text:"Xylem carries water from roots."}];
  const draft={...item(),quote:"Xylem carries water from roots.",evidence:[
    {topic:"human transport",source_id:"human",quote:"Arteries carry blood away from the heart."},
    {topic:"plant transport",source_id:"plant",quote:"Xylem carries water from roots."},
  ]};
  assert.equal(repairQuoteAlias(draft,sources,topics,3).repair_metadata,null);
});

test("review requires one specific finding for each assigned topic",()=>{
  const findings=[{topic:"human transport",verdict:"fits",reason:"The comparison requires blood flow."},{topic:"plant transport",verdict:"concern",reason:"Plant direction is omitted."}];
  assert.equal(parseTopicFindings(findings,topics).length,2);
  assert.throws(()=>parseTopicFindings([findings[0],findings[0]],topics));
  assert.throws(()=>parseTopicFindings([{...findings[0],verdict:"approved"},findings[1]],topics));
});

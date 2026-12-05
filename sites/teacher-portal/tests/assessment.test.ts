import { test } from "node:test";
import assert from "node:assert/strict";
import { preparePaper, safePaper, validateFindings } from "../lib/assessment";

function sample() {
  return {plan:{total_marks:"6",bloom_weights:{remember:"0.5",understand:"0.5",apply:"0",analyze:"0",evaluate:"0"},sources:[{id:"source-1",text:"Light helps plants."}],slots:[0,1,2,3].map(i=>({id:`q${i+1}`,type:i<2?"mcq":"short_answer",bloom:i<2?"remember":"understand",marks:i<2?"1":"2",concept:`Concept ${i+1}`,source_id:"source-1"}))},items:Object.fromEntries([0,1,2,3].map(i=>[`q${i+1}`,{question:`Question ${i+1}?`,answer:"Light",quote:"Light helps plants.",version:1,...(i<2?{options:["Light","Wind","Sound","Heat"]}:{}),teacher_approved:true,approved_version:1,reviewer:"Teacher"}]))};
}
function mark() { return {items:[1,2,3,4].map(i=>({slot_id:`q${i}`,points:[{criterion:`Marking ${i}`,marks:i<3?"1":"2"}]}))}; }
function quality() { return {items:[1,2,3,4].map(i=>({slot_id:`q${i}`,concept:{verdict:"fits",reason:"Reason"},bloom:{verdict:"concern",reason:"Reason"},marks:{verdict:"uncertain",reason:"Reason"}}))}; }

test("review sends content without teacher approval metadata",()=>{const p=preparePaper(sample());assert.equal("reviewer" in safePaper(p).items.q1,false);});
test("rejects incomplete and invalid paper before review",()=>{const d=sample();delete (d.items as Record<string,unknown>).q2;assert.throws(()=>preparePaper(d));const x=sample();x.items.q1.answer="No option";assert.throws(()=>preparePaper(x));});
test("validates all marking totals exactly",()=>{const p=preparePaper(sample());const m=mark();assert.equal((validateFindings("marking",m,p) as unknown[]).length,4);m.items[3].points[0].marks="1.99";assert.throws(()=>validateFindings("marking",m,p));});
test("rejects wrong or missing quality slots",()=>{const p=preparePaper(sample());const q=quality();assert.equal((validateFindings("quality",q,p) as unknown[]).length,4);q.items[3].slot_id="q1";assert.throws(()=>validateFindings("quality",q,p));});
test("semantic report validates source and slot IDs",()=>{const p=preparePaper(sample());const ok={overlaps:[{slot_ids:["q1","q2"],reason:"Same fact"}],uncovered_concepts:[{source_id:"source-1",concept:"Water"}],notes:[]};assert.deepEqual(validateFindings("semantic",ok,p),ok);ok.overlaps[0].slot_ids[1]="missing";assert.throws(()=>validateFindings("semantic",ok,p));});

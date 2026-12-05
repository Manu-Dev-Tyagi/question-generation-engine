import { test } from "node:test";
import assert from "node:assert/strict";
import { inspectPaperPreflight } from "../lib/paper-preflight";
import type { Slot } from "../lib/blueprint";
import type { Item } from "../lib/draft";
const source="Plants use light.";
const slot:Slot={id:"q1",type:"mcq",format:"mcq",marks:1,bloom:"remember",difficulty:"easy",topics:["plants"],source_quote:source};
const item:Item={question:"What do plants use?",answer:"Light",options:["Light","Wind","Sound","Metal"],quote:source,evidence:[{topic:"plants",quote:source,source_id:"source-1"}],marking_points:[{criterion:"Select light",marks:1}],version:1};
test("missing drafts and totals are blockers, not silently approved",()=>{const issues=inspectPaperPreflight(source,[{id:"source-1",text:source}],[slot],{},2);assert.ok(issues.some(i=>i.severity==="blocker"&&i.message.includes("marks")));assert.ok(issues.some(i=>i.questionId==="q1"&&i.message.includes("missing")));});
test("review is version specific and final paper remains unchecked",()=>{const issues=inspectPaperPreflight(source,[{id:"source-1",text:source}],[slot],{q1:{...item,teacher_approved:true,approved_version:0,reviewer:"Teacher"}},1);assert.ok(issues.some(i=>i.questionId==="q1"&&i.severity==="unchecked"));assert.ok(issues.some(i=>i.message.includes("Whole-paper")));});
test("rejects invalid evidence and multiple choice answers",()=>{const bad={...item,answer:"Unknown",evidence:[{topic:"plants",quote:"fabricated",source_id:"source-1"}]};const issues=inspectPaperPreflight(source,[{id:"source-1",text:source}],[slot],{q1:bad},1);assert.equal(issues.filter(i=>i.severity==="blocker").length,2);});

test("legacy questions without a valid quote cannot appear structurally ready",()=>{const legacy={...item,quote:"missing",evidence:undefined,marking_points:undefined};const issues=inspectPaperPreflight(source,[{id:"source-1",text:source}],[slot],{q1:legacy},1);assert.ok(issues.some(i=>i.severity==="blocker"&&i.message.includes("exact source excerpt")));assert.ok(issues.some(i=>i.severity==="unchecked"&&i.message.includes("Structured evidence")));});


test("preflight surfaces repeated wording as an editable warning",()=>{
  const slots=[slot,{...slot,id:"q2"}];
  const issues=inspectPaperPreflight(source,[{id:"source-1",text:source}],slots,{q1:item,q2:{...item,question:" WHAT do plants use? "}},2);
  assert.ok(issues.some(i=>i.severity==="warning"&&i.questionId==="q2"&&i.message.includes("Question 1")));
});


test("flags an absent referenced figure without flagging a drawing instruction",()=>{
 const inspect=(question:string)=>inspectPaperPreflight(source,[{id:"source-1",text:source}],[slot],{q1:{...item,question}},1);
 assert.ok(inspect("What is shown in the diagram below?").some(i=>i.severity==="blocker"&&i.message.includes("no image")));
 assert.ok(inspect("Study the following diagram and identify the plant.").some(i=>i.severity==="blocker"&&i.message.includes("no image")));
 assert.ok(!inspect("Draw a labelled diagram of a plant.").some(i=>i.message.includes("no image")));
});

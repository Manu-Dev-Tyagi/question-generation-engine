import { test } from "node:test";
import assert from "node:assert/strict";
import { hasFormatStructure, parseDesign, resemblesIllustration, selectIllustrations } from "../lib/question-design";
import { parseSlotFindings, REVIEW_DIMENSIONS } from "../lib/slot-review";
import { educationalContext, requestGemini } from "../lib/gemini-provider";

test("validates question format, answer structure, skill and style while accepting old plans", () => {
  assert.deepEqual(parseDesign({type:"mcq"}), {type:"mcq",format:"mcq"});
  assert.equal(parseDesign({type:"mcq",format:"numerical"}),null);
  assert.equal(parseDesign({type:"short_answer",format:"assertion_reason"}),null);
  assert.equal(parseDesign({type:"short_answer",format:"numerical",skill:"bad"}),null);
  assert.equal(parseDesign({type:"short_answer",format:"numerical",style:"bad"}),null);
  assert.equal(parseDesign({type:"mcq",format:"assertion_reason",skill:"explain",style:"scenario"})?.format,"assertion_reason");
});

test("examples match format, have synthetic provenance, and reject near copies", () => {
  const examples = selectIllustrations({type:"short_answer",format:"numerical",skill:"calculate"});
  assert.equal(examples.length,1);
  assert.equal(examples[0].format,"numerical");
  assert.equal(resemblesIllustration(examples[0].question,examples),true);
  assert.equal(resemblesIllustration("Calculate the time taken for the train.",examples),false);
  assert.deepEqual(selectIllustrations({type:"short_answer",format:"matching"}),[]);
});

test("format cues are enforced without claiming correctness", () => {
  assert.equal(hasFormatStructure("assertion_reason","Assertion: X. Reason: Y."),true);
  assert.equal(hasFormatStructure("assertion_reason","Assertion: X."),false);
  assert.equal(hasFormatStructure("matching","Match Column A to Column B"),true);
  assert.equal(hasFormatStructure("matching","Match the two lists"),false);
  assert.equal(hasFormatStructure("fill_blank","Water is __."),true);
  assert.equal(hasFormatStructure("fill_blank","Name the liquid."),false);
});

test("review demands one actionable finding per dimension and never supplies approval", () => {
  const findings = REVIEW_DIMENSIONS.map(dimension=>({dimension,verdict:"uncertain",reason:"Check against source."}));
  assert.equal(parseSlotFindings({findings}).length,REVIEW_DIMENSIONS.length);
  assert.throws(()=>parseSlotFindings({findings:findings.slice(1)}));
  assert.throws(()=>parseSlotFindings({findings:findings.map((x,i)=>i ? x : {...x,dimension:"extra"})}));
  assert.throws(()=>parseSlotFindings({findings:findings.map((x,i)=>i ? x : {...x,verdict:"approved"})}));
});

test("model fallback is bounded and never bypasses quota or authentication errors", async () => {
  for (const firstStatus of [404,503]) {
    const urls: string[] = [];
    const fake: typeof fetch = async input => {urls.push(String(input)); return new Response("",{status:urls.length === 1 ? firstStatus : 200});};
    assert.equal((await requestGemini("test",{},fake)).status,200);
    assert.equal(urls.length,2); assert.match(urls[0],/gemini-3\.5-flash-lite/);assert.match(urls[1],/gemini-3\.1-flash-lite/);
  }
  for (const firstStatus of [401,403,429,500]) {
    let count = 0; const fake: typeof fetch = async () => {count++; return new Response("",{status:firstStatus});};
    assert.equal((await requestGemini("test",{},fake)).status,firstStatus);assert.equal(count,1);
  }
});

test("grade, subject and board are optional bounded text", () => {
  assert.deepEqual(educationalContext({subject:" Math ",grade:"10",board:"CBSE"}),{subject:"Math",grade:"10",board:"CBSE"});
  assert.deepEqual(educationalContext({subject:""}),{});
  assert.equal(educationalContext({grade:"x".repeat(101)}),null);
  assert.equal(educationalContext({grade:10}),null);
});

test("every visible question format derives the same answer structure across planning and API validation", async () => {
  const { FORMATS, formatType } = await import("../lib/question-design");
  const { reconcileFormats } = await import("../lib/blueprint");
  for (const format of FORMATS) {
    const [slot] = reconcileFormats([], {[format]:1}, []);
    const expected = format === "mcq" || format === "assertion_reason" ? "mcq" : "short_answer";
    assert.equal(formatType(format), expected);
    assert.equal(slot.type, expected);
    assert.equal(parseDesign({format,type:slot.type})?.format,format);
    assert.equal(parseDesign({format,type:expected === "mcq" ? "short_answer" : "mcq"}),null);
  }
});

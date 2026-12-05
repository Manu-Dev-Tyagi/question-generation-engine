import { test } from "node:test";
import assert from "node:assert/strict";
import { balanceMcqOptions } from "../lib/balance-mcq";
import type { Item, Slot } from "../lib/draft";
const slots = Array.from({length:5},(_,i)=>({id:`q${i}`,type:"mcq",format:"mcq"} as Slot));
const draft = (answer="Right"):Item => ({question:"Which is correct?",answer,options:["Right","Wrong one","Wrong two","Wrong three"],quote:"Source",version:1});
test("balances unreviewed safe choices without changing content or answer",()=>{
 const original=Object.fromEntries(slots.map(s=>[s.id,draft()]));const result=balanceMcqOptions(slots,original);
 assert.equal(result.changed,3);const counts=[0,0,0,0];for(const s of slots){const q=result.items[s.id];counts[q.options!.indexOf(q.answer)]++;assert.equal(q.answer,"Right");assert.deepEqual([...q.options!].sort(),[...original[s.id].options!].sort());}
 assert.deepEqual(counts,[2,1,1,1]);assert.equal(original.q0.version,1);
});
test("never reorders reviewed, repaired, assertion-reason or order-dependent questions",()=>{
 const items=Object.fromEntries(slots.map(s=>[s.id,draft()]));items.q0.teacher_approved=true;items.q1.repair_metadata={kind:"quote_alias",original_quote:"Old"};items.q2.question="Which of the following is correct?";items.q3.options![0]="Both A and B";items.q3.answer="Both A and B";
 const altered=slots.map((s,i)=>i===4?{...s,format:"assertion_reason" as const}:s);assert.equal(balanceMcqOptions(altered,items).changed,0);
});

test("does not reorder when marking guidance references option positions",()=>{
 const items=Object.fromEntries(slots.map(s=>[s.id,draft()]));for(const s of slots)items[s.id].marking_points=[{criterion:"Choose option A",marks:1}];
 assert.equal(balanceMcqOptions(slots,items).changed,0);
});

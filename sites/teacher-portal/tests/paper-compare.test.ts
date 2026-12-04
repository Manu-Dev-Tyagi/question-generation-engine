import { test } from "node:test";
import assert from "node:assert/strict";
import { comparePapers } from "../lib/paper-compare";

test("flags similar questions across saved papers only",()=>{
  const draft=(question:string)=>({plan:{slots:[{id:"q1",topics:["human circulation"],skill:"recall"}]},items:{q1:{question}}});
  const result=comparePapers([{name:"unit.json",data:draft("Which component in human blood carries oxygen?")},{name:"half.json",data:draft("Which component carries oxygen in the blood?")}]);
  assert.equal(result.length,1);
  assert.ok(result[0].reasons.includes("similar wording"));
});
test("rejects duplicate slot IDs and too few papers",()=>{
  assert.throws(()=>comparePapers([]));
  const duplicate={plan:{slots:[{id:"q1"},{id:"q1"}]},items:{}};
  assert.throws(()=>comparePapers([{name:"a",data:duplicate},{name:"b",data:duplicate}]));
});

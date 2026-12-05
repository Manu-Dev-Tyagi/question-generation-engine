import { test } from "node:test";
import assert from "node:assert/strict";
import { parseClaimFindings } from "../lib/slot-review";

const docs=[{id:"one",text:"Oxygen enters blood."},{id:"two",text:"Blood reaches the heart."}];
test("preserves advisory claim findings with exact source citations",()=>{
  const result=parseClaimFindings([{claim:"Oxygen enters blood",verdict:"supported",reason:"Directly stated",source_id:"one",quote:"Oxygen enters blood."},{claim:"Blood is blue",verdict:"uncertain",reason:"Not stated",source_id:null,quote:null}],docs);
  assert.equal(result.length,2);
  assert.equal(result[0].source_id,"one");
});
test("rejects a citation attributed to the wrong source or omitted for supported claims",()=>{
  assert.throws(()=>parseClaimFindings([{claim:"Oxygen",verdict:"supported",reason:"Directly stated",source_id:"two",quote:"Oxygen enters blood."}],docs));
  assert.throws(()=>parseClaimFindings([{claim:"Oxygen",verdict:"supported",reason:"Directly stated"}],docs));
});

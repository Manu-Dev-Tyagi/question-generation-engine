import { test } from "node:test";
import assert from "node:assert/strict";
import { duplicatesExistingQuestion } from "../lib/duplicate-question";

test("detects exact repeated stems despite casing and whitespace",()=>{
  assert.equal(duplicatesExistingQuestion("  Which gas is released?  ",[{question:"which gas  is released?"}]),true);
});
test("does not reject merely similar or empty questions",()=>{
  assert.equal(duplicatesExistingQuestion("What is respiration?",[{question:"What is photosynthesis?"}]),false);
  assert.equal(duplicatesExistingQuestion("  ",[{question:""}]),false);
});

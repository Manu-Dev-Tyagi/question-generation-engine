import { test } from "node:test";
import assert from "node:assert/strict";
import { repairEmbeddedOptions } from "../lib/embedded-options";

const original={question:"Assertion (A): The leaf has pores.\nReason (R): Pores allow gas exchange.\n\nOptions:\n(a) Both are true and the reason explains the assertion.\n(b) Both are true but the reason does not explain the assertion.\n(c) Only the assertion is true.\n(d) Only the reason is true.",answer:"(a) Both are true and the reason explains the assertion."};

test("extracts explicit terminal options and retains original input for audit",()=>{
  const result=repairEmbeddedOptions(original);
  assert.equal(result.repair_metadata?.kind,"embedded_options");
  assert.equal(result.repair_metadata?.original_question,original.question);
  assert.equal(result.repair_metadata?.original_answer,original.answer);
  assert.equal(result.item.answer,"Both are true and the reason explains the assertion.");
  assert.equal((result.item.options as string[]).length,4);
  assert.doesNotMatch(result.item.question as string,/Options:/);
  assert.equal(original.question.includes("Options:"),true);
});
test("does not infer an answer from a letter or a conflicting option",()=>{
  assert.equal(repairEmbeddedOptions({...original,answer:"a"}).repair_metadata,null);
  assert.equal(repairEmbeddedOptions({...original,answer:"(b) Both are true and the reason explains the assertion."}).repair_metadata,null);
  assert.equal(repairEmbeddedOptions({...original,options:["a","b","c","d"]}).repair_metadata,null);
});
test("rejects missing, duplicated, extra, or reordered options",()=>{
  for (const question of [
    original.question.replace("\n(d) Only the reason is true.",""),
    original.question.replace("(d) Only the reason is true.","(c) Only the reason is true."),
    original.question+"\nAdditional instruction.",
    original.question.replace("(b) Both are true","(d) Both are true"),
  ]) assert.equal(repairEmbeddedOptions({...original,question}).repair_metadata,null);
});
test("rejects duplicate or forbidden options",()=>{
  const duplicate=original.question.replace("Only the reason is true.","Only the assertion is true.");
  assert.equal(repairEmbeddedOptions({...original,question:duplicate}).repair_metadata,null);
  assert.equal(repairEmbeddedOptions({...original,question:original.question.replace("Only the reason is true.","All of the above.")}).repair_metadata,null);
});

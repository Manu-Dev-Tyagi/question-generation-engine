import { test } from "node:test";
import assert from "node:assert/strict";
import { retryInvalidMcq } from "../lib/generation-retry";

test("retries an invalid MCQ exactly once and reports progress", async () => {
  const attempts: boolean[] = []; let notices=0;
  const result=await retryInvalidMcq(async retry => {attempts.push(retry);return retry ? {status:200,body:{question:"Valid"}} : {status:502,body:{code:"invalid_mcq_options"}};},()=>notices++);
  assert.deepEqual(attempts,[false,true]); assert.equal(notices,1); assert.equal(result.status,200);
});
test("does not retry quota, auth, generic errors or retry repeatedly", async () => {
  for (const failure of [{status:429,body:{code:"invalid_mcq_options"}},{status:401,body:{}},{status:502,body:{}}]) {
    let attempts=0;await retryInvalidMcq(async()=>{attempts++;return failure;},()=>{});assert.equal(attempts,1);
  }
  let attempts=0; const result=await retryInvalidMcq(async()=>{attempts++;return {status:502,body:{code:"invalid_mcq_options"}};},()=>{});assert.equal(attempts,2);assert.equal(result.status,502);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { handlePaperRequest } from "../lib/paper-api";
import { normalizePaperTitle, validateStoredDraft, validateStoredPaper } from "../lib/paper-store";

const id="00000000-0000-4000-8000-000000000001";
const sample=()=>({plan:{total_marks:"1",bloom_weights:{remember:"1",understand:"0",apply:"0",analyze:"0",evaluate:"0"},sources:[{id:"source-1",text:"Light helps plants."}],slots:[{id:"q1",type:"mcq",bloom:"remember",marks:"1",concept:"Plants",source_id:"source-1"}]},items:{},metadata:{topic:"Plants"}});
const request=(method:string,body?:unknown,authorization="Bearer valid.token")=>new Request("https://example.test/api/papers",{method,headers:{authorization},...(body===undefined ? {} : {body:JSON.stringify(body)})});

test("validates stored drafts using the portal import contract",()=>{
  assert.doesNotThrow(()=>validateStoredDraft(sample()));
  assert.throws(()=>validateStoredDraft({plan:{},items:{}}));
});

test("enforces authentication, valid IDs and expected revisions at the API boundary",async()=>{
  let revision=1, saved=sample(), storageCalls=0;
  const record=()=>({id,revision,title:"Plants",updatedAt:"2026-01-01T00:00:00Z",draft:saved});
  const store=()=>({
    list:async()=>{storageCalls++;return [record()]},get:async()=>{storageCalls++;return record()},
    create:async(draft:unknown)=>{storageCalls++;saved=draft as typeof saved;return record()},
    update:async(_id:string,expected:number,draft:unknown)=>{storageCalls++;if(expected!==revision)return null;saved=draft as typeof saved;revision++;return record()},
  });
  const deps={authenticate:async()=>"authenticated" as const,store};
  const unauth={...deps,authenticate:async()=>"unauthenticated" as const};
  assert.equal((await handlePaperRequest(request("GET"),undefined,unauth)).status,401);
  assert.equal(storageCalls,0);
  assert.equal((await handlePaperRequest(request("GET"),"invalid",deps)).status,404);
  assert.equal((await handlePaperRequest(request("POST",{draft:{}}),undefined,deps)).status,400);
  assert.equal(storageCalls,0);
  const created=await handlePaperRequest(request("POST",{draft:sample()}),undefined,deps);
  assert.equal(created.status,201);
  assert.equal(((await created.json()) as {paper:{revision:number}}).paper.revision,1);
  assert.equal((await handlePaperRequest(request("PUT",{draft:sample()}),id,deps)).status,400);
  const updated=await handlePaperRequest(request("PUT",{draft:sample(),expectedRevision:1}),id,deps);
  assert.equal(updated.status,200);
  assert.equal(((await updated.json()) as {paper:{revision:number}}).paper.revision,2);
  assert.equal((await handlePaperRequest(request("PUT",{draft:sample(),expectedRevision:1}),id,deps)).status,409);
});

test("rejects malformed stored records and bounds untrusted list titles",()=>{
  assert.throws(()=>validateStoredPaper({id,revision:1,updated_at:"now",draft:{metadata:{topic:"x"}}}));
  assert.equal(normalizePaperTitle("  A\nB  "),"A B");
  assert.equal(normalizePaperTitle("x".repeat(500)).length,200);
  assert.equal(normalizePaperTitle(null),"Untitled paper");
});

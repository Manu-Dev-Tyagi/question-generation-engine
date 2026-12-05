import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSourceDocuments, rankSourceDocuments, selectSourceDocuments, suggestionSource } from "../lib/source-documents";
import { validateEvidenceAndMarks } from "../lib/item-evidence";

const sources = [{id:"human",title:"Circulation",text:"Arteries carry blood."},
  {id:"plant",title:"Plants",text:"Xylem carries water."}];
const item = {quote:"Arteries carry blood.",evidence:[
  {source_id:"human",topic:"circulation",quote:"Arteries carry blood."},
  {source_id:"plant",topic:"transport",quote:"Xylem carries water."}
],marking_points:[{criterion:"Human",marks:1},{criterion:"Plant",marks:1}]};

test("suggestion evidence must match its named assigned source",()=>{
  assert.equal(suggestionSource(sources,"plant","Xylem carries water."),"plant");
  assert.equal(suggestionSource(sources,"human","Xylem carries water."),null);
  assert.equal(suggestionSource([sources[0]],undefined,"Arteries carry blood."),"human");
  assert.equal(suggestionSource(sources,undefined,"Arteries carry blood."),null);
});

test("checks quotations against their own assigned document",()=>{
  assert.deepEqual(validateEvidenceAndMarks(item,sources,["circulation","transport"],2),[]);
  const spoofed={...item,evidence:[item.evidence[0],{...item.evidence[1],source_id:"human"}]};
  assert.ok(validateEvidenceAndMarks(spoofed,sources,["circulation","transport"],2).length);
  const omitted={...item,evidence:item.evidence.map(({topic,quote})=>({topic,quote}))};
  assert.ok(validateEvidenceAndMarks(omitted,sources,["circulation","transport"],2).length);
});

test("explicit selection rejects duplicate, unassigned and unknown sources",()=>{
  assert.deepEqual(selectSourceDocuments(sources,"human",["human","plant"]),sources);
  assert.equal(selectSourceDocuments(sources,"human",["plant"]),null);
  assert.equal(selectSourceDocuments(sources,"human",["human","human"]),null);
  assert.equal(selectSourceDocuments(sources,"human",["human","other"]),null);
  assert.equal(parseSourceDocuments([{id:"human",text:"x"},{id:"human",text:"y"}]),null);
});

test("legacy source remains valid without citation id",()=>{
  const docs=parseSourceDocuments(undefined,"Arteries carry blood.");
  assert.ok(docs);
  const old={quote:"Arteries carry blood.",evidence:[{topic:"circulation",quote:"Arteries carry blood."}],marking_points:[{criterion:"Heart",marks:1}]};
  assert.deepEqual(validateEvidenceAndMarks(old,docs,["circulation"],1),[]);
});

test("lexical ranking preserves every source and stable ties",()=>{
  const ranking=rankSourceDocuments(sources,["Xylem water"]);
  assert.deepEqual(ranking.map(row=>row.source_id),["plant","human"]);
  assert.deepEqual(rankSourceDocuments(sources,["unrelated"]).map(row=>row.source_id),["human","plant"]);
});

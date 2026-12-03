import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePortalDraft } from '../lib/draft.ts';

function sample() {
  return {plan:{total_marks:'6',bloom_weights:{remember:'0.5',understand:'0.5',apply:'0',analyze:'0',evaluate:'0'},
    sources:[{id:'source-1',text:'Light helps plants.'}], slots:[0,1,2,3].map(i=>({id:`q${i+1}`,type:i<2?'mcq':'short_answer',bloom:i<2?'remember':'understand',marks:i<2?'1':'2',concept:`Concept ${i+1}`,source_id:'source-1'}))},
    items:{q1:{question:'What helps?',answer:'Light',quote:'Light helps plants.',options:['Light','Wind','Sound','Heat'],version:3,teacher_approved:true,approved_version:3,reviewer:'Teacher'}},metadata:{topic:'Plants'}};
}

test('restores partial draft, version and recorded manual review',()=>{
  const d=parsePortalDraft(JSON.stringify(sample()));
  assert.equal(d.topic,'Plants'); assert.equal(d.items.q1.version,3); assert.equal(d.items.q1.reviewer,'Teacher');
  assert.deepEqual(Object.keys(d.items),['q1']);
});
test('accepts old portal files without topic metadata',()=>{ const d=sample(); delete d.metadata; assert.equal(parsePortalDraft(JSON.stringify(d)).topic,'Untitled topic'); });
test('preserves question design and curriculum context in exported drafts',()=>{
  const d=sample(); Object.assign(d.metadata,{subject:'Maths',grade:'10',board:'CBSE'});
  Object.assign(d.plan.slots[2],{format:'numerical',skill:'calculate',style:'real_world'});
  const restored=parsePortalDraft(JSON.stringify(d));
  assert.equal(restored.subject,'Maths');assert.equal(restored.grade,'10');assert.equal(restored.board,'CBSE');
  assert.equal(restored.slots[2].format,'numerical');assert.equal(restored.slots[2].skill,'calculate');assert.equal(restored.slots[2].style,'real_world');
  d.plan.slots[2].format='assertion_reason';assert.throws(()=>parsePortalDraft(JSON.stringify(d)));
});
test('rejects malformed JSON, foreign formats and inconsistent approvals',()=>{
  assert.throws(()=>parsePortalDraft('{'));
  for(const mutate of [d=>d.plan.slots.pop(),d=>d.plan.slots[0].marks=true,d=>d.items.q1.approved_version=1,d=>d.items.q1.quote='invented',d=>d.items.q1.options=['a'],d=>d.items.extra={}] ){
    const d=sample();mutate(d);assert.throws(()=>parsePortalDraft(JSON.stringify(d)));
  }
});
test('rejects duplicate topics within a slot and accepts editable invalid unapproved draft',()=>{
  const d=sample();d.plan.slots[1].topics=['Plants', ' plants '];assert.throws(()=>parsePortalDraft(JSON.stringify(d)));
  const e=sample();e.items.q1.teacher_approved=false;e.items.q1.question='';assert.equal(parsePortalDraft(JSON.stringify(e)).items.q1.question,'');
});

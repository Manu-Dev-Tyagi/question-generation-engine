import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePortalDraft, validEvidenceAndMarks, questionOverlapHints } from '../lib/draft.ts';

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
test('preserves evidence and marking points and rejects invalid approved evidence',()=>{
  const d=sample(); d.items.q1.evidence=[{topic:'Concept 1',quote:'Light helps plants.'}];
  d.items.q1.marking_points=[{criterion:'Identifies light',marks:1}];
  const restored=parsePortalDraft(JSON.stringify(d));
  assert.deepEqual(restored.items.q1.evidence,d.items.q1.evidence);
  assert.deepEqual(restored.items.q1.marking_points,d.items.q1.marking_points);
  d.items.q1.marking_points[0].marks=2;assert.throws(()=>parsePortalDraft(JSON.stringify(d)));
  d.items.q1.teacher_approved=false;assert.equal(parsePortalDraft(JSON.stringify(d)).items.q1.marking_points[0].marks,2);
});
test('checks every evidence topic and exact rubric total while keeping legacy drafts valid',()=>{
  const slot={topics:['Plant','Water'],marks:2}, source='Water reaches plants. Light helps plants.';
  const base={question:'How?',answer:'Water',quote:'Water reaches plants.',version:1};
  assert.equal(validEvidenceAndMarks(base,slot,source),true);
  const item={...base,evidence:[{topic:'Plant',quote:'Water reaches plants.'}],marking_points:[{criterion:'One',marks:1},{criterion:'Two',marks:'1'}]};
  assert.equal(validEvidenceAndMarks(item,slot,source),false);
  item.evidence.push({topic:'Water',quote:'Light helps plants.'});
  assert.equal(validEvidenceAndMarks(item,slot,source),true);
  item.evidence[0].topic=' plant ';assert.equal(validEvidenceAndMarks(item,slot,source),true);
  item.marking_points[1].criterion=' ONE ';assert.equal(validEvidenceAndMarks(item,slot,source),false);
  item.marking_points[1].criterion='Two';
  item.evidence[1].quote='Invented';assert.equal(validEvidenceAndMarks(item,slot,source),false);
});
test('similarity hints are advisory and identify overlapping drafts',()=>{
  const slots=[{id:'q1',topics:['Oxygen'],skill:'recall'},{id:'q2',topics:['Oxygen'],skill:'recall'},{id:'q3',topics:['Plants'],skill:'explain'}];
  const items={q1:{question:'Which blood component carries oxygen?'},q2:{question:'Which blood component carries oxygen?'},q3:{question:'How do plants grow?'}};
  const hints=questionOverlapHints(slots,items,'q1');
  assert.equal(hints.length,1);assert.match(hints[0],/Question 2/);
});

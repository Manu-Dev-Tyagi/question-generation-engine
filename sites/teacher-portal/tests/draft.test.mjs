import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePortalDraft, validEvidenceAndMarks, questionOverlapHints } from '../lib/draft.ts';
import { repairEmbeddedOptions } from '../lib/embedded-options.ts';

test('preserves audited option extraction and rejects edited audit input',()=>{
  const d=sample();
  const original={question:'What helps?\nOptions:\n(a) Light\n(b) Wind\n(c) Sound\n(d) Heat',answer:'(a) Light'};
  const repaired=repairEmbeddedOptions(original);
  Object.assign(d.items.q1,repaired.item,{repair_metadata:repaired.repair_metadata});
  const restored=parsePortalDraft(JSON.stringify(d));
  assert.equal(restored.items.q1.repair_metadata.kind,'embedded_options');
  assert.equal(restored.items.q1.answer,'Light');
  d.items.q1.repair_metadata.original_answer='(b) Wind';
  assert.throws(()=>parsePortalDraft(JSON.stringify(d)));
});

test('imports separate source citations and preserves selected documents', () => {
  const draft = sample();
  draft.plan.sources.push({id:'source-2',title:'Chapter 2',text:'Water supports plants.',pdf_page:4});
  draft.plan.slots[0].source_ids=['source-1','source-2'];
  Object.assign(draft.items.q1,{quote:'Water supports plants.',evidence:[{topic:'Concept 1',source_id:'source-2',quote:'Water supports plants.'}],marking_points:[{criterion:'Correct answer',marks:1}]});
  const restored=parsePortalDraft(JSON.stringify(draft));
  assert.equal(restored.sources[1].title,'Chapter 2');
  assert.deepEqual(restored.slots[0].source_ids,['source-1','source-2']);
  assert.equal(restored.items.q1.evidence[0].source_id,'source-2');
  draft.items.q1.evidence[0].source_id='source-1';
  assert.throws(()=>parsePortalDraft(JSON.stringify(draft)));
});

test('preserves quote-repair provenance only when the original quote belongs to the cited document',()=>{
  const draft=sample();
  draft.plan.sources.push({id:'source-2',title:'Water',text:'Water supports plants.'});
  draft.plan.slots[0].source_ids=['source-1','source-2'];
  Object.assign(draft.items.q1,{quote:'Water supports plants.',evidence:[{topic:'Concept 1',source_id:'source-2',quote:'Water supports plants.'}],marking_points:[{criterion:'Correct answer',marks:1}],repair_metadata:{kind:'quote_alias',original_quote:'supports plants.'}});
  assert.deepEqual(parsePortalDraft(JSON.stringify(draft)).items.q1.repair_metadata,draft.items.q1.repair_metadata);
  draft.items.q1.repair_metadata.original_quote='Light helps plants.';
  assert.throws(()=>parsePortalDraft(JSON.stringify(draft)),/repair metadata/);
});

test('restores a planning excerpt from the named secondary source',()=>{
  const draft=sample();
  draft.plan.sources.push({id:'source-2',title:'Chapter 2',text:'Water supports plants.'});
  Object.assign(draft.plan.slots[0],{source_ids:['source-1','source-2'],source_quote_id:'source-2',source_quote:'Water supports plants.'});
  const restored=parsePortalDraft(JSON.stringify(draft));
  assert.equal(restored.slots[0].source_quote_id,'source-2');
  draft.plan.slots[0].source_quote_id='source-1';
  assert.throws(()=>parsePortalDraft(JSON.stringify(draft)));
});

test('rejects unassigned and duplicated document references', () => {
  const draft=sample(); draft.plan.sources.push({id:'source-2',text:'Water supports plants.'});
  draft.plan.slots[0].source_ids=['source-1','source-2','source-2'];
  assert.throws(()=>parsePortalDraft(JSON.stringify(draft)));
  draft.plan.slots[0].source_ids=['source-1','missing'];
  assert.throws(()=>parsePortalDraft(JSON.stringify(draft)));
});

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
test('warns about shared source evidence without treating it as proof of repetition',()=>{
  const slots=[{id:'q1',topics:['Poetry'],skill:'interpret'},{id:'q2',topics:['Poetry'],skill:'analyze'}];
  const evidence=[{source_id:'source-1',quote:'A crow shakes snow.'}];
  const items={q1:{question:'What happens to the speaker?',evidence},q2:{question:'How does the image affect tone?',evidence}};
  assert.match(questionOverlapHints(slots,items,'q2')[0],/same source excerpt/);
  items.q2.evidence=[{source_id:'source-2',quote:'A crow shakes snow.'}];
  assert.deepEqual(questionOverlapHints(slots,items,'q2'),[]);
});

test('round-trips a private image reference and rejects an external image URL',()=>{
 const draft=sample();draft.items.q1.image={path:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.png',alt:'A labeled circuit',caption:'Figure 1'};
 assert.deepEqual(parsePortalDraft(JSON.stringify(draft)).items.q1.image,draft.items.q1.image);
 draft.items.q1.image.path='https://example.test/figure.png';assert.throws(()=>parsePortalDraft(JSON.stringify(draft)),/invalid image reference/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reconcileSlots, reconcileFormats, matchesFormat, sourceSelectionPatch, sourceSuggestions, validateBlueprint } from '../lib/blueprint.ts';

test('short source can seed more questions than its number of sentences', () => {
  const source = 'The legislature makes laws. The judiciary interprets them.';
  const slots = reconcileSlots([], 5, 5, sourceSuggestions(source));
  assert.equal(slots.length, 10);
  assert.deepEqual(validateBlueprint(source, slots, 15), []);
  assert.ok(slots.every(slot => source.includes(slot.source_quote)));
});

test('creates requested formats with compatible answer types and preserves ids', () => {
  const source = 'The legislature makes laws. The judiciary interprets them.';
  const counts = {mcq: 1, numerical: 1, matching: 1, assertion_reason: 1};
  const slots = reconcileFormats([], counts, sourceSuggestions(source));
  assert.deepEqual(slots.map(s => s.format), ['mcq','assertion_reason','numerical','matching']);
  assert.deepEqual(slots.map(s => s.type), ['mcq','mcq','short_answer','short_answer']);
  assert.deepEqual(validateBlueprint(source, slots, 6), []);
  assert.deepEqual(reconcileFormats(slots,counts,sourceSuggestions(source)).map(s=>s.id),slots.map(s=>s.id));
  assert.throws(()=>reconcileFormats([], {numerical: 21}, []));
});

test('recognises the visible structures required for selected formats', () => {
  assert.equal(matchesFormat('assertion_reason', 'Assertion: A. Reason: B.'),true);
  assert.equal(matchesFormat('assertion_reason', 'Explain A.'),false);
  assert.equal(matchesFormat('matching','Column A and Column B'),true);
  assert.equal(matchesFormat('fill_blank','Complete: ____'),true);
});

test('one long paragraph yields a bounded exact excerpt for every slot', () => {
  const source = 'A long paragraph about government and civic participation '.repeat(8);
  const slots = reconcileSlots([], 2, 1, sourceSuggestions(source));
  assert.deepEqual(validateBlueprint(source, slots, 4), []);
  assert.ok(slots.every(slot => slot.source_quote.length <= 200 && source.includes(slot.source_quote)));
});

test('accepts a planning excerpt from an assigned secondary document',()=>{
  const primary='Light helps plants.', secondary='Water supports plants.';
  const slot={id:'q1',type:'short_answer',marks:2,bloom:'understand',difficulty:'medium',topics:['water'],source_quote:secondary,source_quote_id:'source-2',source_ids:['source-1','source-2']};
  const docs=[{id:'source-1',text:primary},{id:'source-2',text:secondary}];
  assert.deepEqual(validateBlueprint(primary,[slot],2,docs),[]);
  assert.ok(validateBlueprint(primary,[{...slot,source_quote_id:'source-1'}],2,docs).length);
  assert.ok(validateBlueprint(primary,[{...slot,source_ids:['source-1']}],2,docs).length);
});

test('clears a planning excerpt if its secondary source is deselected',()=>{
  const slot={source_quote_id:'source-2',source_quote:'Water supports plants.'};
  assert.deepEqual(sourceSelectionPatch(slot,['source-1']),{source_ids:['source-1'],source_quote_id:'source-1',source_quote:''});
  assert.deepEqual(sourceSelectionPatch(slot,['source-1','source-2']),{source_ids:['source-1','source-2']});
  assert.throws(()=>sourceSelectionPatch(slot,['source-2']));
});

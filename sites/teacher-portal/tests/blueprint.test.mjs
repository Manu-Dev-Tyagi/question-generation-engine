import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reconcileSlots, reconcileFormats, matchesFormat, sourceSuggestions, validateBlueprint } from '../lib/blueprint.ts';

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

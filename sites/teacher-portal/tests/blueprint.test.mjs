import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reconcileSlots, sourceSuggestions, validateBlueprint } from '../lib/blueprint.ts';

test('short source can seed more questions than its number of sentences', () => {
  const source = 'The legislature makes laws. The judiciary interprets them.';
  const slots = reconcileSlots([], 5, 5, sourceSuggestions(source));
  assert.equal(slots.length, 10);
  assert.deepEqual(validateBlueprint(source, slots, 15), []);
  assert.ok(slots.every(slot => source.includes(slot.source_quote)));
});

test('one long paragraph yields a bounded exact excerpt for every slot', () => {
  const source = 'A long paragraph about government and civic participation '.repeat(8);
  const slots = reconcileSlots([], 2, 1, sourceSuggestions(source));
  assert.deepEqual(validateBlueprint(source, slots, 4), []);
  assert.ok(slots.every(slot => slot.source_quote.length <= 200 && source.includes(slot.source_quote)));
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { duplicatesExistingQuestion } from "../lib/duplicate-question";

test("detects exact repeated stems despite casing and whitespace",()=>{
  assert.equal(duplicatesExistingQuestion("  Which gas is released?  ",[{question:"which gas  is released?"}]),true);
});
test("does not reject merely similar or empty questions",()=>{
  assert.equal(duplicatesExistingQuestion("What is respiration?",[{question:"What is photosynthesis?"}]),false);
  assert.equal(duplicatesExistingQuestion("  ",[{question:""}]),false);
});

test("rejects closely repeated answers grounded in the same passage",()=>{
  const previous={question:"Analyze how the small encounter in Dust of Snow alters the speaker's state of mind and why the elements involved are unexpected.",answer:"The encounter involves a crow shaking snow from a hemlock tree onto the speaker. This small event changes the speaker's mood and helps redeem an unhappy day, which is unexpected because both the crow and the hemlock tree are images that might conventionally seem gloomy.",quote:"A crow shakes snow from a hemlock tree.",source_id:"source-1"};
  const question="Evaluate how the unexpected elements in Dust of Snow contribute to redeeming the speaker's day, explaining both the nature of the encounter and its psychological effect.";
  const answer="In Dust of Snow, a crow shaking snow from a hemlock tree onto the speaker constitutes a small encounter with nature involving images that might conventionally seem gloomy. Despite these gloomy associations, this unexpectedly uplifting event changes the speaker's mood and helps redeem a day that had previously seemed unhappy.";
  assert.equal(duplicatesExistingQuestion(question,[previous],answer,previous.quote,"source-1"),true);
});
test("allows different ideas from the same evidence and respects source identity",()=>{
  const previous={question:"Explain how a tree changes the speaker's mood.",answer:"The falling snow improves the speaker's unhappy mood.",quote:"A crow shakes snow from a tree.",source_id:"source-1"};
  assert.equal(duplicatesExistingQuestion("What does the crow represent in this poem?",[previous],"The crow is an unexpectedly positive image.",previous.quote,"source-1"),false);
  assert.equal(duplicatesExistingQuestion("What does the crow represent in this poem?",[previous],"The falling snow improves the speaker's unhappy mood.",previous.quote,"source-2"),false);
});

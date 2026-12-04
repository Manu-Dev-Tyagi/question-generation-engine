import { test } from "node:test";
import assert from "node:assert/strict";
import { formatPaperText } from "../lib/paper-export";
import type { Slot } from "../lib/blueprint";
const slot:Slot={id:"q1",type:"mcq",marks:1,bloom:"remember",difficulty:"easy",topics:["science"],source_quote:"source"};
const items={q1:{question:"Choose a gas",answer:"Oxygen",quote:"source",options:["Oxygen","Nitrogen","Hydrogen","Helium"],version:1,marking_points:[{criterion:"Correct choice",marks:1}]}};
test("student export excludes answer key and rubric",()=>{
  const text=formatPaperText("Science",[slot],items,"student");
  assert.match(text,/Choose a gas/);
  assert.doesNotMatch(text,/Correct choice|Answer key/);
});
test("teacher export includes answer and marking points",()=>{
  const text=formatPaperText("Science",[slot],items,"answers");
  assert.match(text,/Oxygen/);assert.match(text,/Correct choice/);
});

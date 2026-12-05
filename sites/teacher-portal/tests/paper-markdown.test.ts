import { test } from "node:test";
import assert from "node:assert/strict";
import { formatPaperMarkdown } from "../lib/paper-markdown";
import type { Slot } from "../lib/blueprint";
import type { Item } from "../lib/draft";
test("student Markdown includes every planned question but excludes answer keys",()=>{
 const slots=[{id:"q1",marks:2},{id:"q2",marks:3}] as Slot[];
 const items={q1:{question:"What is gravity?",answer:"SECRET ANSWER",options:["One","Two"],version:1,quote:"Evidence"}} as Record<string,Item>;
 const text=formatPaperMarkdown("Physics",slots,items);
 assert.match(text,/# Physics/);assert.match(text,/2 questions · 5 marks/);assert.match(text,/A\. One/);assert.match(text,/\[Question not drafted\]/);assert.doesNotMatch(text,/SECRET ANSWER|Evidence/);
});

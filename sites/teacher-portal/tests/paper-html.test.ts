import { test } from "node:test";
import assert from "node:assert/strict";
import { formatStudentPaperHtml } from "../lib/paper-html";
import type { Slot } from "../lib/blueprint";
import type { Item } from "../lib/draft";
const slots=[{id:"q1",marks:2}] as Slot[];
const item={question:"What is <script>alert(1)</script>?",answer:"PRIVATE ANSWER",quote:"PRIVATE QUOTE",options:["One","Two"],version:1,image:{path:"private-path",alt:'Circuit "figure"',caption:"A & B"}} as Item;
test("embeds only student content and escapes untrusted text",()=>{const html=formatStudentPaperHtml("<Physics>",slots,{q1:item},{q1:"data:image/png;base64,YWJj"});assert.match(html,/data:image\/png;base64,YWJj/);assert.match(html,/&lt;script&gt;/);assert.match(html,/A &amp; B/);assert.doesNotMatch(html,/<script>|PRIVATE ANSWER|PRIVATE QUOTE|private-path/)});
test("fails closed if an image is missing or is an external URL",()=>{assert.throws(()=>formatStudentPaperHtml("Paper",slots,{q1:item},{}));assert.throws(()=>formatStudentPaperHtml("Paper",slots,{q1:item},{q1:"https://example.test/image.png"}));});

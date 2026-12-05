import { test } from "node:test";
import assert from "node:assert/strict";
import { deleteQuestionImage } from "../lib/delete-question-image";
const owner="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const image={path:`${owner}/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.png`,alt:"Figure",caption:""};
test("only asks storage to delete the current owner's image",async()=>{let called=0;await deleteQuestionImage(image,owner,async paths=>{called++;assert.deepEqual(paths,[image.path]);return {data:[{}],error:null}});assert.equal(called,1);await assert.rejects(deleteQuestionImage(image,"other",async()=>{throw new Error("should not call")}));});
test("refuses to report success for errors or unconfirmed deletion",async()=>{await assert.rejects(deleteQuestionImage(image,owner,async()=>({data:[],error:null})),/not confirmed/);await assert.rejects(deleteQuestionImage(image,owner,async()=>({data:null,error:{}})),/not confirmed/);});

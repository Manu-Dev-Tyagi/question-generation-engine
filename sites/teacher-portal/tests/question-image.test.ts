import { test } from "node:test";
import assert from "node:assert/strict";
import { validQuestionImage, ownsQuestionImage } from "../lib/question-image";
const owner="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", image={path:`${owner}/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.png`,alt:"Circuit diagram",caption:"Figure 1"};
test("accepts an owned private image reference with an accessible description",()=>{assert.equal(validQuestionImage(image),true);assert.equal(ownsQuestionImage(image,owner),true);assert.equal(ownsQuestionImage(image,"cccccccc-cccc-4ccc-8ccc-cccccccccccc"),false)});
test("rejects URLs, traversal, missing descriptions and unsupported formats",()=>{for(const value of [{...image,path:"https://example.com/image.png"},{...image,path:`${owner}/../image.png`},{...image,alt:" "},{...image,path:image.path.replace('.png','.svg')}])assert.equal(validQuestionImage(value),false)});

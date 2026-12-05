// Model and user supplied content is always rendered as text.
import { App } from '@modelcontextprotocol/ext-apps';
const app = new App({name:'Question Studio paper review',version:'0.2.0'},{});
const summary=document.querySelector('#summary'), findings=document.querySelector('#findings'), questions=document.querySelector('#questions'), status=document.querySelector('#status');
let paper=null, saved=null, working=false;
function node(tag,value,className){const el=document.createElement(tag);if(value!==undefined)el.textContent=String(value);if(className)el.className=className;return el;}
function responseJSON(result){if(result?.isError)throw new Error('The save failed or the paper changed. Reload it before retrying.');const text=result?.content?.find(part=>part.type==='text')?.text;if(!text)throw new Error('The server returned no paper.');return JSON.parse(text);}
function renderFindings(data){
 if(!data||!Array.isArray(data.findings)){findings.replaceChildren(node('p','Checks are unavailable.','hint'));return;}
 summary.textContent=`${data.draftedCount} of ${data.questionCount} questions drafted · ${data.totalMarks} marks`;findings.replaceChildren();
 for(const [severity,label] of [['blocker','Needs attention'],['warning','Review suggestions'],['unchecked','Not yet verified']]){
  const group=data.findings.filter(i=>i.severity===severity), section=node('section');section.append(node('h3',`${label} (${group.length})`));
  if(!group.length)section.append(node('p','No findings in this group.','hint'));else{const list=node('ul');for(const issue of group)list.append(node('li',issue.message));section.append(list)}findings.append(section);
 }
}
async function review(){try{const r=await app.callServerTool({name:'review_paper_draft',arguments:{draft_json:JSON.stringify(paper)}});if(r.isError)throw Error();renderFindings(r.structuredContent)}catch{renderFindings(null)}}
async function saveItem(id,question,answer){
 if(!saved||working)return;working=true;status.textContent='Saving your changes…';
 try{
  const updated=structuredClone(paper),item=updated.items[id];item.question=question;item.answer=answer;item.version=(item.version||0)+1;delete item.teacher_approved;delete item.approved_version;delete item.reviewer;
  const result=await app.callServerTool({name:'update_paper_draft',arguments:{paper_id:saved.id,expected_revision:saved.revision,draft_json:JSON.stringify(updated)}});
  const data=responseJSON(result);if(!data.paper)throw Error('Paper response missing.');saved=data.paper;paper=saved.draft;status.textContent='Saved as a draft. Review the answer, evidence and marks again.';renderPaper();await review();
 }catch(error){status.textContent=error instanceof Error?error.message:'Could not save changes.'}finally{working=false}
}
function renderPaper(){
 questions.replaceChildren();const slots=paper?.plan?.slots;if(!Array.isArray(slots))return;
 questions.append(node('h2',typeof paper?.metadata?.topic==='string'?paper.metadata.topic:'Question paper'));const list=node('ol');list.className='questions';
 for(const slot of slots.slice(0,20)){
  const item=paper?.items?.[slot.id],row=node('li');row.append(node('div',`${slot.marks} ${String(slot.marks)==='1'?'mark':'marks'}`,'marks'));row.append(node('p',item?.question||'[Question not drafted]'));
  if(Array.isArray(item?.options)){const options=node('ol');options.type='A';for(const option of item.options.slice(0,4))options.append(node('li',option));row.append(options)}
  if(item?.image)row.append(node('p','Figure attached. Open the teacher portal to verify or export it.','hint'));
  if(saved&&item){const edit=node('details'),title=node('summary','Edit question and answer'),qLabel=node('label','Question'),q=document.createElement('textarea'),aLabel=node('label','Expected answer'),a=document.createElement('textarea'),button=node('button','Save changes');q.value=item.question||'';a.value=item.answer||'';q.rows=4;a.rows=3;qLabel.append(q);aLabel.append(a);button.type='button';button.addEventListener('click',()=>void saveItem(slot.id,q.value,a.value));edit.append(title,qLabel,aLabel,button,node('p','Saving clears recorded reviews. Check the evidence and marking points again.','hint'));row.append(edit)}
  list.append(row);
 }questions.append(list);
}
app.ontoolinput=({arguments:args})=>{if(typeof args?.draft_json==='string'){try{paper=JSON.parse(args.draft_json);renderPaper()}catch{status.textContent='Question text is unavailable here.'}}};
app.ontoolresult=(result)=>{
 if(result.isError){status.textContent='The paper could not be opened or checked.';return;}
 if(result.structuredContent?.findings){status.textContent='Draft only — a teacher must review all questions and answers.';renderFindings(result.structuredContent);return;}
 try{const data=responseJSON(result);if(data.paper?.draft){saved=data.paper;paper=saved.draft;status.textContent='Draft only — changes require teacher review.';renderPaper();void review()}}catch{status.textContent='Paper checks are unavailable.'}
};
app.connect().catch(()=>{status.textContent='Could not connect to the review view. Use the text result instead.'});

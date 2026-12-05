// Treat all model-supplied content as text, never HTML.
import { App } from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'Question Studio paper review', version: '0.1.0' }, {});
const summary = document.querySelector('#summary');
const findings = document.querySelector('#findings');
const questions = document.querySelector('#questions');
const status = document.querySelector('#status');
let paper = null;

function node(tag, value, className) {
  const element = document.createElement(tag);
  if (value !== undefined) element.textContent = String(value);
  if (className) element.className = className;
  return element;
}
function renderPaper() {
  questions.replaceChildren();
  const slots = paper?.plan?.slots;
  if (!Array.isArray(slots)) return;
  const title = typeof paper?.metadata?.topic === 'string' ? paper.metadata.topic : 'Question paper';
  questions.append(node('h2', title));
  const list = node('ol'); list.className = 'questions';
  for (const slot of slots.slice(0, 20)) {
    const item = paper?.items?.[slot.id];
    const row = node('li');
    row.append(node('div', `${slot.marks} ${String(slot.marks) === '1' ? 'mark' : 'marks'}`, 'marks'));
    row.append(node('p', item?.question || '[Question not drafted]'));
    if (Array.isArray(item?.options)) {
      const options = node('ol'); options.type = 'A';
      for (const option of item.options.slice(0, 4)) options.append(node('li', option));
      row.append(options);
    }
    if (item?.image) row.append(node('p', 'Figure attached. Open the teacher portal to verify or export it.', 'hint'));
    list.append(row);
  }
  questions.append(list);
}
app.ontoolinput = ({ arguments: args }) => {
  try { paper = JSON.parse(args.draft_json); renderPaper(); }
  catch { status.textContent = 'Question text is unavailable here. Use the tool result or open the teacher portal.'; }
};
app.ontoolresult = (result) => {
  if (result.isError) { status.textContent = 'The paper could not be checked. Review the tool message for details.'; return; }
  const data = result.structuredContent;
  if (!data || !Array.isArray(data.findings)) { status.textContent = 'Paper checks are unavailable.'; return; }
  status.textContent = 'Draft only — a teacher must review all questions and answers.';
  summary.textContent = `${data.draftedCount} of ${data.questionCount} questions drafted · ${data.totalMarks} marks`;
  findings.replaceChildren();
  for (const [severity, label] of [['blocker', 'Needs attention'], ['warning', 'Review suggestions'], ['unchecked', 'Not yet verified']]) {
    const group = data.findings.filter(issue => issue.severity === severity);
    const section = node('section'); section.append(node('h3', `${label} (${group.length})`));
    if (!group.length) section.append(node('p', 'No findings in this group.', 'hint'));
    else { const list = node('ul'); for (const issue of group) list.append(node('li', issue.message)); section.append(list); }
    findings.append(section);
  }
};
app.connect().catch(() => { status.textContent = 'Could not connect to the review view. Use the text result instead.'; });

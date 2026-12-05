"use client";
import type { PreflightIssue } from "../../lib/paper-preflight";

type Props = { issues: PreflightIssue[]; onEdit: (id: string) => void; onContinue: () => void; onBack: () => void };
export function PaperPreflight({ issues, onEdit, onContinue, onBack }: Props) {
  const groups = (["blocker", "warning", "unchecked"] as const).map(severity => ({severity, items:issues.filter(issue=>issue.severity===severity)}));
  return <section className="panel preflight" aria-label="Paper checks before preview"><div className="section-kicker">BEFORE YOU PREVIEW</div><h2>Check your paper</h2><p>These checks help you review the draft; they do not verify correctness or approve the paper. You can still open a clearly labelled draft preview.</p>{groups.map(group=><section key={group.severity} className={`preflight-group ${group.severity}`}><h3>{group.severity === "blocker" ? "Needs attention" : group.severity === "warning" ? "Review suggestions" : "Not yet verified"} <span>{group.items.length}</span></h3>{group.items.length ? <ul>{group.items.map((issue,index)=><li key={`${issue.message}-${index}`}><span>{issue.message}</span>{issue.questionId && <button type="button" className="text-button" onClick={()=>onEdit(issue.questionId!)}>Edit question</button>}</li>)}</ul> : <p>No findings in this group.</p>}</section>)}<div className="editor-actions"><button type="button" className="outline" onClick={onBack}>Back to editing</button><button type="button" className="primary" onClick={onContinue}>Open draft preview</button></div></section>;
}

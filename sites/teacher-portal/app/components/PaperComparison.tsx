"use client";

import { useState, type ChangeEvent } from "react";
import { comparePapers, type PaperComparison } from "../../lib/paper-compare";

export function PaperComparison({disabled}:{disabled:boolean}) {
  const [findings,setFindings]=useState<PaperComparison[]|null>(null);
  const [message,setMessage]=useState("");
  async function compare(event:ChangeEvent<HTMLInputElement>) {
    const files=Array.from(event.target.files ?? []);event.target.value="";
    setFindings(null);setMessage("");
    if (files.length<2 || files.length>10) {setMessage("Choose 2 to 10 exported paper files.");return;}
    if (files.some(file=>file.size>1_000_000)) {setMessage("Each paper file must be under 1 MB.");return;}
    try {
      const papers=await Promise.all(files.map(async file=>({name:file.name,data:JSON.parse(await file.text()) as unknown})));
      setFindings(comparePapers(papers));
    } catch(error) {setMessage(error instanceof Error ? error.message : "Could not compare these papers.");}
  }
  return <details className="panel">
    <summary>Compare saved papers for repetition</summary>
    <p>Choose 2–10 downloaded draft JSON files. Comparison runs in this browser; similar questions are suggestions for your review.</p>
    <label className="outline upload">Choose paper files<input type="file" accept=".json,application/json" multiple disabled={disabled} onChange={compare}/></label>
    {message && <p role="alert">{message}</p>}
    {findings && (findings.length ? <ul>{findings.map((finding,index)=><li key={index}>{finding.left} and {finding.right}: {finding.reasons.join("; ")}.</li>)}</ul> : <p role="status">No possible repetitions found by these checks. Similar meaning may still be missed.</p>)}
  </details>;
}

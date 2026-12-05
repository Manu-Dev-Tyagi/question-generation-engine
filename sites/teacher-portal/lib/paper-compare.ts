/** Local-only comparison of exported paper drafts. Results require teacher review. */
type RecordToCompare = {paper:string; id:string; question:string; topics:string[]; skill:string};
export type PaperComparison = {left:string; right:string; reasons:string[]};

function tokens(value:string):Set<string> {
  return new Set(value.normalize("NFKC").toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
}

export function comparePapers(papers:{name:string; data:unknown}[]):PaperComparison[] {
  if (papers.length < 2 || papers.length > 10) throw new Error("Choose between 2 and 10 paper files.");
  const records:RecordToCompare[] = [];
  for (const [index, paper] of papers.entries()) {
    if (!paper.data || typeof paper.data !== "object" || Array.isArray(paper.data)) throw new Error("A paper file is invalid.");
    const data = paper.data as Record<string,unknown>;
    if (!data.plan || typeof data.plan !== "object" || Array.isArray(data.plan) ||
        !data.items || typeof data.items !== "object" || Array.isArray(data.items)) throw new Error("A paper file is missing its plan or drafts.");
    const slots = (data.plan as Record<string,unknown>).slots;
    if (!Array.isArray(slots)) throw new Error("A paper file is missing question slots.");
    const items = data.items as Record<string,unknown>;
    const ids = new Set<string>();
    for (const slot of slots) {
      if (!slot || typeof slot !== "object" || Array.isArray(slot) || typeof slot.id !== "string" || !slot.id.trim() || ids.has(slot.id)) throw new Error("A paper has invalid question IDs.");
      ids.add(slot.id);
      const item = items[slot.id];
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const question = (item as Record<string,unknown>).question;
      if (typeof question !== "string" || !question.trim()) continue;
      if (question.length > 20000) throw new Error("A question is too long.");
      const topics = Array.isArray(slot.topics) ? slot.topics.filter((t:unknown):t is string=>typeof t==="string").map((t:string)=>t.normalize("NFKC").toLocaleLowerCase().trim()).filter(Boolean).sort() : [];
      records.push({paper:`${index + 1}. ${paper.name}`,id:slot.id,question,topics,skill:typeof slot.skill === "string" ? slot.skill : ""});
      if (records.length > 100) throw new Error("Compare at most 100 questions at a time.");
    }
  }
  const results:PaperComparison[] = [];
  for (let i=0;i<records.length;i++) for (let j=i+1;j<records.length;j++) {
    const a=records[i], b=records[j]; if (a.paper===b.paper) continue;
    const left=tokens(a.question),right=tokens(b.question);
    const intersection=[...left].filter(word=>right.has(word)).length;
    const union=new Set([...left,...right]).size;
    const reasons:string[]=[];
    if (Math.min(left.size,right.size)>=5 && union && intersection/union>=0.55) reasons.push("similar wording");
    if (a.topics.length && a.skill && a.skill===b.skill && JSON.stringify(a.topics)===JSON.stringify(b.topics)) reasons.push("same assigned topics and skill");
    if (reasons.length) results.push({left:`${a.paper} / ${a.id}`,right:`${b.paper} / ${b.id}`,reasons});
  }
  return results;
}

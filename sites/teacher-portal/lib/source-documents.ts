/** Explicit source selection; no implicit retrieval or semantic relevance guarantee. */
export type SourceDocument = { id: string; text: string; title?: string };

export function parseSourceDocuments(value: unknown, legacySource?: unknown): SourceDocument[] | null {
  if (value === undefined && typeof legacySource === "string") {
    value = [{id:"source-1",text:legacySource}];
  }
  if (!Array.isArray(value) || !value.length || value.length > 10) return null;
  const docs: SourceDocument[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
    const {id,text,title} = entry as Record<string,unknown>;
    if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(id) ||
      typeof text !== "string" || !text.trim() || text.length > 20000 ||
      (title !== undefined && (typeof title !== "string" || title.length > 200))) return null;
    docs.push({id,text,...(typeof title === "string" ? {title} : {})});
  }
  return docs.reduce((n,d)=>n+d.text.length,0) <= 60000 && new Set(docs.map(d=>d.id)).size === docs.length ? docs : null;
}

/** Reject unassigned sources instead of silently including a different document. */
export function selectSourceDocuments(docs:SourceDocument[], primary:unknown, selected:unknown): SourceDocument[] | null {
  if (primary === undefined && selected === undefined && docs.length === 1) return docs;
  if (typeof primary !== "string" || !docs.some(doc=>doc.id===primary)) return null;
  if (selected === undefined) return docs.filter(doc=>doc.id===primary);
  if (!Array.isArray(selected) || !selected.length || selected.length > 10 ||
      selected.some(id=>typeof id !== "string") || new Set(selected).size !== selected.length ||
      !selected.includes(primary) || selected.some(id=>!docs.some(doc=>doc.id===id))) return null;
  return selected.map(id=>docs.find(doc=>doc.id===id)!);
}

/** Match an excerpt only against its explicitly assigned document. */
export function suggestionSource(docs:SourceDocument[], sourceId:unknown, quote:unknown): string | null {
  const id = sourceId === undefined && docs.length===1 ? docs[0].id : sourceId;
  if (typeof id!=="string" || typeof quote!=="string" || !quote.trim() || quote.length>1500) return null;
  return docs.some(doc=>doc.id===id && doc.text.includes(quote)) ? id : null;
}

/** Advisory lexical hints only; all selected documents remain in the request. */
export function rankSourceDocuments(docs:SourceDocument[], topics:string[]): {source_id:string;matched_terms:number}[] {
  const words = (text:string) => new Set(text.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []);
  const terms = words(topics.join(" "));
  return docs.map((doc,index)=>{
    const contents = words(doc.text.slice(0,20000));
    let matched_terms=0;
    for (const term of terms) if (contents.has(term)) matched_terms++;
    return {source_id:doc.id,matched_terms,index};
  }).sort((a,b)=>b.matched_terms-a.matched_terms || a.index-b.index)
    .map(({source_id,matched_terms})=>({source_id,matched_terms}));
}

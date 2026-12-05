/** Conservative structural repair only; no answer correctness is inferred. */
export type EmbeddedOptionsRepair = {kind:"embedded_options";original_question:string;original_answer:string};

/**
 * Extract a terminal, explicitly labelled (a)-(d) options block only when the
 * answer exactly equals either the full labelled option or its text. Ambiguous,
 * partial, duplicated, already structured, or differently shaped input remains
 * unchanged. The original question and answer are returned for audit.
 */
export function repairEmbeddedOptions(item:Record<string,unknown>):{item:Record<string,unknown>;repair_metadata:EmbeddedOptionsRepair|null} {
  const unchanged={item,repair_metadata:null};
  const {question,answer}=item;
  if (item.options !== undefined || typeof question!=="string" || typeof answer!=="string" ||
      !question.trim() || question.length>20000 || !answer.trim() || answer.length>20000) return unchanged;
  const block=/^([\s\S]*?)\r?\n[ \t]*Options:[ \t]*\r?\n[ \t]*\(a\)[ \t]+([^\r\n]+)\r?\n[ \t]*\(b\)[ \t]+([^\r\n]+)\r?\n[ \t]*\(c\)[ \t]+([^\r\n]+)\r?\n[ \t]*\(d\)[ \t]+([^\r\n]+)[ \t]*(?:\r?\n)?$/iu.exec(question);
  if (!block) return unchanged;
  const stem=block[1].trimEnd();
  if (!stem.trim() || /(?:^|\r?\n)[ \t]*(?:Options:|\([a-d]\)[ \t])/iu.test(stem)) return unchanged;
  const options=block.slice(2,6).map(value=>value.trim());
  const normalized=options.map(value=>value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu,"").replace(/\s+/gu," ").trim());
  if (options.some(value=>!value || value.length>1000) || new Set(normalized).size!==4 ||
      normalized.some(value=>["all of the above","all of above","none of the above","none of above"].includes(value))) return unchanged;
  const matches=options.map((value,index)=>answer.trim()===value || answer.trim()===`(${String.fromCharCode(97+index)}) ${value}`);
  if (matches.filter(Boolean).length!==1) return unchanged;
  const correct=options[matches.indexOf(true)];
  return {item:{...item,question:stem,options,answer:correct},repair_metadata:{kind:"embedded_options",original_question:question,original_answer:answer}};
}

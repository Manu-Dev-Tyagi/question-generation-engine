/** Prior draft context is untrusted and must be bounded by the caller. */
export type PriorQuestion = { question: string; answer?: string; quote?: string; source_id?: string };
const normalize = (text: string) => text.normalize("NFKC").toLocaleLowerCase().replace(/\s+/gu, " ").trim();
const stopWords = new Set("about after again also and are because been being both can does from have how in into its of on or other poem question speaker text that the their them these this through to what when where which why with would".split(" "));
function contentWords(text: string): Set<string> {
  return new Set((normalize(text).match(/[\p{L}\p{N}]+/gu) ?? []).filter(word => word.length > 3 && !stopWords.has(word)));
}
function overlap(left: Set<string>, right: Set<string>): number {
  if (!left.size || !right.size) return 0;
  const common = [...left].filter(word => right.has(word)).length;
  return common / Math.min(left.size, right.size);
}

/** Reject only strong signals; similar evidence alone is not a duplicate. */
export function duplicatesExistingQuestion(question: string, existing: readonly PriorQuestion[], answer = "", quote = "", sourceId = ""): boolean {
  const candidate = normalize(question);
  if (!candidate) return false;
  const words = contentWords(question), answerWords = contentWords(answer);
  return existing.some(previous => {
    if (!previous.question.trim()) return false;
    if (candidate === normalize(previous.question)) return true;
    const previousWords = contentWords(previous.question);
    const stemOverlap = overlap(words, previousWords);
    if (Math.min(words.size, previousWords.size) >= 7 && stemOverlap >= 0.9) return true;
    const previousAnswer = contentWords(previous.answer ?? "");
    const samePassage = !!quote.trim() && !!previous.quote?.trim() && normalize(quote) === normalize(previous.quote) && !!sourceId && sourceId === previous.source_id;
    return samePassage && Math.min(answerWords.size, previousAnswer.size) >= 9 && overlap(answerWords, previousAnswer) >= 0.75 && stemOverlap >= 0.3;
  });
}

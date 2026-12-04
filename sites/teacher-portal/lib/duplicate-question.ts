/** Only exact normalized wording is rejected; semantic overlap needs teacher review. */
export function duplicatesExistingQuestion(question: string, existing: readonly {question:string}[]): boolean {
  const normalize = (text:string) => text.normalize("NFKC").toLocaleLowerCase().replace(/\s+/gu," ").trim();
  const candidate = normalize(question);
  return !!candidate && existing.some(entry => !!entry.question.trim() && normalize(entry.question) === candidate);
}

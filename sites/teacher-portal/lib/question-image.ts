/** Private image references are storage keys, never public or signed URLs. */
export type QuestionImage = { path: string; alt: string; caption: string };
export const IMAGE_BUCKET = "question-images";
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGE_PIXELS = 12_000_000;
export function validQuestionImage(value: unknown): value is QuestionImage {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const image = value as Record<string,unknown>;
  return typeof image.path === "string" && /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.png$/i.test(image.path) && typeof image.alt === "string" && image.alt.trim().length > 0 && image.alt.length <= 500 && typeof image.caption === "string" && image.caption.length <= 500;
}
/** Upload owner path is checked before use; storage RLS must enforce it independently. */
export function ownsQuestionImage(image: QuestionImage, userId: string): boolean {
  return validQuestionImage(image) && image.path.startsWith(`${userId}/`);
}

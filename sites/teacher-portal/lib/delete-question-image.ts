import { ownsQuestionImage, type QuestionImage } from "./question-image";

type DeleteResult = { data: readonly unknown[] | null; error: unknown };
/** Never unlink on an unconfirmed storage deletion. RLS is the authorization boundary. */
export async function deleteQuestionImage(image: QuestionImage, userId: string, remove: (paths: string[]) => Promise<DeleteResult>): Promise<void> {
  if (!ownsQuestionImage(image,userId)) throw new Error("Only the image owner can delete this file.");
  const result=await remove([image.path]);
  if (result.error || !Array.isArray(result.data) || result.data.length !== 1) throw new Error("The image was not confirmed deleted. It remains attached; check access and try again.");
}

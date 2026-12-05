# Private question images

The teacher can attach one PNG, JPEG or WebP (up to 5 MB and 12 megapixels) to an existing question in the draft drawer. The browser decodes and re-encodes the image as PNG to strip metadata before upload, then stores the result in the private `question-images` bucket under the signed-in user's ID. A description is required; an optional caption is shown below the figure. Supported browser image decoding and successful canvas processing are required.

The bucket is private, limited to 5 MB PNG objects, and has authenticated owner-prefix SELECT and INSERT policies. The Supabase SQL for the applied migration is included in `supabase/private_question_images.sql`. No service-role key or public image URL is used by the portal. UI validation is not a substitute for server-side malware scanning or file signature validation. Access must be rechecked whenever Storage policies change.

Image references and descriptions are saved in browser autosave and exported JSON, but the image bytes remain in the private bucket. Reopening a draft requires the same account and an available bucket. Removing an image unlinks it from the question and leaves the stored object intact; deletion and orphan cleanup are not implemented. Images are shown in the teacher and student preview to the signed-in owner. Plain text and Markdown exports are unavailable for drafts with images because they cannot include the private image safely. Exporting a shareable image-containing paper is future work.

The model currently receives text sources only; it cannot inspect the attached image. Teachers must verify their rights and check the picture, labels, accessibility and answer. Changing an image clears the question's recorded review. Storage quotas and free-tier limits apply.

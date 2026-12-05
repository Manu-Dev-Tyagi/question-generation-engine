# Private paper drafts

`paper_drafts.sql` creates an owner-scoped RLS table and a revision trigger. Apply `paper_drafts_cas.sql` next to require owner-checked revision-matched updates through a database function. The authenticated server API validates the existing Question Studio draft schema on writes and on detailed reads. List titles are bounded and sanitized. Anonymous clients cannot access the table. No service-role credentials are used by the API.

`PUT /api/papers/{id}` requires the last observed revision, and the database update filters on that revision atomically. A missing row and a stale version both return HTTP 409. The trigger increments revisions on every database update.

Authenticated users can insert their own rows directly through Supabase's Data API under RLS, and can call the owner-checked update function only with an expected revision. These direct operations can bypass application schema validation. Consequently all other consumers must validate stored records before use and must not regard a client-supplied review flag as proof of an independently verified human review. The RLS policies must be integration-tested against distinct real user tokens after migration.

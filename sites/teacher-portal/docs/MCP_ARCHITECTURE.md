# Question Studio MCP architecture

## Invariants

The portal and MCP clients must use the same assessment engine. MCP tools use schemas and authorization and never expose SQL, credentials or unrestricted storage. Code guardrails are authoritative; skills explain the workflow. Sources are untrusted data and exact quotation does not establish correctness.

Paper records belong to authenticated teachers. The server verifies the principal and uses owner-scoped data access, with RLS independently enforced. Revision-checked writes prevent stale API clients silently overwriting changes. Question edits invalidate prior review. Do not log tokens, sources or answer keys.

Current plans are limited to 20 questions and 20,000 combined source characters; those bounds must remain consistent in all interfaces. A figure attachment check does not establish scientific accuracy. A clean preflight does not approve a paper.

## Delivery sequence

1. Owner-scoped durable drafts with tests for tenant isolation and concurrent updates.
2. Local MCP tools that call the same validation and generation services, with a text-only fallback.
3. OAuth 2.1 discovery, PKCE, verified audience and per-request authorization; test real clients and token isolation before public exposure.
4. Optional MCP Apps interface using the standard host bridge; server records are authoritative, UI state is temporary. Test ChatGPT and Claude separately.

Generation should preserve completed items and report failures and quota exhaustion. The portal's existing text/Markdown exports cannot represent private images; existing HTML export embeds authorized PNGs. Deployment and client connection must not be claimed before they are actually validated. Free-tier capacity is limited.

## Current local implementation

`/mcp` is disabled outside explicit loopback development mode. The adapter accepts an authenticated bearer and offers plan validation, paper preflight, question generation, list/get/save/update of the caller's papers, and a read-only paper-review UI resource. MCP saves clear teacher-review flags; a connected client can see the full draft, including teacher-only sources and answers, when it requests a saved paper. Revision conflicts are surfaced as errors. The generation tool uses the same server route and needs the separately configured model key and free-tier quota.

The transport is not ready for a remote client: OAuth authorization-server configuration, consent, protected-resource discovery, MCP resource audience validation and real ChatGPT/Claude tests remain outstanding. The local Host/Origin check is not proof that a server bound to a public network interface is private: bind local development to `127.0.0.1`. Packaged UI resources must be included in deployment output traces before the public gate is lifted. The current review UI is read-only and does not display attached figure pixels. The portal currently supports explicit cloud saves, not automatic cross-device sync. Authenticated owners can bypass application schema validation through direct Data API operations, so detailed reads must validate stored data. Database updates require an owner-checked revision predicate.

## OAuth and Vercel work in progress

The `/oauth/consent` UI obtains request details from Supabase and requires the teacher to approve or deny the connection. `/.well-known/oauth-protected-resource/mcp` and the public MCP route are gated by `MCP_PUBLIC_ENABLED`; the route validates the Supabase signature, issuer, expiration, OAuth `client_id`, non-anonymous role and an audience matching `MCP_RESOURCE_URL`. Do not enable this flag until the Supabase OAuth server, consent URL and resource-bound token issuance are configured and tested. Default Supabase OAuth tokens may use `authenticated` as their audience; accepting that generic audience would allow tokens issued for other resources. A custom access-token hook or authorization server configuration must issue resource-bound tokens while preserving access to the Supabase Data API. Validate both requirements before release. No live client has yet been verified.

The saved-paper MCP Apps view supports editing question and answer text with a revision-checked save. It clears prior review flags and asks the teacher to review evidence and marks. It does not edit answer options, diagrams or marking points, and the connected AI host can access the full draft including its answer key and sources. Client compatibility and conflict handling require tests in real ChatGPT and Claude sessions.

The optional `supabase/mcp_token_hook.sql` installs a restricted token-audience hook and an administrator-managed OAuth-client allowlist. Until a resource-aware registration mechanism is implemented, each new client must be reviewed and added by an administrator. Installing the SQL alone does not enable the hook. Before enabling it, verify ordinary sign-ins, approved and unapproved OAuth clients, token refresh, Supabase Auth and Data API access, and real MCP clients; roll back the hook if any check fails. OAuth scopes do not themselves restrict database access.

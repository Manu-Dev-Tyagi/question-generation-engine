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

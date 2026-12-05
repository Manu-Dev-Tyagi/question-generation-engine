# MCP paper review view

This is a read-only MCP Apps view for `review_paper_draft`, identified by `ui://question-studio/paper-review.html`. It displays the tool's findings and, when a compatible host provides the input, the draft's student-facing questions and choices. It never renders answer keys or source passages. An attached figure is noted; its pixels are not loaded here. Teachers must inspect figures in the portal.

The view cannot create, edit, store, or approve papers. It provides a text-result fallback when the host does not supply tool input or cannot render MCP Apps. Like the tool itself, the view sends a complete draft as tool input; the connected host/model may therefore have access to all of that draft, including teacher-only material. Authentication and authorization remain server responsibilities.

To rebuild the checked-in self-contained HTML after editing the source or shell:

```sh
npm ci --prefix mcp-ui
node mcp-ui/build.mjs
```

Run these from the teacher-portal directory. Dependency license texts for the embedded SDK are in `licenses/`. Test with real clients in addition to a simulated MCP Apps host; this view has not yet been verified inside ChatGPT or Claude.

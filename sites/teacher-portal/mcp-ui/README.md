# MCP paper review view

This MCP Apps view supports `create_paper_plan`, `review_paper_draft` and `get_saved_paper`, identified by `ui://question-studio/paper-review.html`. It displays an editable planning card, tool findings and, when a compatible host provides the input, the draft's student-facing questions and choices. Teachers can revise source text, declared source origin, question count, topics, formats, marks and difficulty before saving. The student preview hides answers; the teacher editor exposes the expected answer for a selected question. An attached figure is noted; its pixels are not loaded here. Teachers must inspect figures in the portal.

For a saved paper, the teacher can navigate individual questions, edit the question, choices and expected answer, and save through a revision-checked tool. A question can also be regenerated individually through `generate_saved_question`. Both actions clear recorded reviews; neither approves a paper. Findings link to a question where possible. The view cannot edit evidence, marks or figures, and does not display figure pixels. It provides a text-result fallback when the host does not supply tool input or cannot render MCP Apps. Like the tool itself, the view sends a complete draft as tool input; the connected host/model may therefore have access to all of that draft, including teacher-only material. Authentication and authorization remain server responsibilities.

When supported by the host, the widget updates the model context with the currently selected question or unsaved plan choices; it does not add the source passage or expected answer to those context updates. The connected model may already receive the full tool input or output. The user must save plan and question edits explicitly. Regeneration and subsequent server actions remain subject to the original server guardrails.

To rebuild the checked-in self-contained HTML after editing the source or shell:

```sh
npm ci --prefix mcp-ui
node mcp-ui/build.mjs
```

Run these from the teacher-portal directory. Dependency license texts for the embedded SDK are in `licenses/`. Test with real clients in addition to a simulated MCP Apps host; this view has not yet been verified inside ChatGPT or Claude.

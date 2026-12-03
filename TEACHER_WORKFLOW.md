# Teacher-led paper workflow

Enter a source and question counts, review each suggested slot (topics, source excerpt, marks, difficulty and cognitive level), then create and edit the draft. Editing invalidates prior approval. Source excerpts and structural checks do not establish subject accuracy; the teacher must review the final paper.

The portal can be used for manual drafting without a model. Its local AI buttons use the preview-only bridge on `127.0.0.1:8765`; external model routes are disabled unless explicitly enabled. To use local AI, install and run Ollama with an already available local model, set `QGE_LOCAL_MODEL` to its name, and run `python3 -m qge.local_api` from the project root. Open the portal at `http://localhost:3000`. No model is downloaded automatically. Ensure the model runtime is network-isolated if inference must remain offline: a loopback API alone does not guarantee this.

The bridge is for local preview, not production deployment. It validates the browser origin, request size, fixed slot constraints and exact source quotes, but generated content can still be wrong. Local AI availability and a complete live generation journey require separate verification on a machine with a model installed.

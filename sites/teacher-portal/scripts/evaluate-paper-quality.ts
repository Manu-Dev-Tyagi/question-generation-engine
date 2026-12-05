/** Run locally: node --import tsx scripts/evaluate-paper-quality.ts path/to/draft.json */
import { readFileSync } from "node:fs";
import { parsePortalDraft } from "../lib/draft";
import { inspectPaperQuality, plannedTopicCoverage } from "../lib/paper-quality";

const filename = process.argv[2];
if (!filename) {
  console.error("Usage: node --import tsx scripts/evaluate-paper-quality.ts <draft.json>");
  process.exitCode = 1;
} else {
  try {
    const draft = parsePortalDraft(readFileSync(filename, "utf8"));
    const findings = inspectPaperQuality(draft.slots, draft.items);
    console.log(JSON.stringify({plannedTopics: plannedTopicCoverage(draft.slots, draft.items), findings}, null, 2));
  } catch (error) {
    console.error(`Could not inspect draft: ${error instanceof Error ? error.message : "invalid file"}`);
    process.exitCode = 1;
  }
}

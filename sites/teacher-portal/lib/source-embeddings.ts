import { env, pipeline } from "@huggingface/transformers";

export const SOURCE_MODEL = "Xenova/paraphrase-multilingual-MiniLM-L12-v2";
const MAX_TOKENS = 120; // Leave space below the model's 128-token limit.
type EmbedPipeline = Awaited<ReturnType<typeof pipeline<"feature-extraction">>>;
let instance: Promise<EmbedPipeline> | undefined;

async function model(): Promise<EmbedPipeline> {
  if (!instance) {
    env.cacheDir = process.env.SOURCE_EMBEDDING_CACHE_DIR || "/tmp/question-studio-models";
    env.allowRemoteModels = process.env.SOURCE_EMBEDDING_ALLOW_DOWNLOAD === "true";
    if (process.env.SOURCE_EMBEDDING_MODEL_DIR) env.localModelPath = process.env.SOURCE_EMBEDDING_MODEL_DIR;
    instance = pipeline("feature-extraction", SOURCE_MODEL, { dtype: "q8" }).catch(error => {
      instance = undefined;
      throw error;
    });
  }
  try { return await instance; }
  catch { throw new Error("The multilingual embedding model is unavailable. Configure a local model cache or enable model download."); }
}

/** Split on Unicode code points, checking actual tokenizer length so no embedded text is silently truncated. */
export async function splitForEmbedding(text: string): Promise<string[]> {
  const embedder = await model();
  const output: string[] = [];
  function split(input: string): void {
    const part = input.trim();
    if (!part) return;
    const tokens = embedder.tokenizer(part, { truncation: false }).input_ids.dims[1];
    if (tokens <= MAX_TOKENS) { output.push(part); return; }
    const points = Array.from(part);
    if (points.length < 2) throw new Error("Source text cannot be safely tokenized.");
    let midpoint = Math.floor(points.length / 2);
    for (let distance = 0; distance < Math.min(100, midpoint); distance++) {
      const index = midpoint - distance;
      if (/\s/u.test(points[index])) { midpoint = index; break; }
    }
    split(points.slice(0, midpoint).join(""));
    split(points.slice(midpoint).join(""));
  }
  split(text);
  if (!output.length || output.length > 50) throw new Error("This source needs more than 50 passages. Split it into smaller sources.");
  return output;
}

export async function embedSourceTexts(texts: string[]): Promise<number[][]> {
  if (!texts.length || texts.length > 50) throw new Error("Provide between 1 and 50 passages.");
  const embedder = await model();
  const vectors: number[][] = [];
  // Bound peak memory; each input has already been checked against the token limit.
  for (const text of texts) {
    if (embedder.tokenizer(text, {truncation:false}).input_ids.dims[1] > MAX_TOKENS) throw new Error("A passage exceeds the embedding token limit.");
    const result = await embedder(text, {pooling:"mean", normalize:true});
    const vector = Array.from(result.data, Number);
    if (vector.length !== 384 || vector.some(value => !Number.isFinite(value)) || !vector.some(value=>value!==0)) throw new Error("The embedding model returned an invalid vector.");
    vectors.push(vector);
  }
  return vectors;
}

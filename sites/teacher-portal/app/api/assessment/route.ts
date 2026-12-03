import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
import { preparePaper, safePaper, prompts, validateFindings, type ReviewKind } from "../../../lib/assessment";

export async function POST(request: Request) {
  if (!await getChatGPTUser()) return Response.json({error:"Please sign in before requesting a review."},{status:401});
  if (request.headers.get("origin") !== new URL(request.url).origin) return Response.json({error:"Invalid request origin."},{status:403});
  if (!(request.headers.get("content-type") || "").toLowerCase().startsWith("application/json")) return Response.json({error:"Invalid request type."},{status:415});
  let raw: string;
  try { raw = await request.text(); } catch { return Response.json({error:"Invalid request."},{status:400}); }
  if (raw.length > 100000) return Response.json({error:"The draft is too large."},{status:413});
  let kind: ReviewKind, draft;
  try {
    const body = JSON.parse(raw) as {kind?:unknown;paper?:unknown};
    if (!body || !["semantic","quality","marking"].includes(body.kind as string)) throw new Error("Unknown review type.");
    kind = body.kind as ReviewKind;
    draft = preparePaper(body.paper);
  } catch (error) { return Response.json({error:error instanceof Error ? error.message : "Invalid draft."},{status:400}); }
  const config = env as unknown as Record<string,string | undefined>;
  if (config.ENABLE_EXTERNAL_MODEL !== "true") return Response.json({error:"AI review is disabled in free mode."},{status:503});
  const key = config.GEMINI_API_KEY;
  if (!key) return Response.json({error:"Review is not configured yet."},{status:503});
  try {
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent", {
      method:"POST", headers:{"Content-Type":"application/json","x-goog-api-key":key},
      body:JSON.stringify({systemInstruction:{parts:[{text:prompts[kind]}]},contents:[{parts:[{text:JSON.stringify(safePaper(draft))}]}],generationConfig:{responseMimeType:"application/json",maxOutputTokens:2048}}),signal:AbortSignal.timeout(60000)
    });
    if (!response.ok) throw new Error("Model request failed.");
    const result = await response.json() as {candidates?:Array<{finishReason?:string;content?:{parts?:Array<{text?:string;thought?:boolean}>}}>};
    const candidate = result.candidates?.[0];
    if (candidate?.finishReason !== "STOP") throw new Error("Incomplete response.");
    const output = JSON.parse((candidate.content?.parts || []).filter(p=>!p.thought).map(p=>p.text || "").join(""));
    return Response.json({status:"advisory",teacher_review_required:true,kind,findings:validateFindings(kind,output,draft)});
  } catch { return Response.json({error:"The model review failed or returned invalid findings. Please retry."},{status:502}); }
}

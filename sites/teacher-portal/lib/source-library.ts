import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { bearerToken } from "./access-token";
import { embedSourceTexts, SOURCE_MODEL, splitForEmbedding } from "./source-embeddings";

export type SourceProvenance = "teacher_provided" | "web_extracted" | "ai_generated" | "unknown";
export type SourceInput = {title:string; text:string; provenance:SourceProvenance; sourceUrl?:string};
export type SearchInput = {query:string; sourceIds?:string[]; limit?:number};
export type SourceMatch = {sourceId:string; chunkId:string; title:string; content:string; provenance:SourceProvenance; sourceUrl:string|null; pdfPage:number|null; printedPage:string|null; similarity:number};
export type SourceSummary = {sourceId:string; title:string; provenance:SourceProvenance; sourceUrl:string|null; createdAt:string};
const validId = (value:string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
function safeUrl(value:unknown):string|null {
  if(typeof value!=="string" || value.length>2000) return null;
  try {const url=new URL(value);return url.protocol==="https:"&&!url.username&&!url.password ? url.toString() : null;} catch {return null;}
}
function safeProvenance(value:unknown):SourceProvenance {
  return value==="teacher_provided"||value==="web_extracted"||value==="ai_generated" ? value : "unknown";
}

/** Uses the caller's access token, not a service role; database RLS remains authoritative. */
type LibraryDependencies = {split?:typeof splitForEmbedding; embed?:typeof embedSourceTexts; transport?:typeof fetch};
export function createSourceLibrary(authorization:string|null, dependencies:LibraryDependencies = {}) {
  const token=bearerToken(authorization), url=process.env.SUPABASE_URL, key=process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!token || !url || !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) || !key || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) throw new Error("Source library is unavailable.");
  const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{headers:{Authorization:`Bearer ${token}`},fetch:(input,init)=>(dependencies.transport??fetch)(input,{...init,signal:AbortSignal.timeout(30000)})}});
  return {
    async ingest(input:SourceInput):Promise<{sourceId:string;chunkCount:number;modelId:string;reused:boolean}> {
      if (typeof input.title!=="string" || !input.title.trim() || input.title.length>200 || typeof input.text!=="string" || !input.text.trim() || input.text.length>100000 || !["teacher_provided","web_extracted","ai_generated","unknown"].includes(input.provenance)) throw new Error("Provide a title, source text under 100,000 characters and source origin.");
      let sourceUrl:string|null=null;
      if (input.sourceUrl) {
        sourceUrl=safeUrl(input.sourceUrl);
        if(!sourceUrl) throw new Error("Source URL must be a valid HTTPS URL without credentials.");
      }
      // URL is attribution only; this service never fetches it.
      const chunks=await (dependencies.split??splitForEmbedding)(input.text);
      const vectors=await (dependencies.embed??embedSourceTexts)(chunks);
      const canonical=JSON.stringify({text:input.text,sourceUrl,provenance:input.provenance,title:input.title.trim(),model:SOURCE_MODEL});
      const documentHash=createHash("sha256").update(canonical).digest("hex");
      const payload=chunks.map((content,index)=>({content,embedding:vectors[index],pdf_page:null,printed_page:null}));
      const {data,error}=await client.rpc("ingest_source_library",{document_title:input.title.trim(),document_hash:documentHash,parser_version:"mcp-text-v1",embedding_model:SOURCE_MODEL,source_provenance:input.provenance,source_url:sourceUrl,chunks:payload});
      if(error || !data || typeof data.source_id!=="string") throw new Error("Source could not be indexed. Check the database migration and retry.");
      return {sourceId:data.source_id,chunkCount:chunks.length,modelId:SOURCE_MODEL,reused:data.reused===true};
    },
    async list():Promise<SourceSummary[]> {
      const {data,error}=await client.from("source_documents").select("id,title,provenance,source_url,created_at").order("created_at",{ascending:false}).limit(100);
      if(error) throw new Error("Source library is unavailable.");
      return (data??[]).map(row=>({sourceId:row.id,title:row.title,provenance:safeProvenance(row.provenance),sourceUrl:safeUrl(row.source_url),createdAt:row.created_at}));
    },
    async search(input:SearchInput):Promise<{query:string;modelId:string;matches:SourceMatch[]}> {
      if(typeof input.query!=="string" || !input.query.trim() || input.query.length>1000 || (input.limit!==undefined && (!Number.isInteger(input.limit)||input.limit<1||input.limit>20)) || (input.sourceIds!==undefined && (!Array.isArray(input.sourceIds)||!input.sourceIds.length||input.sourceIds.length>20||input.sourceIds.some(id=>typeof id!=="string"||!validId(id))))) throw new Error("Provide a query and valid source selection.");
      const [vector]=await (dependencies.embed??embedSourceTexts)([input.query]);
      const {data,error}=await client.rpc("match_source_library",{query_embedding:vector,embedding_model:SOURCE_MODEL,source_ids:input.sourceIds??null,match_count:input.limit??5});
      if(error) throw new Error("Source search is unavailable. Check the database migration and retry.");
      const matches:SourceMatch[]=(data??[]).map((row:{source_id:string;chunk_id:string;title:string;content:string;provenance:SourceProvenance;source_url:string|null;pdf_page:number|null;printed_page:string|null;similarity:number})=>({sourceId:row.source_id,chunkId:row.chunk_id,title:row.title,content:row.content,provenance:safeProvenance(row.provenance),sourceUrl:safeUrl(row.source_url),pdfPage:row.pdf_page,printedPage:row.printed_page,similarity:row.similarity}));
      return {query:input.query,modelId:SOURCE_MODEL,matches};
    },
  };
}

import { handlePaperRequest } from "../../../../lib/paper-api";
export const dynamic = "force-dynamic";
type Context = {params: Promise<{id: string}>};
export async function GET(request: Request, {params}: Context) { return handlePaperRequest(request,(await params).id); }
export async function PUT(request: Request, {params}: Context) { return handlePaperRequest(request,(await params).id); }

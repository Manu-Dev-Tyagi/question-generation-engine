import { handlePaperRequest } from "../../../lib/paper-api";
export const dynamic = "force-dynamic";
export function GET(request: Request) { return handlePaperRequest(request); }
export function POST(request: Request) { return handlePaperRequest(request); }

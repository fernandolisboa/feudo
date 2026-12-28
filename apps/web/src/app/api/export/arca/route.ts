import { handleArcaSummaryRequest } from "@/modules/privacy";

export async function POST(request: Request): Promise<Response> {
  return handleArcaSummaryRequest(request);
}

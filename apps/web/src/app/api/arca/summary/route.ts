import { handleArcaConnectionRequest } from "@/modules/privacy";

export async function GET(request: Request): Promise<Response> {
  return handleArcaConnectionRequest(request);
}

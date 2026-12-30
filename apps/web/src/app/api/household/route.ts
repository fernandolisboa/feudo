import { handleCurrentHouseholdRequest } from "@/modules/households";

export async function GET(): Promise<Response> {
  return handleCurrentHouseholdRequest();
}

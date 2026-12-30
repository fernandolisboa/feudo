import { z } from "zod";

import type { ActionState } from "@/lib/action-state";

import type { CurrentSession } from "./session";
import { t } from "./strings";

const viewerIdSchema = z.string().trim().min(1).max(128);

// Two people can share a browser. The id the screen was rendered for is only
// compared: who is acting always comes from the session.
export function refuseOtherViewer(
  viewerId: unknown,
  session: Pick<CurrentSession, "userId">,
): ActionState | null {
  const parsed = viewerIdSchema.safeParse(viewerId);
  if (!parsed.success) {
    return { status: "error", message: t.errors.invalidInput };
  }
  if (parsed.data !== session.userId) {
    return { status: "error", message: t.errors.otherViewer };
  }
  return null;
}

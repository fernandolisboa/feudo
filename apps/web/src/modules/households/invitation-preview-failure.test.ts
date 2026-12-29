import { APIError } from "better-auth/api";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/modules/auth", () => ({
  getAuth: () => ({
    api: {
      getInvitation: () => Promise.reject(new APIError("BAD_REQUEST")),
    },
  }),
}));

import { getInvitationPreview } from "./membership";
import type { Database } from "@/platform/db/client";

describe("getInvitationPreview", () => {
  it("reports a failure, not a dead invite, when the used-invite lookup cannot run", async () => {
    const db = {
      select: () => {
        throw new Error("connection lost");
      },
    } as unknown as Database;
    const session = { userId: "user-1", email: "ana@example.com" } as Parameters<
      typeof getInvitationPreview
    >[1];

    await expect(getInvitationPreview("invitation-1", session, db, new Headers())).resolves.toEqual(
      {
        status: "failed",
      },
    );
  });
});

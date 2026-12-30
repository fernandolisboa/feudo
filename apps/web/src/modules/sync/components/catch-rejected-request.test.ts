import { redirect } from "next/navigation";
import { describe, expect, it } from "vitest";

import { initialActionState, type ActionState } from "@/lib/action-state";

import { t } from "../strings";
import { catchRejectedRequest } from "./catch-rejected-request";

function thrownByRedirect(): unknown {
  try {
    redirect("/");
  } catch (error) {
    return error;
  }
}

describe("catchRejectedRequest", () => {
  it("turns a rejected request into an error state", async () => {
    const action = catchRejectedRequest<ActionState>(() =>
      Promise.reject(new TypeError("Failed to fetch")),
    );

    await expect(action(initialActionState, new FormData())).resolves.toEqual({
      status: "error",
      message: t.errors.requestFailed,
    });
  });

  it("lets a redirect through", async () => {
    const redirectError = thrownByRedirect() as Error;
    const action = catchRejectedRequest<ActionState>(() => Promise.reject(redirectError));

    await expect(action(initialActionState, new FormData())).rejects.toBe(redirectError);
  });
});

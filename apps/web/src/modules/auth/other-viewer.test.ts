import { describe, expect, it } from "vitest";

import { refuseOtherViewer } from "./other-viewer";

const session = { userId: "user-1" };

describe("refuseOtherViewer", () => {
  it("lets the person the screen was rendered for through", () => {
    expect(refuseOtherViewer("user-1", session)).toBeNull();
  });

  it("refuses when someone else is signed in now", () => {
    expect(refuseOtherViewer("user-2", session)).toEqual({
      status: "error",
      message: "Outra pessoa entrou neste navegador. Recarregue a página.",
    });
  });

  it.each([undefined, null, "", "  ", 7])("treats %j as invalid input", (viewerId) => {
    expect(refuseOtherViewer(viewerId, session)).toEqual({
      status: "error",
      message: "Confira os dados informados e tente novamente.",
    });
  });
});

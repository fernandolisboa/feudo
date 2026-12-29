// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { t } from "../strings";
import { ActionMessage } from "./action-message";

afterEach(cleanup);

describe("ActionMessage", () => {
  it("links a refused key to the AI settings", () => {
    render(
      <ActionMessage
        state={{ status: "error", message: t.outcomes.keyRejected, settingsLink: true }}
      />,
    );

    expect(screen.getByRole("status").textContent).toBe(t.outcomes.keyRejected);
    expect(screen.getByRole("link", { name: t.outcomes.settingsLink }).getAttribute("href")).toBe(
      "/configuracoes/ia",
    );
  });

  it("shows any other message without a link, and nothing while idle", () => {
    render(<ActionMessage state={{ status: "info", message: t.outcomes.disabled }} />);
    expect(screen.queryByRole("link")).toBeNull();
    cleanup();

    const { container } = render(<ActionMessage state={{ status: "idle" }} />);
    expect(container.innerHTML).toBe("");
  });
});

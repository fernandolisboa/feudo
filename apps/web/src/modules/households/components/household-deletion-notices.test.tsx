// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { HouseholdDeletionNotices } from "./household-deletion-notices";

afterEach(cleanup);

const notice = {
  id: "h-1",
  householdName: "Casa {date} $&",
  ownerName: "Ana {name}",
  restorableUntil: "10/10/2026",
};

describe("HouseholdDeletionNotices", () => {
  it("names the household, the owner and the last day, and offers no action", () => {
    render(<HouseholdDeletionNotices notices={[notice]} />);

    expect(screen.getByText("Casa excluída: Casa {date} $&")).not.toBeNull();
    expect(
      screen.getByText(
        "Ana {name} excluiu esta casa e pode restaurá-la até 10/10/2026; depois disso, ela é apagada de vez. As contas que você conectou continuam suas.",
      ),
    ).not.toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("renders nothing without a deleted household", () => {
    const { container } = render(<HouseholdDeletionNotices notices={[]} />);

    expect(container.textContent).toBe("");
  });
});

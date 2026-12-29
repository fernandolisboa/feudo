// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountTypeFilter } from "@feudo/core";

const updateAccountTypeFilterActionMock = vi.hoisted(() => vi.fn());

vi.mock("../actions", () => ({
  updateAccountTypeFilterAction: updateAccountTypeFilterActionMock,
}));

import { t } from "../strings";
import { AccountTypeFilterPanel, AccountTypeFilterReadOnly } from "./account-type-filter-panel";

const FILTER: AccountTypeFilter = {
  jointInvestment: "optional",
  mei: "optional",
};

beforeEach(() => {
  updateAccountTypeFilterActionMock
    .mockReset()
    .mockResolvedValue({ status: "success", message: t.saved });
});

afterEach(() => {
  cleanup();
});

function meiRow(): HTMLElement {
  return screen.getByText(t.accountTypes.filters.mei.label).closest("li") as HTMLElement;
}

describe("AccountTypeFilterPanel", () => {
  it("offers only the two optional account types, never a choice about the joint account", () => {
    render(<AccountTypeFilterPanel householdId="h-1" filter={FILTER} />);

    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByText(t.accountTypes.types.joint.label)).toBeNull();
  });

  it("saves the whole filter as soon as one row changes, without waiting for a submit", async () => {
    render(<AccountTypeFilterPanel householdId="h-1" filter={FILTER} />);

    fireEvent.click(within(meiRow()).getByRole("button", { name: t.accountTypes.levelRequired }));

    await waitFor(() => {
      expect(updateAccountTypeFilterActionMock).toHaveBeenCalledTimes(1);
    });
    const postedForm = updateAccountTypeFilterActionMock.mock.calls[0]?.[1] as FormData;
    expect([...postedForm.keys()].sort()).toEqual(["householdId", "jointInvestment", "mei"]);
    expect(postedForm.get("householdId")).toBe("h-1");
    expect(postedForm.get("jointInvestment")).toBe("optional");
    expect(postedForm.get("mei")).toBe("required");
  });

  it("shows the server's refusal next to the panel", async () => {
    updateAccountTypeFilterActionMock.mockResolvedValue({
      status: "error",
      message: t.errors.failed,
    });
    render(<AccountTypeFilterPanel householdId="h-1" filter={FILTER} />);

    fireEvent.click(within(meiRow()).getByRole("button", { name: t.accountTypes.levelRequired }));

    expect((await screen.findByRole("alert")).textContent).toBe(t.errors.failed);
  });

  it("reverts to the server's filter after a rejected save, instead of keeping the failed draft", async () => {
    updateAccountTypeFilterActionMock.mockResolvedValueOnce({
      status: "error",
      message: t.errors.failed,
    });
    render(<AccountTypeFilterPanel householdId="h-1" filter={FILTER} />);

    fireEvent.click(within(meiRow()).getByRole("button", { name: t.accountTypes.levelRequired }));
    await screen.findByText(t.errors.failed);

    expect(
      within(meiRow())
        .getByRole("button", { name: t.accountTypes.levelOptional })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });
});

describe("AccountTypeFilterReadOnly", () => {
  it("shows every row's current level without any control to change it", () => {
    render(<AccountTypeFilterReadOnly filter={{ ...FILTER, mei: "required" }} />);

    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(within(meiRow()).getByText(t.accountTypes.levelRequired)).not.toBeNull();
    expect(screen.getByText(t.accountTypes.readOnly)).not.toBeNull();
  });
});

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const calls = vi.hoisted((): string[] => []);
vi.mock("@/platform/pwa/offline-copies", () => ({
  clearOfflineCopies: () => {
    calls.push("clear");
    return Promise.resolve();
  },
}));
vi.mock("../actions", () => ({
  restoreHouseholdAction: (id: string) => {
    calls.push(`restore ${id}`);
    return Promise.resolve({ status: "idle" });
  },
}));

import { PendingHouseholdDeletions } from "./pending-household-deletions";

afterEach(cleanup);

it("erases the offline copies before restoring, since the restore switches households", async () => {
  render(
    <PendingHouseholdDeletions
      households={[{ id: "h-1", name: "Casa da praia", purgeDate: "05/01/2027" }]}
    />,
  );

  fireEvent.click(screen.getByRole("button", { name: "Restaurar" }));

  await waitFor(() => {
    expect(calls).toEqual(["clear", "restore h-1"]);
  });
});

it("says only the owner can restore, not that only the owner sees these", () => {
  render(
    <PendingHouseholdDeletions
      households={[{ id: "h-1", name: "Casa da praia", purgeDate: "05/01/2027" }]}
    />,
  );

  expect(
    screen.getByText(
      "Só você, como responsável, pode restaurar estas casas. Elas voltam como estavam.",
    ),
  ).not.toBeNull();
});

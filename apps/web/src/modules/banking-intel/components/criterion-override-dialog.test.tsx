// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { saveCriterionOverrideAction } = vi.hoisted(() => ({
  saveCriterionOverrideAction: vi.fn(),
}));

vi.mock("../actions", () => ({ saveCriterionOverrideAction }));

import { t } from "../strings";
import { CriterionOverrideDialog } from "./criterion-override-dialog";

const FAILED = { status: "error", message: t.errors.failed };

afterEach(() => {
  cleanup();
  saveCriterionOverrideAction.mockReset();
});

async function open() {
  fireEvent.click(screen.getByRole("button", { name: t.detail.correct }));
  await screen.findByRole("dialog");
}

async function submit(note: string) {
  render(
    <CriterionOverrideDialog
      householdId="h-1"
      institutionId="nubank"
      bankName="Nubank"
      criterion="fees"
      seenReviewedAt="2026-10-01"
      criterionLabel="Tarifas"
      triggerLabel={t.detail.correct}
      defaults={{ score: null, note: "", sourceUrl: "" }}
    />,
  );
  await open();
  fireEvent.change(screen.getByLabelText(t.override.score), { target: { value: "40" } });
  fireEvent.change(screen.getByLabelText(t.override.note), { target: { value: note } });
  fireEvent.click(screen.getByRole("button", { name: t.override.submit }));
}

const noteValue = () => screen.getByLabelText<HTMLTextAreaElement>(t.override.note).value;
const cancelButton = () =>
  screen.getByRole<HTMLButtonElement>("button", { name: t.override.cancel });

describe("CriterionOverrideDialog", () => {
  it("keeps what was typed after an error, and sends every field", async () => {
    saveCriterionOverrideAction.mockResolvedValue(FAILED);

    await submit("A tarifa subiu.");
    await screen.findByRole("alert");

    expect(noteValue()).toBe("A tarifa subiu.");
    const data: unknown = saveCriterionOverrideAction.mock.calls[0]?.[1];
    if (!(data instanceof FormData)) throw new Error("no form data");
    expect(Object.fromEntries(data)).toEqual({
      householdId: "h-1",
      institutionId: "nubank",
      criterion: "fees",
      seenReviewedAt: "2026-10-01",
      score: "40",
      note: "A tarifa subiu.",
      sourceUrl: "",
    });
  });

  it("reopens clean after an error", async () => {
    saveCriterionOverrideAction.mockResolvedValue(FAILED);
    await submit("A tarifa subiu.");
    await screen.findByRole("alert");
    await waitFor(() => {
      expect(cancelButton().disabled).toBe(false);
    });

    fireEvent.click(cancelButton());
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    await open();

    expect(screen.queryByRole("alert")).toBeNull();
    expect(noteValue()).toBe("");
  });

  it("stays open while saving, and shows the error", async () => {
    let finish: (state: unknown) => void = () => undefined;
    saveCriterionOverrideAction.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await submit("A tarifa subiu.");
    await waitFor(() => {
      expect(cancelButton().disabled).toBe(true);
    });

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("dialog")).not.toBeNull();

    await act(() => {
      finish(FAILED);
      return Promise.resolve();
    });
    expect(screen.getByRole("alert").textContent).toBe(t.errors.failed);
  });

  it("closes once the correction is saved", async () => {
    saveCriterionOverrideAction.mockResolvedValue({ status: "success", message: "ok" });

    await submit("A tarifa subiu.");

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });
});

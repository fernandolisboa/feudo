// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const updateReserveMultipleActionMock = vi.hoisted(() => vi.fn());

vi.mock("../actions", () => ({ updateReserveMultipleAction: updateReserveMultipleActionMock }));

import { t } from "../strings";
import { ReserveMultipleSelect } from "./reserve-multiple-select";

afterEach(() => {
  cleanup();
});

describe("ReserveMultipleSelect", () => {
  it("announces why the change was refused", async () => {
    updateReserveMultipleActionMock.mockResolvedValue({ status: "error", message: "Não deu." });
    render(<ReserveMultipleSelect householdId="h-1" multiple={6} />);

    fireEvent.click(screen.getByRole("combobox", { name: t.multipleSelect.label }));
    const option = await screen.findByRole("option", { name: "9 meses" });
    fireEvent.pointerDown(option, { pointerType: "mouse" });
    fireEvent.click(option);

    expect((await screen.findByRole("alert")).textContent).toBe("Não deu.");
  });
});

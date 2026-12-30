// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const disconnectMock = vi.hoisted(() => vi.fn());

vi.mock("../actions", () => ({ disconnectAppAction: disconnectMock }));

import { t } from "../strings";
import { ArcaConnectionSection } from "./arca-connection-section";

const connection = {
  appName: "Arca",
  householdName: "Casa",
  scopeLabels: ["Investimentos", "Renda média mensal"],
  connectedOn: "28/12/2026",
  validUntil: "28/12/2027",
  lastRead: null,
};

beforeEach(() => {
  disconnectMock.mockReset().mockResolvedValue({ status: "success", message: "{app} saiu." });
});

afterEach(cleanup);

async function confirmDisconnect() {
  fireEvent.click(screen.getByRole("button", { name: t.arcaConnection.disconnect }));
  await act(() => {
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: t.arcaConnection.dialog.confirm,
      }),
    );
    return Promise.resolve();
  });
}

describe("ArcaConnectionSection", () => {
  it("says where a connection starts when there is none", () => {
    const { container } = render(<ArcaConnectionSection connection={null} />);

    expect(container.textContent).toBe(t.arcaConnection.notConnected);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows what the app may read, since when and until when", () => {
    const { container } = render(<ArcaConnectionSection connection={connection} />);

    for (const text of ["Casa", "Investimentos, Renda média mensal", "28/12/2026", "28/12/2027"]) {
      expect(container.textContent).toContain(text);
    }
    expect(container.textContent).toContain(t.arcaConnection.neverRead);
  });

  it("disconnects after a confirmation and says so", async () => {
    const { rerender, container } = render(<ArcaConnectionSection connection={connection} />);

    await confirmDisconnect();
    rerender(<ArcaConnectionSection connection={null} />);

    expect(disconnectMock).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain("Arca saiu.");
    expect(document.activeElement).toBe(screen.getByRole("status"));
  });

  it("forgets a failure when the confirmation is closed", async () => {
    disconnectMock.mockResolvedValue({ status: "error", message: t.arcaConnection.failed });
    render(<ArcaConnectionSection connection={connection} />);

    await confirmDisconnect();
    fireEvent.click(screen.getByRole("button", { name: t.arcaConnection.dialog.cancel }));
    fireEvent.click(screen.getByRole("button", { name: t.arcaConnection.disconnect }));

    expect(within(screen.getByRole("dialog")).queryByRole("alert")).toBeNull();
  });

  it("takes no room in its compact form when nothing is connected", () => {
    const { container } = render(<ArcaConnectionSection connection={null} compact />);

    expect(container.textContent).toBe("");
  });

  it("keeps the confirmation on screen in its compact form after disconnecting", async () => {
    const { rerender, container } = render(
      <ArcaConnectionSection connection={connection} compact />,
    );
    expect(screen.getByRole("heading").textContent).toBe(t.arcaConnection.sectionTitle);

    await confirmDisconnect();
    rerender(<ArcaConnectionSection connection={null} compact />);

    expect(container.textContent).toContain("Arca saiu.");
    expect(container.textContent).not.toContain(t.arcaConnection.notConnected);
  });

  it("shows a failure inside the confirmation", async () => {
    disconnectMock.mockResolvedValue({ status: "error", message: t.arcaConnection.failed });
    render(<ArcaConnectionSection connection={connection} />);

    await confirmDisconnect();

    expect(within(screen.getByRole("dialog")).getByRole("alert").textContent).toBe(
      t.arcaConnection.failed,
    );
  });

  it("stays open while disconnecting, and shows the failure", async () => {
    const answer = Promise.withResolvers<{ status: "error"; message: string }>();
    disconnectMock.mockReturnValue(answer.promise);
    render(<ArcaConnectionSection connection={connection} />);
    await confirmDisconnect();
    const dialog = screen.getByRole("dialog");

    expect(
      within(dialog).getByRole<HTMLButtonElement>("button", {
        name: t.arcaConnection.dialog.cancel,
      }).disabled,
    ).toBe(true);
    expect(within(dialog).getByRole<HTMLButtonElement>("button", { name: "Fechar" }).disabled).toBe(
      true,
    );
    fireEvent.keyDown(dialog, { key: "Escape" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("dialog")).not.toBeNull();

    await act(async () => {
      answer.resolve({ status: "error", message: t.arcaConnection.failed });
      await answer.promise;
    });
    expect(within(screen.getByRole("dialog")).getByRole("alert").textContent).toBe(
      t.arcaConnection.failed,
    );
  });
});

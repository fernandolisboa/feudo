// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const signOutActionMock = vi.hoisted(() => vi.fn());
const clearOfflineCopiesMock = vi.hoisted(() => vi.fn(() => Promise.resolve()));
const forgetThisDeviceMock = vi.hoisted(() => vi.fn(() => Promise.resolve()));

vi.mock("../actions", () => ({ signOutAction: signOutActionMock }));
vi.mock("@/platform/pwa/offline-copies", () => ({ clearOfflineCopies: clearOfflineCopiesMock }));
vi.mock("@/platform/pwa/push-device", () => ({ forgetThisDevice: forgetThisDeviceMock }));

import { t } from "../strings";
import { SwitchAccountButton } from "./switch-account-button";

const next = "/api/auth/oauth2/authorize?response_type=code&client_id=arca-preview";

beforeEach(() => {
  signOutActionMock.mockReset().mockResolvedValue({ status: "error", message: "falhou" });
});

afterEach(cleanup);

describe("SwitchAccountButton", () => {
  it("signs out of this browser, comes back to the same place and reports a failure", async () => {
    render(<SwitchAccountButton next={next} />);

    await act(() => {
      fireEvent.click(screen.getByRole("button", { name: t.userMenu.switchAccount }));
      return Promise.resolve();
    });

    expect(clearOfflineCopiesMock).toHaveBeenCalledOnce();
    expect(forgetThisDeviceMock).toHaveBeenCalledOnce();
    expect(signOutActionMock).toHaveBeenCalledWith(next);
    expect(screen.getByRole("alert").textContent).toBe("falhou");
  });
});

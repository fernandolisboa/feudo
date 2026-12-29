// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { StatTile } from "./stat-tile";

afterEach(() => {
  cleanup();
});

describe("StatTile", () => {
  const value = "R$\u00a0123.456,78";

  it("sizes the value by the tile's own width, whatever grid holds it", () => {
    const { container } = render(<StatTile label="Renda" value={value} meta={null} />);

    expect(container.firstElementChild?.classList).toContain("@container");
    expect(screen.getByText("123.456,78", { exact: false }).className).toContain("cqi");
  });

  it("wraps a large amount after the currency rather than clipping it", () => {
    render(<StatTile label="Renda" value={value} meta={null} />);

    const amount = screen.getByText("123.456,78", { exact: false });
    expect(amount.textContent).toBe("R$ 123.456,78");
    expect(amount.className).toContain("wrap-anywhere");
  });
});

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { PhoneDisclosure } from "./phone-disclosure";

afterEach(cleanup);

describe("PhoneDisclosure", () => {
  it("keeps the content collapsed on phones until asked, and only there", () => {
    render(
      <PhoneDisclosure label="Ver" subject="Banco X">
        <p>detalhe</p>
      </PhoneDisclosure>,
    );
    const trigger = screen.getByRole("button", { name: "Ver: Banco X" });
    const content = screen.getByText("detalhe").parentElement;

    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(content?.className).toContain("max-md:data-closed:hidden");
    expect(content?.hasAttribute("hidden")).toBe(false);
    expect(content?.hasAttribute("data-closed")).toBe(true);

    fireEvent.click(trigger);

    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(content?.hasAttribute("data-closed")).toBe(false);
  });
});

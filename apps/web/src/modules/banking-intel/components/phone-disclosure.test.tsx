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
    const content = document.getElementById(trigger.getAttribute("aria-controls") ?? "");

    expect(content?.textContent).toBe("detalhe");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(content?.className).toContain("max-md:hidden");

    fireEvent.click(trigger);

    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(content?.className).not.toContain("max-md:hidden");
  });
});

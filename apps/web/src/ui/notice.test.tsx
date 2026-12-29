// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Notice } from "./notice";

afterEach(cleanup);

describe("Notice on a phone", () => {
  it("keeps the icon beside the text and puts the action under the text", () => {
    render(<Notice action={<button type="button">Ver</button>}>Aviso</Notice>);

    const notice = screen.getByRole("status");
    expect(notice.className.split(" ")).toContain("grid-cols-[auto_minmax(0,1fr)]");
    expect(notice.className.split(" ")).not.toContain("flex-col");
    const wrapper = screen.getByRole("button", { name: "Ver" }).parentElement;
    expect(wrapper?.className).toBe("col-start-2 sm:contents");
  });

  it("renders no action wrapper without an action", () => {
    render(<Notice>Aviso</Notice>);

    expect(screen.getByRole("status").children).toHaveLength(2);
  });
});

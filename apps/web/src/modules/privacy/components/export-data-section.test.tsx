// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { ROUTES } from "@/lib/routes";

import { t } from "../strings";
import { ExportDataSection } from "./export-data-section";

afterEach(() => {
  cleanup();
});

describe("ExportDataSection", () => {
  it("points at this screen on Privacidade, where the accesses are listed", () => {
    const { container } = render(<ExportDataSection limitReached={false} from={ROUTES.privacy} />);

    expect(container.textContent).toContain(t.exportData.recordedHere);
    expect(container.textContent).not.toContain(t.exportData.recordedInSettings);
  });

  it("says where to find the accesses on the terms screen", () => {
    const { container } = render(<ExportDataSection limitReached={false} from="/aceitar-termos" />);

    expect(container.textContent).toContain(t.exportData.recordedInSettings);
    expect(container.textContent).not.toContain(t.exportData.recordedHere);
  });
});

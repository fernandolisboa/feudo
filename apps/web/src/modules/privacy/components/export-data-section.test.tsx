// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { ROUTES } from "@/lib/routes";
import { PRIVACY_POLICY_ROUTE } from "@/modules/auth";

import { ExportDataSection } from "./export-data-section";

afterEach(() => {
  cleanup();
});

const COPY =
  "Um arquivo JSON com seu cadastro, suas casas, conexões, contas, transações e acessos. Sem dados de outros membros, credenciais do Meu Pluggy ou CPF. Até 3 downloads a cada 24 horas. Política de privacidade";

describe("ExportDataSection", () => {
  it.each([ROUTES.privacy, "/aceitar-termos" as const])(
    "says in one short paragraph what goes in the file, on %s",
    (from) => {
      const { container } = render(<ExportDataSection limitReached={false} from={from} />);

      expect(container.querySelector("p")?.textContent).toBe(COPY);
      expect(container.querySelector("p a")?.getAttribute("href")).toBe(PRIVACY_POLICY_ROUTE);
    },
  );
});

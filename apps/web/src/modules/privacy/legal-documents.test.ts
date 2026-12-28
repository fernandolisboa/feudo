import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import { TERMS_VERSION } from "@/modules/auth";

import {
  LEGAL_CONTACT_EMAIL,
  LEGAL_CONTROLLER,
  legal,
  type LegalBlock,
  type LegalDocument,
} from "./legal-documents";

function documentText(document: LegalDocument): string {
  const blocks: LegalBlock[] = document.sections.flatMap((section) => [...section.blocks]);
  return [document.intro, ...blocks.flat()].join("\n");
}

const policy = documentText(legal.privacy);
const terms = documentText(legal.terms);

describe("privacy policy", () => {
  it.each(["Pluggy", "Anthropic", "Vercel", "Neon", "Resend"])(
    "names %s, a third party that receives personal data (ADR-0008)",
    (processor) => {
      expect(policy).toContain(processor);
    },
  );

  it("states the retention rules the code enforces", () => {
    expect(policy).toContain("Registro de acesso: 12 meses");
    expect(policy).toContain("7 dias");
    expect(policy).toContain("24 horas");
  });

  it("lists the household figures the bank choice sends to Anthropic", () => {
    expect(policy).toContain("médias de renda e de gasto no cartão");
    expect(policy).toContain("saldo guardado, investido e em conta corrente");
    expect(policy).toContain("quanto cada um custaria para a casa");
  });

  it("says how many exports a user can download per day", () => {
    expect(policy).toContain("até 3 downloads a cada 24 horas");
  });

  it("says what the summary for Arca holds, who it goes to and its daily limit", () => {
    expect(policy).toContain("Resumo para o Arca");
    expect(policy).toContain("a média mensal da sua renda por tipo");
    expect(policy).toContain("Não leva transações, descrições, CPF, CNPJ");
    expect(policy).toContain("O Feudo não envia esse arquivo a ninguém");
    expect(policy).toContain("até 10 downloads a cada 24 horas");
    expect(policy).toContain("baixou seus dados ou o resumo para o Arca");
  });

  it("says what the connection with Arca sends, for how long and how to end it", () => {
    expect(policy).toContain("Conexão com o Arca");
    expect(policy).toContain("O que você não marcar não é enviado");
    expect(policy).toContain("nomes dos bancos e das contas");
    expect(policy).toContain("Dura até 12 meses");
    expect(policy).toContain("até 24 vezes a cada 24 horas");
    expect(policy).toContain("cada vez que o Arca leu o resumo");
    expect(policy).toContain("não apaga o que o Arca já leu");
  });

  it("identifies the controller and a contact channel", () => {
    expect(policy).toContain("{controller}");
    expect(policy).toContain("{contact}");
  });
});

describe("terms of use", () => {
  it("says the bank choice is AI text the household decides on", () => {
    expect(terms).toContain("a indicação do banco para a conta conjunta também");
    expect(terms).toContain("quem decide é a casa");
  });

  it("states the analyst reading is not investment advice", () => {
    expect(terms).toContain("Não é recomendação, consultoria nem análise de valores mobiliários");
  });

  it("describes the 7-day grace of account and household deletion", () => {
    expect(terms).toContain("Por 7 dias, você pode cancelar entrando de novo");
    expect(terms).toContain("pode ser restaurada pelo responsável por 7 dias");
  });
});

describe("placeholders", () => {
  it("uses only {controller} and {contact}", () => {
    const placeholders = `${policy}\n${terms}`.match(/\{[a-z]+\}/g) ?? [];
    expect(new Set(placeholders)).toEqual(new Set(["{controller}", "{contact}"]));
  });
});

describe("versioning", () => {
  // Every person already registered accepted the text pinned here. Changing a
  // word of it without a new TERMS_VERSION would hold them to text they never
  // saw, so a text change must bump the version and then update this pin.
  it("pins the shipped text to TERMS_VERSION", () => {
    const shipped = JSON.stringify([
      LEGAL_CONTROLLER,
      LEGAL_CONTACT_EMAIL,
      legal.terms,
      legal.privacy,
    ]);
    const digest = createHash("sha256").update(shipped).digest("hex");

    expect({ version: TERMS_VERSION, digest }).toEqual({
      version: "2026-12-28.4",
      digest: "26f42299a02ee2ad1392f48ef91f379955f3462aa62b0abdbf97cdd9154b9725",
    });
  });
});

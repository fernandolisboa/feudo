import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { INSTITUTIONS } from "./institutions";
import { institutionsNamedIn } from "./mentions";

describe("institutionsNamedIn", () => {
  it.each([
    ["O Itaú cobra menos.", ["itau"]],
    ["Abram no Inter.", ["inter"]],
    ["O Banco Inter rende.", ["inter"]],
    ["O Banco do Brasil e o BB são o mesmo.", ["banco-do-brasil"]],
    ["O C6 Bank e o C6.", ["c6"]],
    ["O BTG Pactual ou só BTG.", ["btg"]],
    ["A Caixa, a XP e o Itau.", ["caixa", "xp", "itau"]],
    ["Mercado Pago, PicPay, Nubank, Sicoob, Santander, Bradesco.", null],
  ])("finds the institutions named in %s", (text, expected) => {
    expect(institutionsNamedIn(text)).toEqual(
      expected ?? ["mercado-pago", "picpay", "nubank", "sicoob", "santander", "bradesco"],
    );
  });

  it.each([
    "Usem a internet e o caixa eletrônico.",
    "O inter e o itaú em minúsculas não contam.",
    "Interessante, Interno, XPTO, ABBA e BBB.",
    "Caixa eletrônico perto de casa.",
    "Caixa 24 horas na esquina.",
    "Saquem no Caixa 24h.",
    "Um arranjo Inter-bancário.",
    "Itaúsa não é o banco.",
  ])("finds nothing in %s", (text) => {
    expect(institutionsNamedIn(text)).toEqual([]);
  });

  it("finds a name written with decomposed accents", () => {
    expect(institutionsNamedIn("O Itaú".normalize("NFD"))).toEqual(["itau"]);
  });

  it("finds every listed institution between any punctuation, once", () => {
    const punctuation = fc.constantFrom(" ", ". ", ", ", "(", ")", "; ", "\n");
    fc.assert(
      fc.property(
        fc.constantFrom(...INSTITUTIONS),
        punctuation,
        punctuation,
        (institution, before, after) => {
          const text = `a${before}${institution.name}${after}b ${institution.name}`;
          expect(institutionsNamedIn(text)).toEqual([institution.id]);
        },
      ),
    );
  });
});

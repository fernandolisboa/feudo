import { describe, expect, it } from "vitest";
import { categorize, type CategorizableTransaction } from "./categorize";
import { PRODUCT_DEFAULT_RULES } from "./default-rules";
import { normalizeDescription, matchesPattern } from "./description";
import { isProductSubcategoryId, type ProductSubcategoryId } from "./taxonomy";

function debit(description: string): CategorizableTransaction {
  return {
    description,
    type: "debit",
    amountCentavos: -1000,
    currency: "BRL",
    providerCategory: null,
    manual: null,
  };
}

describe("PRODUCT_DEFAULT_RULES", () => {
  it("has an already-normalized pattern for every rule", () => {
    for (const rule of PRODUCT_DEFAULT_RULES) {
      expect(normalizeDescription(rule.pattern), rule.pattern).toBe(rule.pattern);
    }
  });

  it("targets a valid product subcategory for every rule", () => {
    for (const rule of PRODUCT_DEFAULT_RULES) {
      expect(isProductSubcategoryId(rule.subcategoryId), rule.subcategoryId).toBe(true);
    }
  });

  it("matches a realistic Brazilian statement description for UBER EATS before the plain UBER rule", () => {
    const description = normalizeDescription("UBER EATS PENDING");
    const matching = PRODUCT_DEFAULT_RULES.filter((rule) =>
      matchesPattern(description, rule.pattern),
    );
    expect(matching.map((rule) => rule.subcategoryId)).toEqual(
      expect.arrayContaining(["food.delivery", "transport.ride-hailing"]),
    );
    const mostSpecific = matching.reduce((longest, rule) =>
      rule.pattern.split(" ").length > longest.pattern.split(" ").length ? rule : longest,
    );
    expect(mostSpecific.subcategoryId).toBe("food.delivery");
  });

  it("matches PAGAMENTO FATURA CARTAO to the card-bill subcategory with debit direction", () => {
    const description = normalizeDescription("PAGAMENTO FATURA CARTAO");
    const rule = PRODUCT_DEFAULT_RULES.find((candidate) =>
      matchesPattern(description, candidate.pattern),
    );
    expect(rule?.subcategoryId).toBe("transfers.card-bill");
    expect(rule?.direction).toBe("debit");
  });
});

describe("PRODUCT_DEFAULT_RULES, additions", () => {
  const CASES: [description: string, subcategoryId: ProductSubcategoryId][] = [
    ["Transferência enviada pelo Pix|99 FOOD LTDA.", "food.delivery"],
    ["AMAZON PRIME MEMBERSHIP", "bills.subscriptions"],
    ["AMAZONPRIMEBR SAO PAULO", "bills.subscriptions"],
    ["MELIMAIS ASSINATURA", "bills.subscriptions"],
    ["APPLE COM BILL ITUNES", "bills.subscriptions"],
    ["OPENAI CHATGPT PLUS", "bills.subscriptions"],
    ["ANTHROPIC CLAUDE PRO", "bills.subscriptions"],
    ["CLAUDE AI SUBSCRIPTION", "bills.subscriptions"],
    ["GOOGLE ONE STORAGE", "bills.subscriptions"],
    ["DISNEY PLUS STREAMING", "bills.subscriptions"],
    ["HBO MAX STREAMING", "bills.subscriptions"],
    ["GLOBOPLAY ASSINATURA", "bills.subscriptions"],
    ["PARAMOUNTPLUS STREAMING", "bills.subscriptions"],
    ["YOUTUBE PREMIUM ASSINATURA", "bills.subscriptions"],

    ["DROGASIL FILIAL 123", "health.pharmacy"],
    ["DROGARIA SAO PAULO", "health.pharmacy"],
    ["DROGARIAS PACHECO", "health.pharmacy"],
    ["DROGA RAIA FARMACIA", "health.pharmacy"],
    ["RAIADROGASILSA COMPRA", "health.pharmacy"],
    ["PAGUE MENOS FARMACIA", "health.pharmacy"],
    ["FARMACIA SAO JOAO", "health.pharmacy"],

    ["IFD SOME RESTAURANT", "food.delivery"],
    ["99FOOD PEDIDO", "food.delivery"],
    ["RAPPI PEDIDO", "food.delivery"],
    ["ZE DELIVERY BEBIDAS", "food.delivery"],

    ["AMAZON COMPRA ONLINE", "shopping.online"],
    ["AMAZONMKTPLC SOMESELLER", "shopping.online"],
    ["MERCADOLIVRE COMPRA", "shopping.online"],
    ["MERCADO LIVRE COMPRA", "shopping.online"],
    ["SHOPEE COMPRA", "shopping.online"],
    ["SHEIN COMPRA", "shopping.online"],
    ["ALIEXPRESS COMPRA", "shopping.online"],

    ["SEPHORA LOJA", "health.personal-care"],
    ["EPOCA COSMETICOS COMPRA", "health.personal-care"],
    ["OBOTICARIO LOJA", "health.personal-care"],
    ["O BOTICARIO LOJA", "health.personal-care"],

    ["PRIVALIA COMPRA", "shopping.clothing"],
    ["LOJAS RENNER COMPRA", "shopping.clothing"],
    ["RIACHUELO COMPRA", "shopping.clothing"],

    ["AIRBNB RESERVA", "leisure.travel"],
    ["SMILES RESGATE", "leisure.travel"],
    ["POUSADA DO VALE", "leisure.travel"],
    ["HOTEL CENTRAL", "leisure.travel"],
    ["LATAM PASSAGEM", "leisure.travel"],
    ["BOOKING COM RESERVA", "leisure.travel"],
    ["DECOLAR COM PASSAGEM", "leisure.travel"],

    ["STEAM GAMES PURCHASE", "leisure.gaming"],
    ["STEAMGAMES COM COMPRA", "leisure.gaming"],
    ["NINTENDO LOJA", "leisure.gaming"],
    ["NINTENDOESHOP COMPRA", "leisure.gaming"],
    ["NINTENDOESHOPBR COMPRA", "leisure.gaming"],
    ["NUUVEM COMPRA", "leisure.gaming"],
    ["PLAYSTATION STORE", "leisure.gaming"],
    ["XBOX LIVE GOLD", "leisure.gaming"],

    ["PAGAMENTO EFETUADO DETRAN EXEMPLO", "transport.vehicle-taxes"],

    ["POSTO IPIRANGA", "transport.fuel"],
    ["AUTO POSTO BRASIL", "transport.fuel"],

    ["SEM PARAR MENSALIDADE", "transport.parking-tolls"],
    ["CONECTCAR MENSALIDADE", "transport.parking-tolls"],
    ["VELOE MENSALIDADE", "transport.parking-tolls"],
    ["ESTAPAR ESTACIONAMENTO", "transport.parking-tolls"],

    ["NEOENERGIA DISTRIBUIDORA", "housing.utilities"],
    ["CAESB CONTA DE AGUA", "housing.utilities"],
    ["ENEL DISTRIBUICAO", "housing.utilities"],
    ["SABESP CONTA", "housing.utilities"],
    ["CEMIG DISTRIBUICAO", "housing.utilities"],
    ["COPEL DISTRIBUICAO", "housing.utilities"],
    ["CPFL ENERGIA", "housing.utilities"],
    ["COMGAS CONTA", "housing.utilities"],
    ["ULTRAGAZ ENTREGA", "housing.utilities"],
    ["SUPERGASBRAS ENTREGA", "housing.utilities"],
    ["COPAGAZ ENTREGA", "housing.utilities"],
    ["LIQUIGAS ENTREGA", "housing.utilities"],

    ["AMIL PLANO DE SAUDE", "health.insurance"],
    ["UNIMED MENSALIDADE", "health.insurance"],
    ["HAPVIDA MENSALIDADE", "health.insurance"],
    ["BRADESCO SAUDE MENSALIDADE", "health.insurance"],
    ["SULAMERICA SAUDE MENSALIDADE", "health.insurance"],

    ["SUPERMERCADO BOM PRECO", "food.groceries"],
    ["SUPERMERCADOS UNIDOS", "food.groceries"],
    ["ATACADAO COMPRA", "food.groceries"],
    ["ASSAI ATACADISTA", "food.groceries"],
    ["CARREFOUR COMPRA", "food.groceries"],
    ["PAO DE ACUCAR COMPRA", "food.groceries"],
    ["HORTIFRUTI DA ESQUINA", "food.groceries"],
    ["SACOLAO DO BAIRRO", "food.groceries"],

    ["Pagamento de fatura", "transfers.card-bill"],
    ["PAGAMENTO DA FATURA", "transfers.card-bill"],
    ["PAGAMENTO CARTAO DE CREDITO", "transfers.card-bill"],
    ["FATURA CARTAO EXEMPLO", "transfers.card-bill"],
    ["FATURA PICPAY CARD", "transfers.card-bill"],
    ["Dinheiro reservado", "investments.movements"],
    ["COFRINHO VIAGEM", "investments.movements"],
    ["DARF EXEMPLO", "financial.taxes"],
    ["SEFAZ EXEMPLO", "financial.taxes"],
    ["RECEITA FEDERAL", "financial.taxes"],
    ["RECEITA FED", "financial.taxes"],
    ["COND DO EDIFICIO EXEMPLO", "housing.condo"],
    ["EXEMPLO IMOBILIARIA", "housing.rent"],
    ["EXEMPLO NEGOCIOS IMOBILIARIOS", "housing.rent"],
    ["CONSIGAZ", "housing.utilities"],
    ["COMPANHIA DE SANEAMENTO EXEMPLO", "housing.utilities"],
    ["TIM S A", "bills.telecom"],
    ["CLARO S A", "bills.telecom"],
    ["EXEMPLO TELECOMUNICACOES", "bills.telecom"],
    ["APPLECOMBILL", "bills.subscriptions"],
    ["GITHUB, INC.       5.0000.CIDADE EXEM FL", "bills.subscriptions"],
    ["GOOGLE CLOUD", "bills.subscriptions"],
    ["GOOGLE YOUTUB", "bills.subscriptions"],
    ["VERCEL INC", "bills.subscriptions"],
    ["ELEVENLABS.IO", "bills.subscriptions"],
    ["ALLPARK", "transport.parking-tolls"],
    ["EXEMPLO ESTACIONAMENTOS", "transport.parking-tolls"],
    ["EXEMPLO COMBUSTIVEIS", "transport.fuel"],
    ["UBERRIDES", "transport.ride-hailing"],
    ["BARBEARIA EXEMPLO", "health.personal-care"],
    ["SALAO EXEMPLO", "health.personal-care"],
    ["CLINICA EXEMPLO", "health.doctors"],
    ["OTICAS EXEMPLO", "health.doctors"],
    ["CLINICA ODONTOLOGIA EXEMPLO", "health.dentist"],
    ["CLINICA VETERINARIA EXEMPLO", "shopping.pets"],
    ["HOSPITAL VETERINARIO EXEMPLO", "shopping.pets"],
    ["CLINICA ODONTOLOGICA EXEMPLO", "health.dentist"],
    ["CENTRO ODONTOLOGICO EXEMPLO", "health.dentist"],
    ["HOSPITAL E SERVICOS ODONTOLOGICOS", "health.dentist"],
    ["CASA DE PAES EXEMPLO", "food.groceries"],
    ["EXEMPLO PAES E DOCES", "food.groceries"],
    ["EXEMPLO PAES E DELICIAS", "food.groceries"],
    ["EXEMPLO PET SHOP", "shopping.pets"],
    ["COBASI", "shopping.pets"],
    ["OUTBACK EXEMPLO", "food.restaurants"],
    ["COCO BAMBU", "food.restaurants"],
    ["EXEMPLO HAMBURGUERIA", "food.restaurants"],
    ["PADARIA E CONFEITARIA EXEMPLO", "food.groceries"],
    ["ACOUGUE EXEMPLO", "food.groceries"],
    ["BIG BOX", "food.groceries"],
    ["SHPP BRASIL", "shopping.online"],
    ["MAGALUPAY", "shopping.online"],
    ["DAFITI", "shopping.clothing"],
    ["EXEMPLO MOVEIS", "shopping.home"],
    ["LEROY MERLIN", "shopping.home"],
    ["KABUM", "shopping.electronics"],
    ["FAST SHOP", "shopping.electronics"],
    ["EXEMPLO FLORICULTURA", "other.gifts"],
    ["IFD*OUTBACK EXEMPLO", "food.delivery"],
    ["IFOOD *PADARIA EXEMPLO", "food.delivery"],
  ];

  it.each(CASES)("categorizes %s as %s", (description, subcategoryId) => {
    const result = categorize(debit(description), []);
    expect(result?.subcategory).toEqual({ type: "product", id: subcategoryId });
  });

  it.each([
    ["Dinheiro retirado", "investments.movements"],
    ["RESGATE NA CARTEIRA", "investments.movements"],
    ["CAIXINHA EXEMPLO", "investments.movements"],
    ["RESGATE RDB", "investments.movements"],
    ["APLICACAO RDB", "investments.movements"],
    ["RECEITA FEDERAL RESTITUICAO", "income.other"],
  ] satisfies [description: string, subcategoryId: ProductSubcategoryId][])(
    "categorizes money coming in from %s as %s",
    (description, subcategoryId) => {
      const result = categorize(
        { ...debit(description), type: "credit", amountCentavos: 1000 },
        [],
      );
      expect(result?.subcategory).toEqual({ type: "product", id: subcategoryId });
    },
  );

  it("does not read a surname as a bakery", () => {
    expect(categorize(debit("Pix enviado JOAO PAES"), [])).toBeNull();
  });

  it("keeps IOF winning over a merchant name in 'IOF DE <merchant>'", () => {
    const result = categorize(debit("IOF DE ANTHROPIC"), []);
    expect(result?.subcategory).toEqual({ type: "product", id: "financial.taxes" });
  });

  it("keeps the PAGAMENTO FATURA family winning over a merchant name on the same statement line", () => {
    const result = categorize(debit("PAGAMENTO FATURA CARTAO ANTHROPIC"), []);
    expect(result?.subcategory).toEqual({ type: "product", id: "transfers.card-bill" });
  });

  it("keeps UBER EATS winning over the plain UBER rule", () => {
    const result = categorize(debit("UBER EATS PENDING"), []);
    expect(result?.subcategory).toEqual({ type: "product", id: "food.delivery" });
  });

  it("keeps pharmacy rules winning over a delivery rule on the same statement line", () => {
    const result = categorize(debit("RAPPI FARMACIA SP"), []);
    expect(result?.subcategory).toEqual({ type: "product", id: "health.pharmacy" });
  });

  it.each([
    ["IFOOD FARMACIA X", "health.pharmacy"],
    ["UBER EATS DROGARIA X", "health.pharmacy"],
    ["RAPPI DROGARIA X", "health.pharmacy"],
    ["IFOOD SOME RESTAURANT", "food.delivery"],
  ] satisfies [description: string, subcategoryId: ProductSubcategoryId][])(
    "keeps pharmacy rules winning over every delivery rule, old and new: %s resolves to %s",
    (description, subcategoryId) => {
      const result = categorize(debit(description), []);
      expect(result?.subcategory).toEqual({ type: "product", id: subcategoryId });
    },
  );

  it("does not match AMAZONAS ENERGIA as Amazon", () => {
    const result = categorize(debit("AMAZONAS ENERGIA"), []);
    expect(result).toBeNull();
  });

  it("never matches a new debit-only default rule on a credit transaction", () => {
    const result = categorize(
      { ...debit("AMAZON COMPRA ONLINE"), type: "credit", amountCentavos: 1000 },
      [],
    );
    expect(result).toBeNull();
  });
});

describe("PRODUCT_DEFAULT_RULES, declaration order wins over word count", () => {
  const PRECEDENCE_CASES: [description: string, subcategoryId: ProductSubcategoryId][] = [
    ["IOF DE AMAZON PRIME", "financial.taxes"],
    ["IOF DE MERCADO LIVRE", "financial.taxes"],
    ["IOF DE APPLE COM BILL", "financial.taxes"],
    ["IOF DE BOOKING COM", "financial.taxes"],
    ["PAGAMENTO FATURA CARTAO PAO DE ACUCAR", "transfers.card-bill"],
    ["PAGTO FATURA APPLE COM BILL", "transfers.card-bill"],
  ];

  it.each(PRECEDENCE_CASES)(
    "resolves %s to %s, the earlier-declared pattern, not the longer one",
    (description, subcategoryId) => {
      const result = categorize(debit(description), []);
      expect(result?.subcategory).toEqual({ type: "product", id: subcategoryId });
    },
  );
});

describe("PRODUCT_DEFAULT_RULES, operation markers win over every other merchant", () => {
  const MARKER_PATTERNS = [
    "PAGAMENTO FATURA",
    "PAGTO FATURA",
    "PGTO FATURA",
    "PAG FATURA",
    "PAGAMENTO DE FATURA",
    "PAGAMENTO DA FATURA",
    "PAGAMENTO CARTAO DE CREDITO",
    "FATURA CARTAO",
    "FATURA PICPAY CARD",
    "CONDOMINIO",
    "IPTU",
    "IPVA",
    "IOF",
    "TARIFA",
    "CESTA DE SERVICOS",
  ];

  const markerRules = MARKER_PATTERNS.map((pattern) => {
    const rule = PRODUCT_DEFAULT_RULES.find((candidate) => candidate.pattern === pattern);
    if (rule === undefined) {
      throw new Error(`no default rule declared for marker pattern "${pattern}"`);
    }
    return rule;
  });

  const CASES: [description: string, subcategoryId: ProductSubcategoryId][] = markerRules.flatMap(
    (marker) =>
      PRODUCT_DEFAULT_RULES.filter(
        (rule) =>
          rule.direction === "debit" &&
          rule.subcategoryId !== marker.subcategoryId &&
          !MARKER_PATTERNS.includes(rule.pattern),
      ).map((other): [string, ProductSubcategoryId] => [
        `${marker.pattern} DE ${other.pattern}`,
        marker.subcategoryId,
      ]),
  );

  it.each(CASES)("resolves %s to the marker's subcategory %s", (description, subcategoryId) => {
    const result = categorize(debit(description), []);
    expect(result?.subcategory).toEqual({ type: "product", id: subcategoryId });
  });
});

function patternTokens(pattern: string): string[] {
  return pattern.split(" ").filter((token) => token !== "");
}

function containsContiguousRun(haystack: readonly string[], needle: readonly string[]): boolean {
  if (needle.length === 0 || needle.length > haystack.length) {
    return false;
  }
  for (let start = 0; start <= haystack.length - needle.length; start += 1) {
    if (needle.every((token, offset) => haystack[start + offset] === token)) {
      return true;
    }
  }
  return false;
}

describe("PRODUCT_DEFAULT_RULES, declaration order is the only precedence", () => {
  it("resolves every rule's own pattern to its own subcategory, so no earlier rule shadows it", () => {
    for (const rule of PRODUCT_DEFAULT_RULES) {
      const result = categorize({ ...debit(rule.pattern), type: rule.direction ?? "debit" }, []);
      expect(result?.subcategory, rule.pattern).toEqual({
        type: "product",
        id: rule.subcategoryId,
      });
    }
  });

  it("never lets an earlier pattern's tokens form a contiguous run inside a later, differently-categorized pattern", () => {
    for (const [earlierIndex, earlier] of PRODUCT_DEFAULT_RULES.entries()) {
      for (const later of PRODUCT_DEFAULT_RULES.slice(earlierIndex + 1)) {
        const directionsOverlap =
          earlier.direction === null ||
          later.direction === null ||
          earlier.direction === later.direction;
        if (earlier.subcategoryId === later.subcategoryId || !directionsOverlap) {
          continue;
        }
        const shadowed = containsContiguousRun(
          patternTokens(later.pattern),
          patternTokens(earlier.pattern),
        );
        expect(shadowed, `"${earlier.pattern}" (declared first) shadows "${later.pattern}"`).toBe(
          false,
        );
      }
    }
  });
});

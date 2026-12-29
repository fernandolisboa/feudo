import type { Metadata } from "next";

import { t } from "./strings";

const { choice, finances, transactions, settings } = t.sections;

const PAGE_NAMES = {
  indication: choice.indication,
  banks: choice.banks,
  criteria: choice.criteria,
  analyses: choice.analyses,
  overview: finances.overview,
  accounts: finances.accounts,
  reserve: finances.reserve,
  transactions: t.nav.transactions,
  categorize: transactions.categorize,
  links: transactions.links,
  rules: transactions.rules,
  people: settings.people,
  preferences: settings.preferences,
  ai: settings.ai,
  privacy: settings.privacy,
  guide: t.userMenu.guide,
  connectBank: t.pageNames.connectBank,
};

export type PageName = keyof typeof PAGE_NAMES;

export function titleFor(name: string): Metadata {
  return { title: `${name} · Feudo` };
}

export function pageMetadata(page: PageName): Metadata {
  return titleFor(PAGE_NAMES[page]);
}

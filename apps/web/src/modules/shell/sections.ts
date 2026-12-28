import { ROUTES } from "@/lib/routes";

import { t } from "./strings";

export type SectionPart = { label: string; href: string; tourTarget?: string };

export type Section = { label: string; parts: readonly SectionPart[] };

export type SectionId = "choice" | "finances" | "transactions" | "settings";

const strings = t.sections;

export const SECTIONS: Record<SectionId, Section> = {
  choice: {
    label: strings.choice.label,
    parts: [
      { label: strings.choice.indication, href: ROUTES.home },
      { label: strings.choice.banks, href: ROUTES.banks },
      { label: strings.choice.criteria, href: ROUTES.criteria },
      { label: strings.choice.analyses, href: ROUTES.analyses },
    ],
  },
  finances: {
    label: strings.finances.label,
    parts: [
      { label: strings.finances.overview, href: ROUTES.finances },
      { label: strings.finances.accounts, href: ROUTES.accounts, tourTarget: "overview.accounts" },
      { label: strings.finances.reserve, href: ROUTES.reserve },
    ],
  },
  transactions: {
    label: strings.transactions.label,
    parts: [
      { label: strings.transactions.all, href: ROUTES.transactions },
      { label: strings.transactions.categorize, href: ROUTES.categorize },
      { label: strings.transactions.links, href: ROUTES.links },
      { label: strings.transactions.rules, href: ROUTES.rules },
    ],
  },
  settings: {
    label: strings.settings.label,
    parts: [
      { label: strings.settings.people, href: ROUTES.settings },
      { label: strings.settings.preferences, href: ROUTES.preferences },
      { label: strings.settings.ai, href: ROUTES.aiSettings },
      { label: strings.settings.privacy, href: ROUTES.privacy },
    ],
  },
};

export function isAtOrUnder(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

// The longest match wins: "/financas/contas" is also under "/financas".
export function activePartOf(
  parts: readonly SectionPart[],
  pathname: string,
): SectionPart | undefined {
  return parts
    .filter((part) => isAtOrUnder(pathname, part.href))
    .sort((a, b) => b.href.length - a.href.length)[0];
}

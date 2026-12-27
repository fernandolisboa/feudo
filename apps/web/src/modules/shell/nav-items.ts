import { ROUTES } from "@/lib/routes";

import { isAtOrUnder, SECTIONS } from "./sections";
import { t } from "./strings";

export type NavIconName = "banks" | "finances" | "transactions" | "settings";

export type NavItem = {
  id: string;
  label: string;
  href: string;
  icon: NavIconName;
  disabled: boolean;
  tourTarget?: string;
  activeUnder: readonly string[];
};

export function isNavItemActive({ href, activeUnder }: NavItem, pathname: string): boolean {
  return pathname === href || activeUnder.some((base) => isAtOrUnder(pathname, base));
}

export const NAV_ITEMS: NavItem[] = [
  {
    id: "choice",
    label: t.nav.choice,
    href: ROUTES.home,
    icon: "banks",
    disabled: false,
    // The first part is "/", which every address is under; `href` covers it.
    activeUnder: SECTIONS.choice.parts
      .map((part) => part.href)
      .filter((href) => href !== ROUTES.home),
  },
  {
    id: "finances",
    label: t.nav.finances,
    href: ROUTES.finances,
    icon: "finances",
    disabled: false,
    activeUnder: [ROUTES.finances, ROUTES.connectBank],
  },
  {
    id: "transactions",
    label: t.nav.transactions,
    href: ROUTES.transactions,
    icon: "transactions",
    disabled: false,
    activeUnder: [ROUTES.transactions, ROUTES.categorize, ROUTES.categories],
  },
  {
    id: "settings",
    label: t.nav.settings,
    href: ROUTES.settings,
    icon: "settings",
    disabled: false,
    tourTarget: "overview.household",
    activeUnder: [ROUTES.settings],
  },
];

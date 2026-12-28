import type { LucideIcon } from "lucide-react";
import { ArrowLeftRight, Landmark, Settings, Wallet } from "lucide-react";

import type { NavIconName } from "../nav-items";

export const NAV_ICONS: Record<NavIconName, LucideIcon> = {
  banks: Landmark,
  finances: Wallet,
  transactions: ArrowLeftRight,
  settings: Settings,
};

import type { ConnectedAppScope } from "@/modules/auth";

import { t } from "./strings";

export function arcaScopeLabel(scope: ConnectedAppScope): string | null {
  switch (scope) {
    case "arca.balances":
    case "arca.investments":
    case "arca.income":
    case "arca.names":
      return t.arcaScopes[scope];
    case "offline_access":
      return null;
  }
}

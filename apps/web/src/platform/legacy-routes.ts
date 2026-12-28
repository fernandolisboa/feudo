import { ROUTES } from "@/lib/routes";

const TAB_PARAM = "aba";
const MONTH_PARAM = "mes";

type Target = { path: string; drop?: string[] };

function overviewTarget(tab: string | null): Target {
  switch (tab) {
    case "contas":
      return { path: ROUTES.accounts, drop: [MONTH_PARAM] };
    case "leitura":
      return { path: ROUTES.analyses, drop: [MONTH_PARAM] };
    default:
      return { path: ROUTES.finances };
  }
}

function targetOf(pathname: string, params: URLSearchParams): Target | null {
  const tab = params.get(TAB_PARAM);
  switch (pathname) {
    case "/visao-geral":
      return overviewTarget(tab);
    case "/":
      return params.has(MONTH_PARAM) || params.has(TAB_PARAM) ? overviewTarget(tab) : null;
    case "/reserva":
      return { path: tab === "leitura" ? ROUTES.analyses : ROUTES.reserve };
    case ROUTES.banks:
      if (tab === null) return null;
      return {
        path: tab === "pesos" || tab === "tipos-de-conta" ? ROUTES.criteria : ROUTES.banks,
      };
    case "/casa":
      if (tab === "analista") return { path: ROUTES.aiSettings };
      return { path: tab === "acessos" || tab === "excluir" ? ROUTES.privacy : ROUTES.settings };
    case "/preferencias":
      return {
        path: tab === "dados" || params.has("exportacao") ? ROUTES.privacy : ROUTES.preferences,
      };
    case "/categorizar":
      return { path: tab === "vinculos" ? ROUTES.links : ROUTES.categorize };
    case "/categorias":
      return { path: ROUTES.rules };
    default:
      return null;
  }
}

// Where an address from before the menu was regrouped lives now. The path is
// always one of ours; only the query string comes from the request.
export function legacyRedirectPath(url: URL): string | null {
  const pathname = url.pathname.replace(/(?<=.)\/+$/, "");
  const params = new URLSearchParams(url.search);
  const target = targetOf(pathname, params);
  if (target === null) return null;
  for (const name of [TAB_PARAM, ...(target.drop ?? [])]) {
    params.delete(name);
  }
  const query = params.toString();
  return query === "" ? target.path : `${target.path}?${query}`;
}

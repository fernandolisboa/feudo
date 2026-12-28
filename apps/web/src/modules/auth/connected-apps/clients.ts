import type { AuthEnv } from "../env";

export const ARCA_DATA_SCOPES = ["arca.balances", "arca.investments", "arca.income"] as const;
export const ARCA_NAMES_SCOPE = "arca.names";
export const OFFLINE_ACCESS_SCOPE = "offline_access";

export const CONNECTED_APP_SCOPES = [
  ...ARCA_DATA_SCOPES,
  ARCA_NAMES_SCOPE,
  OFFLINE_ACCESS_SCOPE,
] as const;

export type ConnectedAppScope = (typeof CONNECTED_APP_SCOPES)[number];

export type ConnectedApp = {
  clientId: string;
  name: string;
  redirectUris: readonly string[];
  scopes: readonly ConnectedAppScope[];
};

const ARCA: ConnectedApp = {
  clientId: "arca",
  name: "Arca",
  redirectUris: ["https://arca.filx.app/v1/feudo/connection/callback"],
  scopes: CONNECTED_APP_SCOPES,
};

const ARCA_PREVIEW: ConnectedApp = {
  clientId: "arca-preview",
  name: "Arca",
  redirectUris: ["http://localhost:3001/v1/feudo/connection/callback"],
  scopes: CONNECTED_APP_SCOPES,
};

export function connectedApps(env: AuthEnv = process.env): readonly ConnectedApp[] {
  return env.VERCEL_ENV === "production" ? [ARCA] : [ARCA_PREVIEW];
}

export function findConnectedApp(
  clientId: string,
  env: AuthEnv = process.env,
): ConnectedApp | undefined {
  return connectedApps(env).find((app) => app.clientId === clientId);
}

export function isConnectedAppScope(scope: string): scope is ConnectedAppScope {
  return (CONNECTED_APP_SCOPES as readonly string[]).includes(scope);
}

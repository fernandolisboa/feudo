import { oauthProvider } from "@better-auth/oauth-provider";
import { APIError } from "better-auth/api";

import { ROUTES } from "@/lib/routes";
import type { Database } from "@/platform/db/client";
import { resolveHouseholdId } from "../active-household";
import type { AuthEnv } from "../env";
import { CONNECTED_APP_SCOPES, connectedApps, findConnectedApp } from "./clients";
import { CONNECTION_LIFETIME_DAYS } from "./connection";
import { hashConnectedAppToken } from "./tokens";

const AUTHORIZATION_LOGIN_PAGE = "/entrar";

const ACCESS_TOKEN_EXPIRES_IN_SECONDS = 60 * 60;
const REFRESH_TOKEN_EXPIRES_IN_SECONDS = CONNECTION_LIFETIME_DAYS * 24 * 60 * 60;

function readActiveOrganizationId(session: Record<string, unknown>): string | null {
  const value = session.activeOrganizationId;
  return typeof value === "string" ? value : null;
}

export function connectedAppsProvider(db: Database, env: AuthEnv) {
  return oauthProvider({
    loginPage: AUTHORIZATION_LOGIN_PAGE,
    consentPage: ROUTES.authorizeApp,
    scopes: [...CONNECTED_APP_SCOPES],
    grantTypes: ["authorization_code", "refresh_token"],
    disableJwtPlugin: true,
    accessTokenExpiresIn: ACCESS_TOKEN_EXPIRES_IN_SECONDS,
    refreshTokenExpiresIn: REFRESH_TOKEN_EXPIRES_IN_SECONDS,
    storeTokens: { hash: (token) => Promise.resolve(hashConnectedAppToken(token)) },
    // The plugin's own match lets the port of a loopback address vary.
    validateRedirectUri: (redirectUri, registered) => registered.includes(redirectUri),
    postLogin: {
      page: ROUTES.authorizeApp,
      shouldRedirect: () => false,
      consentReferenceId: async ({ user, session }) => {
        const householdId = await resolveHouseholdId(
          db,
          user.id,
          session.id,
          readActiveOrganizationId(session),
        );
        if (!householdId) {
          throw new APIError("BAD_REQUEST", { message: "household_required" });
        }
        return householdId;
      },
    },
    extensions: [
      {
        clientDiscovery: {
          id: "feudo-connected-apps",
          matches: (clientId) => findConnectedApp(clientId, env) !== undefined,
          resolve: (_ctx, clientId) => {
            const app = connectedApps(env).find((entry) => entry.clientId === clientId);
            return app
              ? {
                  clientId: app.clientId,
                  name: app.name,
                  redirectUris: [...app.redirectUris],
                  scopes: [...app.scopes],
                  tokenEndpointAuthMethod: "none",
                  requirePKCE: true,
                  grantTypes: ["authorization_code", "refresh_token"],
                  responseTypes: ["code"],
                  skipConsent: false,
                  disabled: false,
                }
              : null;
          },
        },
      },
    ],
  });
}

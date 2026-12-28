import { describe, expect, it } from "vitest";

import { connectedApps, findConnectedApp } from "./clients";

describe("connectedApps", () => {
  it("has only production's client in production", () => {
    const env = { VERCEL_ENV: "production" };

    expect(connectedApps(env).map((app) => app.clientId)).toEqual(["arca"]);
    expect(findConnectedApp("arca-preview", env)).toBeUndefined();
    expect(findConnectedApp("arca", env)?.redirectUris).toEqual([
      "https://arca.filx.app/v1/feudo/connection/callback",
    ]);
  });

  it.each(["preview", "development", undefined])(
    "has only the preview client when VERCEL_ENV is %s",
    (vercelEnv) => {
      const env = { VERCEL_ENV: vercelEnv };

      expect(connectedApps(env).map((app) => app.clientId)).toEqual(["arca-preview"]);
      expect(findConnectedApp("arca", env)).toBeUndefined();
    },
  );
});

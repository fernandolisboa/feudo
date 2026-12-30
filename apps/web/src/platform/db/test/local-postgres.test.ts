import { neonConfig } from "@neondatabase/serverless";
import { describe, expect, it } from "vitest";

import { connectThroughLocalProxy, withDatabase, workerDatabase } from "./local-postgres";

describe("connectThroughLocalProxy", () => {
  it("sends a connection to the local proxy even when the URL names a Neon host", () => {
    connectThroughLocalProxy();

    const { wsProxy } = neonConfig;
    const address =
      typeof wsProxy === "function"
        ? wsProxy("ep-dry-wildflower-pooler.c-11.us-east-1.aws.neon.tech", 5432)
        : wsProxy;

    expect(address).toBe("localhost:5433/v1");
  });
});

describe("withDatabase", () => {
  it("points the same server at the worker's own database", () => {
    const url = withDatabase("postgres://user:pass@localhost:5432/postgres", workerDatabase(3));

    expect(url).toBe("postgres://user:pass@localhost:5432/feudo_test_3");
  });
});

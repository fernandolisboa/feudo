import { connectThroughLocalProxy, withDatabase, workerDatabase } from "./local-postgres";

const { DATABASE_URL, VITEST_POOL_ID } = process.env;
if (!DATABASE_URL || !VITEST_POOL_ID) {
  throw new Error("Integration tests run only through vitest.integration.config.mts.");
}

connectThroughLocalProxy();
process.env.DATABASE_URL = withDatabase(DATABASE_URL, workerDatabase(VITEST_POOL_ID));

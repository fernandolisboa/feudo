import path from "node:path";

import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { migrate } from "drizzle-orm/neon-serverless/migrator";
import type { TestProject } from "vitest/node";

import { MissingDatabaseUrlError } from "../errors";
import { assertDatabaseResetAllowed } from "../reset-guard";
import {
  connectThroughLocalProxy,
  TEMPLATE_DATABASE,
  withDatabase,
  workerDatabase,
} from "./local-postgres";

const MIGRATIONS_FOLDER = path.resolve(import.meta.dirname, "../../../../drizzle");

export default async function setup(project: TestProject): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new MissingDatabaseUrlError();
  }
  assertDatabaseResetAllowed(process.env);
  connectThroughLocalProxy();

  const admin = new Pool({ connectionString: url });
  try {
    await admin.query("select 1").catch((cause: unknown) => {
      throw new Error(
        'Integration tests need a local Postgres behind a WebSocket proxy on localhost:5433. See "Integration tests" in docs/runbooks/database.md.',
        { cause },
      );
    });

    await recreateDatabase(admin, TEMPLATE_DATABASE);
    await migrateDatabase(withDatabase(url, TEMPLATE_DATABASE));
    for (let poolId = 1; poolId <= project.config.maxWorkers; poolId += 1) {
      await recreateDatabase(admin, workerDatabase(poolId), TEMPLATE_DATABASE);
    }
  } finally {
    await admin.end();
  }
}

async function recreateDatabase(admin: Pool, name: string, template = "template1"): Promise<void> {
  await admin.query(`drop database if exists "${name}" with (force)`);
  await admin.query(`create database "${name}" template "${template}"`);
}

async function migrateDatabase(url: string): Promise<void> {
  const db = drizzle({ connection: url });
  try {
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  } finally {
    await db.$client.end();
  }
}

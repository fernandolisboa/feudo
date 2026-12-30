import path from "node:path";

import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    include: ["src/**/*.integration.test.ts"],
    environment: "node",
    globalSetup: ["src/platform/db/test/global-setup.ts"],
    setupFiles: ["src/platform/db/test/worker-setup.ts"],
    // Each worker owns one database cloned from the migrated template, so
    // files run side by side while the tests inside a file stay in order.
    maxWorkers: 4,
    testTimeout: 20000,
  },
});

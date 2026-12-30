import { neonConfig } from "@neondatabase/serverless";

const LOCAL_WEBSOCKET_PROXY = "localhost:5433/v1";

export const TEMPLATE_DATABASE = "feudo_test_template";

// The proxy forwards every connection to the one Postgres it was started
// against and never reads the address, so no DATABASE_URL, whatever host it
// names, can take these tests to a Neon project.
export function connectThroughLocalProxy(): void {
  neonConfig.wsProxy = () => LOCAL_WEBSOCKET_PROXY;
  neonConfig.useSecureWebSocket = false;
  neonConfig.pipelineConnect = false;
}

export function workerDatabase(poolId: number | string): string {
  return `feudo_test_${String(poolId)}`;
}

export function withDatabase(url: string, database: string): string {
  const target = new URL(url);
  target.pathname = `/${database}`;
  return target.toString();
}

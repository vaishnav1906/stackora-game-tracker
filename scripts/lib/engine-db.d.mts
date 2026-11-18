import type { PGlite } from "@electric-sql/pglite";

export const PUBLIC_FUNCTIONS: string[];

export function createEngineDb(): Promise<{
  db: PGlite;
  /** Call a public engine function with named arguments (like PostgREST's /rpc/<name>). */
  rpc: (name: string, args?: Record<string, unknown>) => Promise<any>;
}>;

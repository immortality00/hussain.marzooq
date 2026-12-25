import { mongoClient } from "@/lib/mongodb";

const DEFAULT_DB_NAME = "hm_visuals";

export function getDbName() {
  const configured = (process.env.MONGODB_DB_NAME ?? "").trim();
  return configured || DEFAULT_DB_NAME;
}

/** A database made for tests: its name says so (scripts/seed-e2e.mjs and db-restore.ts go by the same words). */
export const isTestDatabase = () => /e2e|test/i.test(getDbName());

export async function getDb() {
  const client = await mongoClient();
  return client.db(getDbName());
}
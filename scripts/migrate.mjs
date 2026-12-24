import fs from "node:fs/promises";
import pg from "pg";
import nextEnv from "@next/env";
import dns from "node:dns";

const { loadEnvConfig } = nextEnv;
loadEnvConfig(process.cwd());

const connectionUrl = process.env.POSTGRES_DB_URL?.trim();
if (!connectionUrl) {
  throw new Error(
    "Missing POSTGRES_DB_URL. Add it to .env.local or the process environment.",
  );
}

const sql = await fs.readFile(
  new URL("../migrations/001_initial.sql", import.meta.url),
  "utf8",
);

let host;
try {
  host = new URL(connectionUrl).hostname;
} catch {
  throw new Error("POSTGRES_DB_URL is not a valid PostgreSQL connection URL.");
}

if (/REGION|PROJECT_REF|PASSWORD/i.test(connectionUrl)) {
  throw new Error(
    "POSTGRES_DB_URL still contains a placeholder. " +
      "Copy the actual pooler URL from Supabase and replace REGION, PROJECT_REF, and PASSWORD.",
  );
}

let ipv4Address;
try {
  ({ address: ipv4Address } = await dns.promises.lookup(host, { family: 4 }));
} catch {
  throw new Error(
    `Postgres host "${host}" is not reachable over IPv4. ` +
      "Use the Supabase IPv4 transaction or session pooler URL.",
  );
}

const client = new pg.Client({
  connectionString: connectionUrl,
  lookup: (_hostname, _options, callback) =>
    callback(null, ipv4Address, 4),
  connectionTimeoutMillis: 10000,
});
await client.connect();

try {
  await client.query("BEGIN");
  await client.query(sql);
  await client.query("COMMIT");
  console.log("Database migration: OK");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  await client.end();
}

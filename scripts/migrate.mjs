import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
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
  await client.query(`
    create table if not exists public.schema_migrations (
      name text primary key,
      checksum text not null,
      applied_at timestamptz not null default now()
    )
  `);

  const migrationDirectory = path.resolve(process.cwd(), "migrations");
  const migrationFiles = (await fs.readdir(migrationDirectory))
    .filter((file) => /^\d+.*\.sql$/.test(file))
    .sort();

  if (migrationFiles.length === 0) {
    throw new Error("No SQL migration files found in migrations/");
  }

  let appliedCount = 0;
  for (const migrationFile of migrationFiles) {
    const migrationPath = path.join(migrationDirectory, migrationFile);
    const sql = await fs.readFile(migrationPath, "utf8");
    const checksum = crypto
      .createHash("sha256")
      .update(sql)
      .digest("hex");

    const applied = await client.query(
      "select checksum from public.schema_migrations where name = $1",
      [migrationFile],
    );

    if (applied.rowCount === 1) {
      if (applied.rows[0].checksum !== checksum) {
        throw new Error(
          `Migration ${migrationFile} has changed after it was applied. ` +
            "Create a new migration instead of modifying an applied migration.",
        );
      }
      continue;
    }

    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query(
        `insert into public.schema_migrations (name, checksum)
         values ($1, $2)`,
        [migrationFile, checksum],
      );
      await client.query("COMMIT");
      appliedCount += 1;
      console.log(`Applied migration: ${migrationFile}`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  }

  console.log(
    appliedCount === 0
      ? "Database migrations: already up to date"
      : `Database migrations: applied ${appliedCount}`,
  );
} finally {
  await client.end();
}

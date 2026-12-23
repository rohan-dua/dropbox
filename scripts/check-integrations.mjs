import pg from "pg";
import dns from "node:dns";

const required = [
  "POSTGRES_DB_URL",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
];

const missing = required.filter((name) => !process.env[name]);
if (missing.length > 0) {
  throw new Error(`Missing environment variables: ${missing.join(", ")}`);
}

async function checkPostgres() {
  const connectionUrl = new URL(process.env.POSTGRES_DB_URL);
  const host = connectionUrl.hostname;
  let addresses;

  try {
    addresses = await dns.promises.lookup(host, { family: 4 });
  } catch (error) {
    throw new Error(
      `Postgres host "${host}" has no reachable IPv4 address from GitHub Actions. ` +
        "Use a Supabase connection-pooler URL such as the Supabase IPv4 pooled connection string.",
    );
  }

  const client = new pg.Client({
    connectionString: process.env.POSTGRES_DB_URL,
    lookup: (hostname, _options, callback) =>
      callback(null, addresses.address, 4),
    connectionTimeoutMillis: 10000,
  });
  try {
    await client.connect();
    await client.query("SELECT 1");
  } catch (error) {
    throw new Error(
      `Postgres connection failed for "${host}". ` +
        "For Supabase, configure POSTGRES_DB_URL with the IPv4 Supabase connection-pooler URL " +
        "(transaction or session pooler), rather than the direct database host: " +
        `${error.code || error.message}`,
    );
  } finally {
    await client.end().catch(() => {});
  }
  console.log("Postgres connection: OK");
}

async function checkSupabase() {
  let baseUrl;
  try {
    baseUrl = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL);
  } catch {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL is invalid. It must be a full HTTPS URL such as " +
        "https://gahotwrizgrdawojycij.supabase.co",
    );
  }

  if (baseUrl.protocol !== "https:" || !baseUrl.hostname.endsWith(".supabase.co")) {
    throw new Error(
      `NEXT_PUBLIC_SUPABASE_URL must use https://<project-ref>.supabase.co; received "${baseUrl.href}"`,
    );
  }

  baseUrl.pathname = baseUrl.pathname
    .replace(/\/(?:rest\/v1|auth\/v1)\/?$/, "")
    .replace(/\/$/, "");
  const normalizedBaseUrl = baseUrl.toString().replace(/\/$/, "");
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  const restResponse = await fetch(`${normalizedBaseUrl}/rest/v1/`, {
    headers: {
      apikey: publishableKey,
      Authorization: `Bearer ${publishableKey}`,
    },
  });
  if (![200, 401, 403].includes(restResponse.status)) {
    throw new Error(
      `Supabase REST API check failed: HTTP ${restResponse.status}. ` +
        'Verify NEXT_PUBLIC_SUPABASE_URL is exactly "https://<project-ref>.supabase.co" ' +
        "and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is the project publishable key.",
    );
  }

  const settingsResponse = await fetch(`${normalizedBaseUrl}/auth/v1/settings`, {
    headers: {
      apikey: publishableKey,
      Authorization: `Bearer ${publishableKey}`,
    },
  });
  if (settingsResponse.status !== 200) {
    throw new Error(
      `Supabase publishable-key check failed: HTTP ${settingsResponse.status}. ` +
        "The key does not appear to match NEXT_PUBLIC_SUPABASE_URL.",
    );
  }

  const usersResponse = await fetch(`${normalizedBaseUrl}/auth/v1/user`, {
    headers: {
      apikey: publishableKey,
    },
  });
  if (usersResponse.status !== 401 && usersResponse.status !== 403) {
    throw new Error(
      `Supabase Auth API check failed: expected unauthenticated HTTP 401/403, received ${usersResponse.status}`,
    );
  }

  console.log("Supabase Auth public API: OK");
}

await checkPostgres();
await checkSupabase();

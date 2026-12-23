import pg from "pg";

const required = [
  "POSTGRES_DB_URL",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SECRET_KEY",
];

const missing = required.filter((name) => !process.env[name]);
if (missing.length > 0) {
  throw new Error(`Missing environment variables: ${missing.join(", ")}`);
}

async function checkPostgres() {
  const client = new pg.Client({ connectionString: process.env.POSTGRES_DB_URL });
  await client.connect();
  await client.query("SELECT 1");
  await client.end();
  console.log("Postgres connection: OK");
}

async function checkSupabase() {
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, "");
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const secretKey = process.env.SUPABASE_SECRET_KEY;

  const settingsResponse = await fetch(`${baseUrl}/auth/v1/settings`, {
    headers: { apikey: publishableKey },
  });
  if (!settingsResponse.ok) {
    throw new Error(
      `Supabase public auth check failed: HTTP ${settingsResponse.status}`,
    );
  }

  const adminResponse = await fetch(
    `${baseUrl}/auth/v1/admin/users?per_page=1`,
    {
      headers: {
        apikey: secretKey,
        Authorization: `Bearer ${secretKey}`,
      },
    },
  );
  if (!adminResponse.ok) {
    throw new Error(
      `Supabase secret auth check failed: HTTP ${adminResponse.status}`,
    );
  }

  console.log("Supabase public auth: OK");
  console.log("Supabase secret auth: OK");
}

await checkPostgres();
await checkSupabase();

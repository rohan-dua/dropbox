import pg from "pg";

const { Pool } = pg;

export const db = new Pool({
  connectionString: process.env.POSTGRES_DB_URL,
  max: 5,
});

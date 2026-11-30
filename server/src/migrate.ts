import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import "dotenv/config";
import { database } from "./db.js";

async function migrate(): Promise<void> {
  if (!process.env.DATABASE_URL?.trim()) {
    throw new Error("DATABASE_URL_MISSING");
  }
  const pool = database();
  let client;
  try {
    client = await pool.connect();
    await client.query("SELECT pg_advisory_lock($1)", [7011421]);
    try {
      await client.query("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
      const directory = resolve(process.cwd(), "migrations");
      for (const file of (await readdir(directory)).filter((name) => /^\d+.*\.sql$/.test(name)).sort()) {
        const existing = await client.query("SELECT 1 FROM schema_migrations WHERE name = $1", [file]);
        if (existing.rowCount) continue;
        await client.query("BEGIN");
        try {
          await client.query(await readFile(resolve(directory, file), "utf8"));
          await client.query("INSERT INTO schema_migrations(name) VALUES ($1)", [file]);
          await client.query("COMMIT");
          console.log(`Applied ${file}`);
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        }
      }
    } finally {
      await client.query("SELECT pg_advisory_unlock($1)", [7011421]);
    }
  } finally {
    client?.release();
    await pool.end();
  }
}

try {
  await migrate();
} catch (error) {
  if (error instanceof Error && error.message === "DATABASE_URL_MISSING") {
    console.error("DATABASE_URL is not configured. Add it to server/.env or your environment; see README.md for setup.");
  } else if (error && typeof error === "object" && "code" in error && (error.code === "ECONNREFUSED" || error.code === "ENOENT" || error.code === "ENOTFOUND")) {
    console.error("Could not connect to PostgreSQL. Check that it is running and DATABASE_URL points to the correct host and port.");
  } else if (error && typeof error === "object" && "code" in error && error.code === "28P01") {
    console.error("PostgreSQL authentication failed. Check the username and password in DATABASE_URL.");
  } else if (error && typeof error === "object" && "code" in error && error.code === "3D000") {
    console.error("The PostgreSQL database does not exist. Create it or update DATABASE_URL.");
  } else {
    console.error("Migration failed. Check the database configuration and migration files.");
  }
  process.exitCode = 1;
}

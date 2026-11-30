import "dotenv/config";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { database } from "./db.js";

const email = z.string().trim().email().max(254).transform((value) => value.toLowerCase()).safeParse(process.argv[2]);
if (!email.success) {
  console.error("Usage: npm run password-reset -- registered-email@example.com");
  process.exitCode = 1;
} else {
  const pool = database();
  try {
    const origin = new URL(process.env.CLIENT_URL || "http://localhost:5173");
    if (!["http:", "https:"].includes(origin.protocol) || (process.env.NODE_ENV === "production" && origin.protocol !== "https:")) throw new Error("INVALID_CLIENT_URL");
    const user = await pool.query<{ id: string }>("SELECT id FROM users WHERE lower(email)=$1", [email.data]);
    if (!user.rows[0]) {
      console.error("No registered account was found for that email.");
      process.exitCode = 1;
    } else {
      const token = randomBytes(32).toString("hex");
      const tokenHash = createHash("sha256").update(token).digest("hex");
      await pool.query("DELETE FROM password_reset_tokens WHERE expires_at <= now()");
      await pool.query("INSERT INTO password_reset_tokens(token_hash,user_id,expires_at) VALUES($1,$2,now() + interval '20 minutes')", [tokenHash, user.rows[0].id]);
      const link = new URL("/reset-password", origin.origin);
      link.hash = new URLSearchParams({ token }).toString();
      console.log("Open this one-time link within 20 minutes. Keep it private:");
      console.log(link.toString());
    }
  } catch {
    console.error("Unable to create the reset link. Check CLIENT_URL and the database connection.");
    process.exitCode = 1;
  } finally { await pool.end(); }
}

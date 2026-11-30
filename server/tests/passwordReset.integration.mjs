import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import pg from "pg";

// Requires a disposable PostgreSQL database with all migrations applied.
test("operator reset link expires, works once and revokes sessions", async () => {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const env = { ...process.env, PORT: "55882", CLIENT_URL: "http://localhost:5174", NODE_ENV: "test" };
  const backend = spawn(process.execPath, ["dist/index.js"], { cwd: "server", stdio: "ignore", env });
  const call = (path, { method = "GET", body, cookie, origin = "http://localhost:5174" } = {}) => fetch(`http://127.0.0.1:55882/api${path}`, { method, headers: { Origin: origin, ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  try {
    for (let n = 0; n < 100; n++) { try { if ((await call("/ready")).ok) break; } catch {} await new Promise((resolve) => setTimeout(resolve, 100)); }
    const email = `${randomUUID()}@example.test`, password = "initial-password-1234", newPassword = "replacement-password-5678";
    let response = await call("/auth/register", { method: "POST", body: { name: "Reset Test", email, password } });
    assert.equal(response.status, 201); const cookie = response.headers.get("set-cookie"); const user = (await response.json()).user;
    const { stdout } = await promisify(execFile)(process.execPath, ["dist/createResetLink.js", email], { cwd: "server", env });
    const token = stdout.match(/reset-password#token=([a-f0-9]{64})/)?.[1]; assert.ok(token, "The operator command produces a reset link");
    const expired = randomBytes(32).toString("hex");
    await pool.query("INSERT INTO password_reset_tokens(token_hash,user_id,expires_at) VALUES($1,$2,now()-interval '1 minute')", [createHash("sha256").update(expired).digest("hex"), user.id]);
    response = await call("/auth/reset-password", { method: "POST", body: { token: expired, newPassword } }); assert.equal(response.status, 400);
    response = await call("/auth/reset-password", { method: "POST", origin: "https://untrusted.example", body: { token, newPassword } }); assert.equal(response.status, 403);
    response = await call("/auth/reset-password", { method: "POST", body: { token, newPassword } }); assert.equal(response.status, 200);
    response = await call("/auth/reset-password", { method: "POST", body: { token, newPassword } }); assert.equal(response.status, 400);
    assert.equal((await call("/auth/me", { cookie })).status, 401);
    assert.equal((await call("/auth/login", { method: "POST", body: { email, password } })).status, 401);
    assert.equal((await call("/auth/login", { method: "POST", body: { email, password: newPassword } })).status, 200);
  } finally { backend.kill("SIGTERM"); await pool.end(); }
});

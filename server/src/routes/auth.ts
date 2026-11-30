import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Router, type Request, type Response, type NextFunction } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { database } from "../db.js";

const router = Router();
const cookieName = "taskflow_session";
const sessionMs = 7 * 24 * 60 * 60 * 1000;
const email = z.string().trim().email().max(254).transform((value) => value.toLowerCase());
const password = z.string().min(12).max(72).refine((value) => Buffer.byteLength(value, "utf8") <= 72);
const register = z.object({ name: z.string().trim().min(1).max(100), email, password });
const login = z.object({ email, password: z.string().min(1).max(72).refine((value) => Buffer.byteLength(value, "utf8") <= 72) });
const profile = z.object({ name: z.string().trim().min(1).max(100), email, avatarUrl: z.string().url().max(2048).nullable().optional() });
const passwordChange = z.object({ currentPassword: z.string().min(1).max(72).refine((value) => Buffer.byteLength(value, "utf8") <= 72), newPassword: password });
const passwordChangeFromLogin = passwordChange.extend({ email });
const resetPassword = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/), newPassword: password });
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict" as const, path: "/", maxAge: sessionMs };
export type User = { id: string; name: string; email: string; role: string; avatar_url: string | null };

function originAllowed(req: Request, res: Response, next: NextFunction): void {
  const origin = req.get("origin");
  const allowed = process.env.CLIENT_URL || "http://localhost:5173";
  if (!origin || origin !== allowed) { res.status(403).json({ success: false, message: "Invalid request origin." }); return; }
  next();
}
router.use((req, res, next) => {
  if (req.method === "GET") return next();
  return originAllowed(req, res, next);
});

export async function currentUser(req: Request): Promise<User | null> {
  const token: unknown = req.cookies?.[cookieName];
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) return null;
  const result = await database().query<User>(`SELECT u.id, u.name, u.email, u.role, u.avatar_url FROM users u JOIN sessions s ON s.user_id = u.id WHERE s.token_hash = $1 AND s.expires_at > now()`, [hash(token)]);
  return result.rows[0] ?? null;
}

async function startSession(res: Response, userId: string) {
  const token = randomBytes(32).toString("hex");
  await database().query("INSERT INTO sessions(token_hash, user_id, expires_at) VALUES ($1, $2, $3)", [hash(token), userId, new Date(Date.now() + sessionMs)]);
  res.cookie(cookieName, token, cookieOptions);
}
const publicUser = (user: User) => ({ id: user.id, name: user.name, email: user.email, role: user.role, avatarUrl: user.avatar_url });

router.post("/register", async (req, res) => {
  const parsed = register.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: "Provide a name, valid email, and a password of 12–72 characters." });
  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  try {
    const result = await database().query<User>("INSERT INTO users(id, name, email, password_hash) VALUES ($1,$2,$3,$4) RETURNING id,name,email,role,avatar_url", [randomUUID(), parsed.data.name, parsed.data.email, passwordHash]);
    await startSession(res, result.rows[0].id);
    return res.status(201).json({ success: true, user: publicUser(result.rows[0]) });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") return res.status(409).json({ success: false, message: "Unable to register with this email." });
    throw error;
  }
});
router.post("/login", async (req, res) => {
  const parsed = login.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: "Enter a valid email and password." });
  const result = await database().query<User & { password_hash: string }>("SELECT id,name,email,role,avatar_url,password_hash FROM users WHERE lower(email) = $1", [parsed.data.email]);
  const user = result.rows[0];
  // Compare against a valid fixed hash when the account does not exist to reduce timing differences.
  const valid = await bcrypt.compare(parsed.data.password, user?.password_hash ?? "$2b$12$LQv3c1yqBWVHxkd0LHAkCOYQRBp3SCEGWfU3cuxdxiD.j6wAcKMqC");
  if (!user || !valid) return res.status(401).json({ success: false, message: "Invalid email or password." });
  await startSession(res, user.id);
  return res.json({ success: true, user: publicUser(user) });
});
router.get("/me", async (req, res) => {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ success: false, message: "Session expired or not signed in." });
  return res.json({ success: true, user: publicUser(user) });
});
router.post("/logout", async (req, res) => {
  const token: unknown = req.cookies?.[cookieName];
  if (typeof token === "string") await database().query("DELETE FROM sessions WHERE token_hash = $1", [hash(token)]);
  res.clearCookie(cookieName, { ...cookieOptions, maxAge: undefined });
  return res.json({ success: true });
});
router.post("/reset-password", async (req, res) => {
  const parsed = resetPassword.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid reset link or password. Use 12–72 characters for your new password." });
  const newHash = await bcrypt.hash(parsed.data.newPassword, 12);
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const token = await client.query<{ user_id: string }>("DELETE FROM password_reset_tokens WHERE token_hash=$1 AND expires_at > now() RETURNING user_id", [hash(parsed.data.token)]);
    if (!token.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(400).json({ success: false, message: "This reset link is invalid or has expired. Request a new one." });
    }
    const userId = token.rows[0].user_id;
    await client.query("UPDATE users SET password_hash=$1,updated_at=now() WHERE id=$2", [newHash, userId]);
    await client.query("DELETE FROM sessions WHERE user_id=$1", [userId]);
    await client.query("DELETE FROM password_reset_tokens WHERE user_id=$1", [userId]);
    await client.query("COMMIT");
  } catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
  return res.json({ success: true, message: "Password reset. Please sign in again." });
});
router.post("/change-password", async (req, res) => {
  const parsed = passwordChangeFromLogin.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: "Enter a valid email and current password. The new password must be 12–72 characters." });
  const result = await database().query<{ id: string; password_hash: string }>("SELECT id,password_hash FROM users WHERE lower(email)=$1", [parsed.data.email]);
  const user = result.rows[0];
  const valid = await bcrypt.compare(parsed.data.currentPassword, user?.password_hash ?? "$2b$12$LQv3c1yqBWVHxkd0LHAkCOYQRBp3SCEGWfU3cuxdxiD.j6wAcKMqC");
  if (!user || !valid) return res.status(401).json({ success: false, message: "Invalid email or current password." });
  const newHash = await bcrypt.hash(parsed.data.newPassword, 12);
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const updated = await client.query("UPDATE users SET password_hash=$1,updated_at=now() WHERE id=$2 AND password_hash=$3", [newHash, user.id, user.password_hash]);
    if (!updated.rowCount) {
      await client.query("ROLLBACK");
      return res.status(409).json({ success: false, message: "Password was changed already. Please try again." });
    }
    await client.query("DELETE FROM sessions WHERE user_id=$1", [user.id]);
    await client.query("DELETE FROM password_reset_tokens WHERE user_id=$1", [user.id]);
    await client.query("COMMIT");
  } catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
  return res.json({ success: true, message: "Password changed. Please sign in again." });
});
router.patch("/profile", async (req, res) => {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ success: false, message: "Session expired or not signed in." });
  const parsed = profile.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid profile details." });
  try {
    const result = await database().query<User>("UPDATE users SET name=$1,email=$2,avatar_url=$3,updated_at=now() WHERE id=$4 RETURNING id,name,email,role,avatar_url", [parsed.data.name, parsed.data.email, parsed.data.avatarUrl ?? null, user.id]);
    return res.json({ success: true, user: publicUser(result.rows[0]) });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") return res.status(409).json({ success: false, message: "Unable to use this email." });
    throw error;
  }
});
router.post("/password", async (req, res) => {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ success: false, message: "Session expired or not signed in." });
  const parsed = passwordChange.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: "New password must be 12–72 characters." });
  const result = await database().query<{ password_hash: string }>("SELECT password_hash FROM users WHERE id=$1", [user.id]);
  if (!result.rows[0] || !await bcrypt.compare(parsed.data.currentPassword, result.rows[0].password_hash)) return res.status(400).json({ success: false, message: "Current password is incorrect." });
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    await client.query("UPDATE users SET password_hash=$1, updated_at=now() WHERE id=$2", [await bcrypt.hash(parsed.data.newPassword, 12), user.id]);
    await client.query("DELETE FROM sessions WHERE user_id=$1", [user.id]);
    await client.query("DELETE FROM password_reset_tokens WHERE user_id=$1", [user.id]);
    await client.query("COMMIT");
  } catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
  res.clearCookie(cookieName, { ...cookieOptions, maxAge: undefined });
  return res.json({ success: true, message: "Password changed. Please sign in again." });
});
export default router;

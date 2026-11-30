import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const base = process.env.TEST_API_URL || "http://localhost:55881";
const origin = process.env.TEST_CLIENT_ORIGIN || "http://localhost:5173";
const email = `${randomUUID()}@example.com`;
const password = "test-passphrase-12345";
const call = (path, { method = "GET", body, cookie, requestOrigin = origin } = {}) => fetch(`${base}/api/auth${path}`, {
  method, headers: { Origin: requestOrigin, ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined,
});

test("registration, session, profile, password rotation and logout", async () => {
  let response = await call("/me");
  assert.equal(response.status, 401);
  response = await call("/register", { method: "POST", body: { name: "Test User", email, password } });
  assert.equal(response.status, 201);
  const cookie = response.headers.get("set-cookie");
  assert.ok(cookie?.includes("HttpOnly"));
  assert.ok(cookie?.includes("SameSite=Strict"));
  assert.equal((await response.json()).user.role, "member");
  response = await call("/me", { cookie });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).user.email, email);
  response = await call("/profile", { method: "PATCH", cookie, requestOrigin: "http://untrusted.example", body: { name: "Changed", email } });
  assert.equal(response.status, 403);
  response = await call("/profile", { method: "PATCH", cookie, body: { name: "Changed", email } });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).user.name, "Changed");
  response = await call("/password", { method: "POST", cookie, body: { currentPassword: password, newPassword: "new-test-passphrase-456" } });
  assert.equal(response.status, 200);
  response = await call("/me", { cookie });
  assert.equal(response.status, 401);
  response = await call("/login", { method: "POST", body: { email, password } });
  assert.equal(response.status, 401);
  response = await call("/login", { method: "POST", body: { email, password: "new-test-passphrase-456" } });
  assert.equal(response.status, 200);
  const newCookie = response.headers.get("set-cookie");
  response = await call("/change-password", { method: "POST", body: { email, currentPassword: "incorrect-password", newPassword: "final-test-passphrase-789" } });
  assert.equal(response.status, 401);
  assert.equal((await call("/me", { cookie: newCookie })).status, 200);
  response = await call("/change-password", { method: "POST", requestOrigin: "http://untrusted.example", body: { email, currentPassword: "new-test-passphrase-456", newPassword: "final-test-passphrase-789" } });
  assert.equal(response.status, 403);
  response = await call("/change-password", { method: "POST", body: { email, currentPassword: "new-test-passphrase-456", newPassword: "final-test-passphrase-789" } });
  assert.equal(response.status, 200);
  assert.equal((await call("/me", { cookie: newCookie })).status, 401);
  assert.equal((await call("/login", { method: "POST", body: { email, password: "new-test-passphrase-456" } })).status, 401);
  response = await call("/login", { method: "POST", body: { email, password: "final-test-passphrase-789" } });
  assert.equal(response.status, 200);
  const finalCookie = response.headers.get("set-cookie");
  response = await call("/logout", { method: "POST", cookie: finalCookie });
  assert.equal(response.status, 200);
  response = await call("/me", { cookie: finalCookie });
  assert.equal(response.status, 401);
});

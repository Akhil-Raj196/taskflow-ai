import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

// Requires a disposable backend/database, frontend and headless Chrome with CDP enabled.
const frontend = process.env.TEST_FRONTEND_URL || "http://localhost:5174";
const devtools = process.env.TEST_CHROME_URL || "http://127.0.0.1:19229";
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function connect() {
  const response = await fetch(`${devtools}/json/new?${encodeURIComponent(`${frontend}/register`)}`, { method: "PUT" });
  assert.equal(response.status, 200);
  const target = await response.json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (!data.id) return;
    const task = pending.get(data.id);
    if (!task) return;
    pending.delete(data.id);
    if (data.error) task.reject(new Error(data.error.message)); else task.resolve(data.result);
  };
  const command = (method, params = {}) => new Promise((resolve, reject) => { const next = ++id; pending.set(next, { resolve, reject }); ws.send(JSON.stringify({ id: next, method, params })); });
  const evaluate = async (expression) => {
    const result = await command("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error("Browser evaluation failed");
    return result.result.value;
  };
  return { ws, command, evaluate };
}

async function waitFor(evaluate, expression) {
  for (let i = 0; i < 120; i++) { if (await evaluate(expression)) return; await delay(100); }
  throw new Error(`Timed out waiting for ${expression}`);
}

test("standalone login, registration, session restoration and profile", async () => {
  const browser = await connect();
  const email = `${randomUUID()}@example.com`;
  const password = "Safe-test-password-1234";
  try {
    await browser.command("Network.clearBrowserCookies");
    await browser.command("Page.navigate", { url: `${frontend}/` });
    await waitFor(browser.evaluate, "location.pathname === '/login' && !!document.querySelector('input#password')");
    assert.equal(await browser.evaluate("!!document.querySelector('.app-sidebar')"), false);
    assert.equal(await browser.evaluate("document.querySelector('.auth-brand').textContent.includes('TaskFlow AI')"), true);
    await browser.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Create an account')).click()");
    await waitFor(browser.evaluate, "location.pathname === '/register' && !!document.querySelector('input#name')");
    const set = async (id, value) => browser.evaluate(`(() => { const e = document.getElementById(${JSON.stringify(id)}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e, ${JSON.stringify(value)}); e.dispatchEvent(new Event('input', {bubbles:true})); e.dispatchEvent(new Event('change', {bubbles:true})); })()`);
    await set("name", "Test User"); await set("email", email); await set("password", password); await set("confirm", password);
    await browser.evaluate("document.querySelector('form button[type=submit]').click()");
    await waitFor(browser.evaluate, "location.pathname === '/' && !!document.querySelector('.app-sidebar')");
    assert.equal(await browser.evaluate("document.querySelector('.header-account').textContent.includes('Test User')"), true);
    await browser.command("Page.reload");
    await waitFor(browser.evaluate, "performance.getEntriesByType('navigation')[0]?.type === 'reload' && !!document.querySelector('.app-sidebar')");
    await browser.evaluate("document.querySelector('.header-account').click()");
    await waitFor(browser.evaluate, "location.pathname === '/account' && [...document.querySelectorAll('button')].some(b => b.textContent.includes('Sign out'))");
    await browser.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Sign out')).click()");
    await waitFor(browser.evaluate, "location.pathname === '/login' && !!document.querySelector('input#password') && !document.querySelector('.app-sidebar')");
    await set("email", email); await set("password", password);
    await browser.evaluate("document.querySelector('form button[type=submit]').click()");
    await waitFor(browser.evaluate, "location.pathname === '/' && !!document.querySelector('.app-sidebar')");
    await browser.evaluate("document.querySelector('.header-account').click()");
    await waitFor(browser.evaluate, "location.pathname === '/account' && !!document.querySelector('input#name')");
    await set("name", "Updated User");
    await browser.evaluate("document.querySelector('form button[type=submit]').click()");
    await waitFor(browser.evaluate, "document.querySelector('.account-page').textContent.includes('Updated User')");
    const newPassword="New-safe-password-5678";
    await set("currentPassword",password); await set("newPassword",newPassword); await set("confirm",newPassword);
    await browser.evaluate("document.querySelectorAll('.account-page form')[1].querySelector('button[type=submit]').click()");
    await waitFor(browser.evaluate, "location.pathname === '/login' && !!document.querySelector('input#password') && !document.querySelector('.app-sidebar')");
    await set("email",email); await set("password",password);
    await browser.evaluate("document.querySelector('form button[type=submit]').click()");
    await waitFor(browser.evaluate, "document.body.textContent.includes('Invalid email or password')");
    await set("password",newPassword);
    await browser.evaluate("document.querySelector('form button[type=submit]').click()");
    await waitFor(browser.evaluate, "location.pathname === '/' && !!document.querySelector('.app-sidebar')");
    assert.equal(await browser.evaluate("document.querySelector('.header-account').textContent.includes('Updated User')"),true);
  } finally {
    browser.ws.close();
  }
});

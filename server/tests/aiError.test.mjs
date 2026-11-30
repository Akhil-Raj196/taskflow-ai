import test from "node:test";
import assert from "node:assert/strict";
import OpenAI from "openai";
import { describeAiError } from "../dist/aiError.js";

const apiError = (status, code) => OpenAI.APIError.generate(status, { error: { message: "private provider message", code } }, undefined, new Headers());

test("authentication, quota and model failures produce useful safe errors", () => {
  assert.match(describeAiError(apiError(401, "invalid_api_key")).message, /API key was rejected/);
  assert.match(describeAiError(apiError(403, "permission_denied")).message, /configured model/);
  assert.match(describeAiError(apiError(429, "insufficient_quota")).message, /billing/);
  assert.match(describeAiError(apiError(429, "rate_limit_exceeded")).message, /request limit/);
  for (const code of [400, 401, 403, 404, 429, 500]) {
    assert.doesNotMatch(describeAiError(apiError(code, "test")).message, /private provider message/);
  }
});

test("connection and timeout errors are distinguished", () => {
  assert.equal(describeAiError(new OpenAI.APIConnectionError({})).status, 502);
  assert.equal(describeAiError(new OpenAI.APIConnectionTimeoutError()).status, 504);
});

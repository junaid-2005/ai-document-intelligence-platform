require("./setup");
const test = require("node:test");
const assert = require("node:assert/strict");
const { withRetry, isRetryable } = require("../lib/retry");

test("retries transient errors then succeeds", async () => {
  let calls = 0;
  const result = await withRetry(
    async () => {
      calls += 1;
      if (calls < 3) throw Object.assign(new Error("busy"), { status: 503 });
      return "ok";
    },
    { retries: 3, baseMs: 1 },
  );
  assert.equal(result, "ok");
  assert.equal(calls, 3);
});

test("does not retry permanent errors", async () => {
  let calls = 0;
  await assert.rejects(
    withRetry(async () => { calls += 1; throw Object.assign(new Error("bad key"), { status: 401 }); }, { baseMs: 1 }),
  );
  assert.equal(calls, 1);
});

test("gives up after the retry budget", async () => {
  let calls = 0;
  await assert.rejects(
    withRetry(async () => { calls += 1; throw Object.assign(new Error("x"), { status: 429 }); }, { retries: 2, baseMs: 1 }),
  );
  assert.equal(calls, 3);
});

test("recognises rate-limit messages", () => {
  assert.equal(isRetryable(new Error("RESOURCE_EXHAUSTED: quota")), true);
  assert.equal(isRetryable(new Error("invalid argument")), false);
});

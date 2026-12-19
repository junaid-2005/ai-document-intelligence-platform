require("./setup");
const test = require("node:test");
const assert = require("node:assert/strict");
const { reserveUsage, refundUsage } = require("../services/usage");

// Fake Supabase whose rpc behaves like the SQL function: atomic increment up to a limit.
const fakeSupabase = () => {
  const counts = new Map();
  return {
    counts,
    rpc: async (name, args) => {
      if (name === "consume_usage") {
        const n = counts.get(args.p_user) || 0;
        if (n >= args.p_limit) return { data: null, error: null };
        counts.set(args.p_user, n + 1);
        return { data: n + 1, error: null };
      }
      if (name === "refund_usage") {
        counts.set(args.p_user, Math.max((counts.get(args.p_user) || 0) - 1, 0));
        return { data: null, error: null };
      }
      return { data: null, error: { message: "unknown rpc" } };
    },
  };
};

test("returns the new count while under the limit", async () => {
  const db = fakeSupabase();
  assert.equal(await reserveUsage("u1", "chat", 3, db), 1);
  assert.equal(await reserveUsage("u1", "chat", 3, db), 2);
});

test("throws a 429 once the limit is reached", async () => {
  const db = fakeSupabase();
  await reserveUsage("u1", "chat", 1, db);
  await assert.rejects(reserveUsage("u1", "chat", 1, db), (e) => e.status === 429 && e.code === "limit_reached");
});

test("parallel requests can never exceed the limit", async () => {
  const db = fakeSupabase();
  const results = await Promise.allSettled(Array.from({ length: 10 }, () => reserveUsage("u1", "chat", 4, db)));
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 4);
  assert.equal(results.filter((r) => r.status === "rejected").length, 6);
});

test("refund gives the slot back", async () => {
  const db = fakeSupabase();
  await reserveUsage("u1", "chat", 1, db);
  await refundUsage("u1", "chat", db);
  assert.equal(await reserveUsage("u1", "chat", 1, db), 1);
});

test("refund never throws, even if the database call fails", async () => {
  const broken = { rpc: async () => { throw new Error("db down"); } };
  await refundUsage("u1", "chat", broken);
});

test("database errors are surfaced, not swallowed as a limit", async () => {
  const broken = { rpc: async () => ({ data: null, error: new Error("boom") }) };
  await assert.rejects(reserveUsage("u1", "chat", 5, broken), /boom/);
});

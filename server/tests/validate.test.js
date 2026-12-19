require("./setup");
const test = require("node:test");
const assert = require("node:assert/strict");
const { validate, idParam, z } = require("../middleware/validate");
const { parsePagination } = require("../lib/pagination");
const { escapeLike } = require("../lib/like");
const { errorHandler } = require("../middleware/errorHandler");
const AppError = require("../lib/AppError");

const run = (mw, req) => {
  let nextCalled = false;
  try {
    mw(req, {}, () => { nextCalled = true; });
  } catch (error) {
    return { error, nextCalled };
  }
  return { error: null, nextCalled };
};

test("rejects a non-numeric document id", () => {
  const { error } = run(validate({ params: idParam("documentId") }), { params: { documentId: "abc" } });
  assert.equal(error.status, 400);
});

test("rejects id 0 and negatives", () => {
  assert.ok(run(validate({ params: idParam("id") }), { params: { id: "0" } }).error);
  assert.ok(run(validate({ params: idParam("id") }), { params: { id: "-4" } }).error);
});

test("coerces a valid id to a number", () => {
  const req = { params: { id: "42" } };
  const { nextCalled } = run(validate({ params: idParam("id") }), req);
  assert.equal(nextCalled, true);
  assert.equal(req.validated.params.id, 42);
});

test("trims and bounds the chat question", () => {
  const schema = z.object({ question: z.string().trim().min(1).max(10) });
  assert.ok(run(validate({ body: schema }), { body: { question: "   " } }).error);
  assert.ok(run(validate({ body: schema }), { body: { question: "x".repeat(11) } }).error);
  const req = { body: { question: "  hi  " } };
  run(validate({ body: schema }), req);
  assert.equal(req.body.question, "hi");
});

test("pagination clamps page and limit", () => {
  assert.deepEqual(parsePagination({ page: "3", limit: "10" }), { page: 3, limit: 10, from: 20, to: 29 });
  assert.equal(parsePagination({ limit: "9999" }, { maxLimit: 100 }).limit, 100);
  assert.equal(parsePagination({ page: "-5" }).page, 1);
  assert.equal(parsePagination({}).limit, 20);
});

test("escapeLike neutralises wildcards", () => {
  assert.equal(escapeLike("100%_done"), "100\\%\\_done");
});

const fakeRes = () => {
  const res = { statusCode: null, body: null };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  return res;
};

test("error handler shows deliberate errors", () => {
  const res = fakeRes();
  errorHandler(new AppError(429, "slow down", "limit_reached"), {}, res, () => {});
  assert.equal(res.statusCode, 429);
  assert.equal(res.body.code, "limit_reached");
});

test("error handler hides internals in production", () => {
  const prev = process.env.NODE_ENV;
  delete require.cache[require.resolve("../config/env")];
  delete require.cache[require.resolve("../middleware/errorHandler")];
  process.env.NODE_ENV = "production";
  const { errorHandler: prodHandler } = require("../middleware/errorHandler");
  const res = fakeRes();
  const log = console.error; console.error = () => {};
  prodHandler(new Error("relation \"secret_table\" does not exist"), {}, res, () => {});
  console.error = log;
  process.env.NODE_ENV = prev;
  assert.equal(res.statusCode, 500);
  assert.doesNotMatch(res.body.message, /secret_table/);
});

test("multer size errors become 413", () => {
  const res = fakeRes();
  errorHandler(Object.assign(new Error("File too large"), { name: "MulterError", code: "LIMIT_FILE_SIZE" }), {}, res, () => {});
  assert.equal(res.statusCode, 413);
});

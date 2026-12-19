require("./setup");
const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const app = require("../app");

test("GET / reports the API is running", async () => {
  const res = await request(app).get("/");
  assert.equal(res.status, 200);
  assert.equal(res.body.status, "Running");
});

test("GET /health is public", async () => {
  const res = await request(app).get("/health");
  assert.equal(res.status, 200);
  assert.equal(res.body.status, "ok");
});

test("unknown routes return a JSON 404", async () => {
  const res = await request(app).get("/api/nope");
  assert.equal(res.status, 404);
  assert.equal(res.body.success, false);
});

for (const [method, path] of [
  ["get", "/api/documents"],
  ["post", "/api/documents/upload"],
  ["delete", "/api/documents/1"],
  ["post", "/api/chat/1"],
  ["get", "/api/history"],
  ["get", "/api/search?query=hello"],
  ["get", "/api/dashboard"],
  ["get", "/api/admin/dashboard"],
  ["post", "/api/summary/1"],
]) {
  test(`${method.toUpperCase()} ${path} requires a login token`, async () => {
    const res = await request(app)[method](path);
    assert.equal(res.status, 401);
    assert.equal(res.body.code, "no_token");
  });
}

test("a malformed Authorization header is rejected", async () => {
  const res = await request(app).get("/api/documents").set("Authorization", "Token abc");
  assert.equal(res.status, 401);
});

test("security headers are set by helmet", async () => {
  const res = await request(app).get("/health");
  assert.ok(res.headers["x-content-type-options"]);
  assert.equal(res.headers["x-powered-by"], undefined);
});

test("invalid JSON returns 400, not a stack trace", async () => {
  const res = await request(app)
    .post("/api/chat/1")
    .set("Content-Type", "application/json")
    .send("{bad json");
  assert.equal(res.status, 400);
  assert.equal(res.body.code, "bad_json");
});

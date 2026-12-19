require("./setup");
const test = require("node:test");
const assert = require("node:assert/strict");
const { chunkPage, chunkPages } = require("../lib/chunker");

const longText = Array.from({ length: 120 }, (_, i) => `Sentence number ${i} talks about topic ${i % 7}.`).join(" ");

test("no chunk is ever longer than the size limit", () => {
  const chunks = chunkPage(longText, { size: 1000, overlap: 200 });
  assert.ok(chunks.length > 3);
  for (const c of chunks) assert.ok(c.length <= 1000, `chunk too long: ${c.length}`);
});

test("consecutive chunks overlap", () => {
  const chunks = chunkPage(longText, { size: 1000, overlap: 200 });
  for (let i = 1; i < chunks.length; i++) {
    const tail = chunks[i - 1].slice(-100);
    assert.ok(chunks[i].includes(tail.slice(-40)), `chunk ${i} does not overlap chunk ${i - 1}`);
  }
});

test("short text stays as a single chunk", () => {
  assert.deepEqual(chunkPage("Hello world, this is short.", { size: 1000, overlap: 200 }), [
    "Hello world, this is short.",
  ]);
});

test("empty and whitespace input returns nothing", () => {
  assert.deepEqual(chunkPage("   \n\n  "), []);
  assert.deepEqual(chunkPage(null), []);
});

test("always makes forward progress on text without spaces", () => {
  const chunks = chunkPage("x".repeat(5000), { size: 1000, overlap: 200 });
  assert.ok(chunks.length >= 5 && chunks.length < 20);
});

test("overlap must be smaller than size", () => {
  assert.throws(() => chunkPage("abc", { size: 100, overlap: 100 }));
});

test("chunkPages keeps exact page numbers and never crosses pages", () => {
  const out = chunkPages([
    { page: 1, text: "Alpha content on the first page of the document." },
    { page: 2, text: "" },
    { page: 3, text: "Gamma content on the third page of the document." },
  ]);
  assert.deepEqual(out.map((c) => c.page), [1, 3]);
  assert.deepEqual(out.map((c) => c.index), [0, 1]);
  assert.ok(!out[0].text.includes("Gamma"));
});

test("chunkPages drops tiny fragments such as page numbers", () => {
  const out = chunkPages([{ page: 1, text: "12" }]);
  assert.equal(out.length, 0);
});

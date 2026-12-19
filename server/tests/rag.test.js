require("./setup");
const test = require("node:test");
const assert = require("node:assert/strict");
const { buildContext, buildPrompt, extractCitedPages, buildSources } = require("../lib/rag");

const chunks = [
  { chunk_text: "Revenue was 4.2 million.", page_number: 1, similarity: 0.82 },
  { chunk_text: "Passwords rotate every 90 days.", page_number: 2, similarity: 0.61 },
];

test("context labels every chunk with its page", () => {
  const ctx = buildContext(chunks);
  assert.match(ctx, /\[Source 1 \| page 1\]/);
  assert.match(ctx, /\[Source 2 \| page 2\]/);
});

test("prompt contains the question, rules and untrusted-data warning", () => {
  const p = buildPrompt({ context: buildContext(chunks), question: "What was revenue?" });
  assert.match(p, /What was revenue\?/);
  assert.match(p, /untrusted/i);
  assert.match(p, /\[p\. 3\]/);
});

test("extractCitedPages understands common citation shapes", () => {
  assert.deepEqual(extractCitedPages("Revenue was 4.2M [p. 1]."), [1]);
  assert.deepEqual(extractCitedPages("See [p.2] and [p. 5]"), [2, 5]);
  assert.deepEqual(extractCitedPages("Both [pp. 3, 7]"), [3, 7]);
  assert.deepEqual(extractCitedPages("Also [page 9]"), [9]);
});

test("extractCitedPages ignores brackets that are not citations", () => {
  assert.deepEqual(extractCitedPages("Array [1, 2, 3] and [Source 1]"), []);
  assert.deepEqual(extractCitedPages(""), []);
});

test("buildSources flags the pages the answer actually cited", () => {
  const sources = buildSources(chunks, "Revenue was 4.2 million [p. 1].");
  assert.equal(sources[0].cited, true);
  assert.equal(sources[1].cited, false);
  assert.equal(sources[0].page, 1);
  assert.equal(sources[0].similarity, 0.82);
});

require("./setup");
const test = require("node:test");
const assert = require("node:assert/strict");
const { scoreItem, summarize, percentile } = require("../eval/score");

const item = { question: "q", mustInclude: ["4.2 million"], expectedPages: [1] };

test("correct answer with right page cited", () => {
  const s = scoreItem(item, { answer: "Revenue was 4.2 million [p. 1].", sources: [{ page: 1, cited: true }] });
  assert.deepEqual([s.correct, s.retrievalHit, s.citationHit], [true, true, true]);
});

test("number formatting differences still match", () => {
  const s = scoreItem({ ...item, mustInclude: ["4200000"] }, { answer: "It was 4,200,000 dollars", sources: [] });
  assert.equal(s.correct, true);
});

test("a refusal is never counted as a correct answer", () => {
  const s = scoreItem(item, { answer: "I could not find this information in the uploaded document.", sources: [] });
  assert.equal(s.correct, false);
  assert.equal(s.abstained, true);
});

test("retrieval can hit while the model cites the wrong page", () => {
  const s = scoreItem(item, { answer: "4.2 million [p. 2]", sources: [{ page: 1, cited: false }, { page: 2, cited: true }] });
  assert.equal(s.retrievalHit, true);
  assert.equal(s.citationHit, false);
});

test("abstain questions pass only when the model refuses", () => {
  const q = { question: "q", shouldAbstain: true };
  assert.equal(scoreItem(q, { answer: "I could not find this information in the uploaded document." }).correct, true);
  assert.equal(scoreItem(q, { answer: "The CEO is Bob." }).correct, false);
});

test("summarize computes rates and latency percentiles", () => {
  const rows = [
    { item, score: { correct: true, retrievalHit: true, citationHit: true }, latencyMs: 100 },
    { item, score: { correct: false, retrievalHit: true, citationHit: false }, latencyMs: 300 },
  ];
  const s = summarize(rows);
  assert.equal(s.answerAccuracy, 0.5);
  assert.equal(s.retrievalHitRate, 1);
  assert.equal(s.citationAccuracy, 0.5);
  assert.equal(percentile([1, 2, 3, 4, 5], 50), 3);
});

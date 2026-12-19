/** Pure scoring helpers for the RAG evaluation (unit-tested). */

const norm = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[,\u00a0]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const ABSTAIN = "could not find this information";

/**
 * item:   { question, mustInclude?: string[], expectedPages?: number[], shouldAbstain?: boolean }
 * result: { answer, sources: [{ page, cited }] }
 */
const scoreItem = (item, result) => {
  const answer = norm(result.answer);
  const sources = result.sources || [];
  const abstained = answer.includes(ABSTAIN);

  if (item.shouldAbstain) {
    return { correct: abstained, retrievalHit: null, citationHit: null, abstained };
  }

  const must = (item.mustInclude || []).map(norm);
  const correct = !abstained && must.length > 0 && must.every((m) => answer.includes(m));

  const expected = item.expectedPages || [];
  const retrievalHit = expected.length
    ? sources.some((s) => expected.includes(s.page))
    : null;
  const citationHit = expected.length
    ? sources.some((s) => s.cited && expected.includes(s.page))
    : null;

  return { correct, retrievalHit, citationHit, abstained };
};

const percentile = (values, p) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
};

const summarize = (rows) => {
  const ratio = (arr) => (arr.length ? arr.filter(Boolean).length / arr.length : null);
  const answerable = rows.filter((r) => !r.item.shouldAbstain);
  const abstain = rows.filter((r) => r.item.shouldAbstain);
  const latencies = rows.map((r) => r.latencyMs);

  return {
    total: rows.length,
    answerAccuracy: ratio(answerable.map((r) => r.score.correct)),
    retrievalHitRate: ratio(answerable.map((r) => r.score.retrievalHit).filter((v) => v !== null)),
    citationAccuracy: ratio(answerable.map((r) => r.score.citationHit).filter((v) => v !== null)),
    abstainAccuracy: abstain.length ? ratio(abstain.map((r) => r.score.correct)) : null,
    medianLatencyMs: percentile(latencies, 50),
    p95LatencyMs: percentile(latencies, 95),
  };
};

module.exports = { scoreItem, summarize, norm, percentile };

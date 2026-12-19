/**
 * RAG evaluation harness.
 *
 *   1. Upload a PDF in the app and note its document id.
 *   2. Copy eval/questions.example.json to eval/questions.json and write ~30 real
 *      questions about THAT pdf (see the README section "Evaluation").
 *   3. Start the server with a high chat limit:  CHAT_DAILY_LIMIT=500 npm start
 *   4. Run:  npm run eval
 *
 * Required env (put them in server/.env or export them):
 *   SUPABASE_URL, SUPABASE_ANON_KEY, EVAL_EMAIL, EVAL_PASSWORD, DOC_ID
 * Optional: API_URL (default http://localhost:5000)
 */
require("dotenv").config({ quiet: true });
const fs = require("node:fs");
const path = require("node:path");
const { createClient } = require("@supabase/supabase-js");
const { scoreItem, summarize } = require("./score");

const API_URL = process.env.API_URL || "http://localhost:5000";
const DELAY_MS = 3200; // stays under the 20 AI requests / minute rate limit
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (v) => (v === null ? "n/a" : `${(v * 100).toFixed(1)}%`);

const need = (name) => {
  if (!process.env[name]) {
    console.error(`Missing env var ${name}. See the header of eval/run-eval.js.`);
    process.exit(1);
  }
  return process.env[name];
};

const main = async () => {
  const file = path.join(__dirname, "questions.json");
  if (!fs.existsSync(file)) {
    console.error("eval/questions.json not found. Copy eval/questions.example.json and fill it in.");
    process.exit(1);
  }

  const items = JSON.parse(fs.readFileSync(file, "utf8")).filter((q) => q.question);
  const docId = need("DOC_ID");

  const supabase = createClient(need("SUPABASE_URL"), need("SUPABASE_ANON_KEY"));
  const { data, error } = await supabase.auth.signInWithPassword({
    email: need("EVAL_EMAIL"),
    password: need("EVAL_PASSWORD"),
  });
  if (error) throw new Error(`Login failed: ${error.message}`);
  const token = data.session.access_token;

  console.log(`Running ${items.length} questions against ${API_URL} (document ${docId})\n`);

  const rows = [];
  for (const [i, item] of items.entries()) {
    const started = Date.now();
    let result = { answer: "", sources: [] };
    let httpError = null;

    try {
      const res = await fetch(`${API_URL}/api/chat/${docId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ question: item.question }),
      });
      const body = await res.json();
      if (!res.ok) httpError = `${res.status} ${body.message || ""}`;
      else result = body;
    } catch (e) {
      httpError = e.message;
    }

    const latencyMs = Date.now() - started;
    const score = httpError
      ? { correct: false, retrievalHit: false, citationHit: false, abstained: false }
      : scoreItem(item, result);

    rows.push({ item, result, score, latencyMs, httpError });
    console.log(
      `${String(i + 1).padStart(2)}. ${score.correct ? "PASS" : "FAIL"}  ${latencyMs}ms  ${item.question.slice(0, 70)}` +
        (httpError ? `  [${httpError}]` : ""),
    );
    await sleep(DELAY_MS);
  }

  const summary = summarize(rows);
  console.log("\n================ RESULTS ================");
  console.log(`Questions:            ${summary.total}`);
  console.log(`Answer accuracy:      ${pct(summary.answerAccuracy)}`);
  console.log(`Retrieval hit rate:   ${pct(summary.retrievalHitRate)}  (expected page was retrieved)`);
  console.log(`Citation accuracy:    ${pct(summary.citationAccuracy)}  (answer cited an expected page)`);
  console.log(`Abstain accuracy:     ${pct(summary.abstainAccuracy)}  (refused questions not in the PDF)`);
  console.log(`Latency median / p95: ${summary.medianLatencyMs}ms / ${summary.p95LatencyMs}ms`);

  const out = path.join(__dirname, "results.json");
  fs.writeFileSync(
    out,
    JSON.stringify(
      {
        ranAt: new Date().toISOString(),
        summary,
        rows: rows.map((r) => ({
          question: r.item.question,
          expected: r.item.mustInclude || (r.item.shouldAbstain ? "ABSTAIN" : null),
          answer: r.result.answer,
          pass: r.score.correct,
          latencyMs: r.latencyMs,
          httpError: r.httpError,
        })),
      },
      null,
      2,
    ),
  );
  console.log(`\nSaved details to ${out}. Read every FAIL row: some are wrong "expected" keywords, not wrong answers.`);
};

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});

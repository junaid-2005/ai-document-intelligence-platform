require("dotenv").config({ quiet: true });

const int = (value, fallback) => {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  isProd: process.env.NODE_ENV === "production",
  port: int(process.env.PORT, 5000),

  // Comma-separated list, e.g. "https://myapp.vercel.app,http://localhost:5173"
  clientUrls: (process.env.CLIENT_URL || "http://localhost:5173")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),

  // Models are configurable so a deprecated model never needs a code change.
  chatModel: process.env.GEMINI_CHAT_MODEL || "gemini-3.1-flash-lite",
  summaryModel: process.env.GEMINI_SUMMARY_MODEL || "gemini-2.5-flash",
  embeddingModel: process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001",

  limits: {
    chatPerDay: int(process.env.CHAT_DAILY_LIMIT, 15),
    summaryPerDay: int(process.env.SUMMARY_DAILY_LIMIT, 5),
    maxPdfBytes: 5 * 1024 * 1024,
    maxPdfPages: 50,
    maxQuestionChars: 2000,
  },

  rag: {
    chunkSize: 1000,
    chunkOverlap: 200,
    topK: int(process.env.RAG_TOP_K, 8),
    threshold: Number(process.env.RAG_THRESHOLD) || 0.15,
    embedBatchSize: 20,
  },
};

module.exports = env;

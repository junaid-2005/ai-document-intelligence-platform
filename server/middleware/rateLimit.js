const { rateLimit } = require("express-rate-limit");

const make = (windowMs, limit, message) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (req, res) =>
      res.status(429).json({ success: false, message, code: "rate_limited" }),
  });

const minute = 60 * 1000;

module.exports = {
  // Every request, per IP.
  general: make(15 * minute, 600, "Too many requests. Please slow down."),
  // Calls that spend Gemini quota (chat, summary, search embeddings).
  ai: make(minute, 20, "Too many AI requests. Please wait a minute."),
  // PDF uploads are the most expensive operation.
  upload: make(60 * minute, 10, "Too many uploads. Please try again later."),
};

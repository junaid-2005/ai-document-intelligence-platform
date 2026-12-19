const express = require("express");
const cors = require("cors");
const helmet = require("helmet");

const env = require("./config/env");
const rateLimits = require("./middleware/rateLimit");
const { notFound, errorHandler } = require("./middleware/errorHandler");

const app = express();

// Render/Vercel put a proxy in front of the app; needed for correct client IPs.
app.set("trust proxy", Number(process.env.TRUST_PROXY ?? (env.isProd ? 1 : 0)));

app.use(helmet());
app.use(
  cors({
    origin: (origin, callback) => {
      // allow non-browser clients (no Origin header) and listed web origins
      if (!origin || env.clientUrls.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
  }),
);
app.use(express.json({ limit: "100kb" }));
app.use(rateLimits.general);

app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "AI Document Intelligence Platform API",
    version: "2.0.0",
    status: "Running",
  });
});

app.get("/health", (req, res) => {
  res.json({ status: "ok", uptime: Math.round(process.uptime()) });
});

app.use("/api/documents", require("./routes/documentRoutes"));
app.use("/api/chat", require("./routes/chatRoutes"));
app.use("/api/history", require("./routes/historyRoutes"));
app.use("/api/search", require("./routes/searchRoutes"));
app.use("/api/dashboard", require("./routes/dashboardRoutes"));
app.use("/api/admin", require("./routes/adminRoutes"));
app.use("/api/summary", require("./routes/summaryRoutes"));

app.use(notFound);
app.use(errorHandler);

module.exports = app;

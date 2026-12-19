const express = require("express");

const authMiddleware = require("../middleware/authMiddleware");
const { ai: aiLimiter } = require("../middleware/rateLimit");
const { validate, idParam } = require("../middleware/validate");
const { generateSummary } = require("../controllers/summaryController");

const router = express.Router();

router.post(
  "/:documentId",
  authMiddleware,
  aiLimiter,
  validate({ params: idParam("documentId") }),
  generateSummary,
);

module.exports = router;

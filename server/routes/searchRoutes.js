const express = require("express");

const authMiddleware = require("../middleware/authMiddleware");
const { ai: aiLimiter } = require("../middleware/rateLimit");
const { validate, z } = require("../middleware/validate");
const { searchDocuments } = require("../controllers/searchController");

const router = express.Router();

const querySchema = z.object({
  query: z.string().trim().min(1, "Search query required.").max(200),
});

router.get("/", authMiddleware, aiLimiter, validate({ query: querySchema }), searchDocuments);

module.exports = router;

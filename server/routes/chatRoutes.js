const express = require("express");

const env = require("../config/env");
const authMiddleware = require("../middleware/authMiddleware");
const { ai: aiLimiter } = require("../middleware/rateLimit");
const { validate, idParam, z } = require("../middleware/validate");
const { chatWithDocument } = require("../controllers/chatController");

const router = express.Router();

const bodySchema = z.object({
  question: z.string().trim().min(1, "Question is required.").max(env.limits.maxQuestionChars),
  replyTo: z.string().max(env.limits.maxQuestionChars).nullish(),
});

router.post(
  "/:documentId",
  authMiddleware,
  aiLimiter,
  validate({ params: idParam("documentId"), body: bodySchema }),
  chatWithDocument,
);

module.exports = router;

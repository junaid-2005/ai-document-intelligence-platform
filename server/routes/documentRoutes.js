const express = require("express");
const multer = require("multer");

const env = require("../config/env");
const authMiddleware = require("../middleware/authMiddleware");
const { upload: uploadLimiter } = require("../middleware/rateLimit");
const { validate, idParam } = require("../middleware/validate");
const { uploadDocument, getDocuments, deleteDocument } = require("../controllers/documentController");

const router = express.Router();

const multipart = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.limits.maxPdfBytes, files: 1 },
});

router.post("/upload", authMiddleware, uploadLimiter, multipart.single("file"), uploadDocument);
router.get("/", authMiddleware, getDocuments);
router.delete("/:id", authMiddleware, validate({ params: idParam("id") }), deleteDocument);

module.exports = router;

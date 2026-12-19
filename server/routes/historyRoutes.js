const express = require("express");

const authMiddleware = require("../middleware/authMiddleware");
const { getAllDocuments } = require("../controllers/historyController");

const router = express.Router();

router.get("/", authMiddleware, getAllDocuments);

module.exports = router;

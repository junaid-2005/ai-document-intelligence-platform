const { searchUserChunks } = require("../services/retrieval");

const searchDocuments = async (req, res) => {
  const { query } = req.validated.query;
  const results = await searchUserChunks(query, req.user.id);
  res.status(200).json({ success: true, results });
};

module.exports = { searchDocuments };

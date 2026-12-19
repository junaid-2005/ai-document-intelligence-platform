const documents = require("../services/documents");

const uploadDocument = async (req, res) => {
  const result = await documents.processUpload(req.user.id, req.file);

  res.status(200).json({
    success: true,
    message: "Document uploaded successfully.",
    ...result,
  });
};

const getDocuments = async (req, res) => {
  const list = await documents.listDocuments(req.user.id);
  res.json({ success: true, documents: list });
};

const deleteDocument = async (req, res) => {
  await documents.deleteDocument(req.user.id, req.validated.params.id);
  res.status(200).json({ success: true, message: "Document deleted successfully." });
};

module.exports = { uploadDocument, getDocuments, deleteDocument };

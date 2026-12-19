const supabase = require("../config/supabase");
const env = require("../config/env");
const { assertOwnsDocument } = require("../services/documents");
const { reserveUsage, refundUsage } = require("../services/usage");
const { searchDocumentChunks } = require("../services/retrieval");
const { generateAnswer } = require("../services/gemini");
const { buildContext, buildSources } = require("../lib/rag");

const NOT_FOUND_ANSWER = "I could not find this information in the uploaded document.";

const recentHistory = async (userId, documentId) => {
  const { data, error } = await supabase
    .from("chat_history")
    .select("question, answer")
    .eq("user_id", userId)
    .eq("document_id", documentId)
    .order("created_at", { ascending: false })
    .limit(10);

  if (error) {
    console.error("history load failed:", error.message);
    return [];
  }
  return data || [];
};

const chatWithDocument = async (req, res) => {
  const userId = req.user.id;
  const { documentId } = req.validated.params;
  const { question, replyTo } = req.body;
  const limit = env.limits.chatPerDay;

  await assertOwnsDocument(userId, documentId);

  // Reserve first (atomic), refund if nothing useful is produced.
  const used = await reserveUsage(userId, "chat", limit);

  try {
    const chunks = await searchDocumentChunks(question, documentId);

    if (chunks.length === 0) {
      await refundUsage(userId, "chat");
      return res.status(200).json({
        success: true,
        answer: NOT_FOUND_ANSWER,
        sources: [],
        retrievedChunks: 0,
        remainingChats: limit - (used - 1),
      });
    }

    const conversation = await recentHistory(userId, documentId);

    const answer = await generateAnswer({
      context: buildContext(chunks),
      question,
      conversation,
      replyTo: replyTo || null,
    });

    const { error: saveError } = await supabase.from("chat_history").insert({
      user_id: userId,
      document_id: documentId,
      question,
      answer,
      reply_to: replyTo || null,
    });
    if (saveError) throw saveError;

    return res.status(200).json({
      success: true,
      answer,
      sources: buildSources(chunks, answer),
      retrievedChunks: chunks.length,
      remainingChats: limit - used,
    });
  } catch (error) {
    await refundUsage(userId, "chat");
    throw error;
  }
};

module.exports = { chatWithDocument };

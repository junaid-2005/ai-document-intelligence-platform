const supabase = require("../config/supabase");
const env = require("../config/env");
const AppError = require("../lib/AppError");
const { assertOwnsDocument } = require("../services/documents");
const { reserveUsage, refundUsage } = require("../services/usage");
const { generateSummary } = require("../services/gemini");

const regenerateSummary = async (req, res) => {
  const userId = req.user.id;
  const { documentId } = req.validated.params;

  await assertOwnsDocument(userId, documentId);

  const { data: textRow, error: textError } = await supabase
    .from("document_texts")
    .select("extracted_text")
    .eq("document_id", documentId)
    .maybeSingle();

  if (textError) throw textError;
  if (!textRow) throw new AppError(404, "Document text not found.", "not_found");

  const used = await reserveUsage(userId, "summary", env.limits.summaryPerDay);

  try {
    const summary = await generateSummary(textRow.extracted_text, "structured");

    const { error: updateError } = await supabase
      .from("documents")
      .update({ summary })
      .eq("id", documentId)
      .eq("user_id", userId);
    if (updateError) throw updateError;

    res.status(200).json({
      success: true,
      summary,
      remainingSummaries: env.limits.summaryPerDay - used,
    });
  } catch (error) {
    await refundUsage(userId, "summary");
    throw error;
  }
};

module.exports = { generateSummary: regenerateSummary };

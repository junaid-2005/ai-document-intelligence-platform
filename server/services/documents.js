const supabase = require("../config/supabase");
const env = require("../config/env");
const AppError = require("../lib/AppError");
const { chunkPages } = require("../lib/chunker");
const { parseAndValidatePdf } = require("./pdf");
const { generateSummary, embedTexts } = require("./gemini");

const BUCKET = "documents";
const INSERT_BATCH = 100;

const safeName = (name) =>
  `${Date.now()}-${String(name).replace(/[^\w.\-]+/g, "-")}`.slice(0, 180);

const insertInBatches = async (table, rows) => {
  for (let i = 0; i < rows.length; i += INSERT_BATCH) {
    const { error } = await supabase.from(table).insert(rows.slice(i, i + INSERT_BATCH));
    if (error) throw error;
  }
};

/** Remove a document and everything attached to it. Never throws. */
const purgeDocument = async (documentId, filePath) => {
  const steps = [
    () => supabase.from("document_embeddings").delete().eq("document_id", documentId),
    () => supabase.from("document_chunks").delete().eq("document_id", documentId),
    () => supabase.from("document_texts").delete().eq("document_id", documentId),
    () => supabase.from("chat_history").delete().eq("document_id", documentId),
    () => supabase.from("documents").delete().eq("id", documentId),
    () => (filePath ? supabase.storage.from(BUCKET).remove([filePath]) : null),
  ];

  for (const step of steps) {
    try {
      const result = await step();
      if (result?.error) console.error("purge step failed:", result.error.message);
    } catch (error) {
      console.error("purge step threw:", error.message);
    }
  }
};

/**
 * Upload pipeline. The document row is claimed FIRST (the database enforces one
 * PDF per user), and if any later step fails everything is rolled back so the
 * user is never stuck with a half-processed document.
 */
const processUpload = async (userId, file) => {
  const parsed = await parseAndValidatePdf(file);

  const { count, error: countError } = await supabase
    .from("documents")
    .select("*", { head: true, count: "exact" })
    .eq("user_id", userId);

  if (countError) throw countError;
  if (count >= 1) {
    throw new AppError(
      409,
      "Free plan allows only one active PDF. Delete your existing PDF before uploading another.",
      "one_pdf_limit",
    );
  }

  const { data: document, error: createError } = await supabase
    .from("documents")
    .insert({
      user_id: userId,
      file_name: file.originalname,
      file_url: "", // filled in once the file is stored
      summary: null,
      file_size: file.size,
    })
    .select()
    .single();

  if (createError) {
    if (createError.code === "23505") {
      throw new AppError(409, "Free plan allows only one active PDF.", "one_pdf_limit");
    }
    throw createError;
  }

  const documentId = document.id;
  let filePath = null;

  try {
    filePath = safeName(file.originalname);
    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(filePath, file.buffer, { contentType: "application/pdf", upsert: false });
    if (uploadError) throw uploadError;

    const fullText = parsed.pages.map((p) => p.text).join("\n\n");

    // The summary is nice-to-have: if the AI is down the upload still succeeds
    // and the user can regenerate it later.
    let summary = null;
    try {
      summary = await generateSummary(fullText, "short");
    } catch (error) {
      console.error("Summary skipped:", error.message);
    }

    const { error: updateError } = await supabase
      .from("documents")
      .update({ file_url: filePath, summary })
      .eq("id", documentId);
    if (updateError) throw updateError;

    const { error: textError } = await supabase
      .from("document_texts")
      .insert({ document_id: documentId, extracted_text: fullText });
    if (textError) throw textError;

    const chunks = chunkPages(parsed.pages, {
      size: env.rag.chunkSize,
      overlap: env.rag.chunkOverlap,
    });
    if (chunks.length === 0) {
      throw new AppError(400, "No readable text found in this PDF.", "no_text");
    }

    await insertInBatches(
      "document_chunks",
      chunks.map((c) => ({
        document_id: documentId,
        chunk_text: c.text,
        chunk_index: c.index + 1,
        page_number: c.page,
      })),
    );

    const vectors = await embedTexts(chunks.map((c) => c.text));

    await insertInBatches(
      "document_embeddings",
      chunks.map((c, i) => ({
        document_id: documentId,
        chunk_text: c.text,
        chunk_index: c.index + 1,
        page_number: c.page,
        embedding: vectors[i],
      })),
    );

    return {
      documentId,
      fileName: file.originalname,
      summary,
      pages: parsed.numPages,
      textLength: fullText.length,
      chunkCount: chunks.length,
      embeddingCount: vectors.length,
    };
  } catch (error) {
    await purgeDocument(documentId, filePath);
    throw error;
  }
};

const listDocuments = async (userId) => {
  const { data, error } = await supabase
    .from("documents")
    .select("id, file_name, file_url, file_size, summary, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) throw error;

  return Promise.all(
    (data || []).map(async (doc) => {
      let signedUrl = null;
      if (doc.file_url) {
        const { data: signed } = await supabase.storage
          .from(BUCKET)
          .createSignedUrl(doc.file_url, 60 * 60);
        signedUrl = signed?.signedUrl || null;
      }
      return { ...doc, file_url: signedUrl };
    }),
  );
};

const deleteDocument = async (userId, documentId) => {
  const { data: document, error } = await supabase
    .from("documents")
    .select("id, file_url")
    .eq("id", documentId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw error;
  if (!document) throw new AppError(404, "Document not found.", "not_found");

  await purgeDocument(document.id, document.file_url);
};

/** Throws 404 unless the document exists AND belongs to the user. */
const assertOwnsDocument = async (userId, documentId) => {
  const { data, error } = await supabase
    .from("documents")
    .select("id")
    .eq("id", documentId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new AppError(404, "Document not found.", "not_found");
};

module.exports = {
  processUpload,
  listDocuments,
  deleteDocument,
  assertOwnsDocument,
  purgeDocument,
};

const supabase = require("../config/supabase");
const env = require("../config/env");
const { embedQuery } = require("./gemini");
const { escapeLike } = require("../lib/like");

/** Semantic retrieval inside one document (used by chat). */
const searchDocumentChunks = async (question, documentId) => {
  const embedding = await embedQuery(question);

  const { data, error } = await supabase.rpc("match_document_chunks", {
    query_embedding: embedding,
    match_threshold: env.rag.threshold,
    match_count: env.rag.topK,
    p_document_id: documentId,
  });

  if (error) throw error;

  return (data || [])
    .filter((c) => c.chunk_text && c.chunk_text.trim())
    .sort((a, b) => (b.similarity || 0) - (a.similarity || 0));
};

/** Hybrid search across all of a user's documents: semantic + exact keyword. */
const searchUserChunks = async (query, userId, limit = 20) => {
  const searchThreshold = Number(process.env.SEARCH_THRESHOLD) || 0.3;

  const embedding = await embedQuery(query);

  const [semantic, keyword] = await Promise.all([
    supabase.rpc("match_user_chunks", {
      query_embedding: embedding,
      match_threshold: searchThreshold,
      match_count: limit,
      p_user_id: userId,
    }),
    supabase
      .from("document_chunks")
      .select("document_id, chunk_text, page_number, documents!inner(id, user_id, file_name, summary)")
      .eq("documents.user_id", userId)
      .ilike("chunk_text", `%${escapeLike(query)}%`)
      .limit(limit),
  ]);

  if (semantic.error) throw semantic.error;
  // The keyword leg is a bonus: if it fails, still return the semantic results.
  if (keyword.error) console.error("keyword search failed:", keyword.error.message);

  const results = [];
  const seen = new Set();

  const add = (item) => {
    const key = `${item.documentId}:${item.snippet.slice(0, 60)}`;
    if (seen.has(key)) return;
    seen.add(key);
    results.push(item);
  };

  for (const row of semantic.data || []) {
    add({
      documentId: row.document_id,
      fileName: row.file_name,
      summary: row.summary,
      snippet: row.chunk_text.trim().slice(0, 250),
      page: row.page_number ?? null,
      similarity: Number((row.similarity ?? 0).toFixed(3)),
      match: "semantic",
    });
  }

  for (const row of keyword.error ? [] : keyword.data || []) {
    add({
      documentId: row.document_id,
      fileName: row.documents.file_name,
      summary: row.documents.summary,
      snippet: row.chunk_text.trim().slice(0, 250),
      page: row.page_number ?? null,
      similarity: null,
      match: "keyword",
    });
  }

  return results.slice(0, limit);
};

module.exports = { searchDocumentChunks, searchUserChunks };

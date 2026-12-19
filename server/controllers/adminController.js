const supabase = require("../config/supabase");
const { parsePagination } = require("../lib/pagination");

const countOf = async (table, filter) => {
  let query = supabase.from(table).select("*", { count: "exact", head: true });
  if (filter) query = filter(query);
  const { count, error } = await query;
  if (error) throw error;
  return count || 0;
};

const getAdminDashboard = async (req, res) => {
  const { page, limit, from } = parsePagination(req.query, {
    defaultLimit: 100,
    maxLimit: 200,
  });

  const [users, documents, chats, summaries, usersPage] = await Promise.all([
    countOf("profiles"),
    countOf("documents"),
    countOf("chat_history"),
    countOf("documents", (q) => q.not("summary", "is", null)),
    supabase.rpc("admin_user_stats", { p_limit: limit, p_offset: from }),
  ]);

  if (usersPage.error) throw usersPage.error;

  const rows = (usersPage.data || []).map((u) => ({
    ...u,
    documents: Number(u.documents),
    summaries: Number(u.summaries),
    chats: Number(u.chats),
    storage_bytes: Number(u.storage_bytes),
  }));

  // Storage across ALL users, not just this page.
  const { data: sizes, error: sizeError } = await supabase.from("documents").select("file_size");
  if (sizeError) throw sizeError;
  const totalStorage = (sizes || []).reduce((sum, d) => sum + (d.file_size || 0), 0);

  res.json({
    success: true,
    stats: {
      users,
      documents,
      chats,
      summaries,
      storageBytes: totalStorage,
      storageMB: Number((totalStorage / 1024 / 1024).toFixed(2)),
    },
    users: rows,
    pagination: { page, limit, total: users, totalPages: Math.max(1, Math.ceil(users / limit)) },
  });
};

module.exports = { getAdminDashboard };

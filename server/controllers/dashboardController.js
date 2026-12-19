const supabase = require("../config/supabase");

const getDashboardStats = async (req, res) => {
  const userId = req.user.id;

  const [docsResult, chatsResult] = await Promise.all([
    supabase
      .from("documents")
      .select("id, file_name, file_size, summary, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    supabase
      .from("chat_history")
      .select("*", { count: "exact", head: true })
      .eq("user_id", userId),
  ]);

  if (docsResult.error) throw docsResult.error;
  if (chatsResult.error) throw chatsResult.error;

  const docs = docsResult.data || [];
  const storageBytes = docs.reduce((sum, d) => sum + (d.file_size || 0), 0);
  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);

  res.status(200).json({
    success: true,
    documents: docs.length,
    chats: chatsResult.count || 0,
    summaries: docs.filter((d) => d.summary && d.summary.trim() !== "").length,
    storageBytes,
    storageMB: Number((storageBytes / 1024 / 1024).toFixed(2)),
    uploadsThisWeek: docs.filter((d) => new Date(d.created_at) >= weekAgo).length,
    recentDocuments: docs
      .slice(0, 5)
      .map(({ id, file_name, file_size, created_at }) => ({ id, file_name, file_size, created_at })),
  });
};

module.exports = { getDashboardStats };

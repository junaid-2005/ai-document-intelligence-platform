const supabase = require("../config/supabase");
const { parsePagination } = require("../lib/pagination");

const getHistory = async (req, res) => {
  const { page, limit, from, to } = parsePagination(req.query, {
    defaultLimit: 50,
    maxLimit: 100,
  });

  const { data, error, count } = await supabase
    .from("chat_history")
    .select("id, question, answer, created_at, document_id, documents(file_name)", {
      count: "exact",
    })
    .eq("user_id", req.user.id)
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) throw error;

  res.status(200).json({
    success: true,
    history: data || [],
    pagination: {
      page,
      limit,
      total: count ?? 0,
      totalPages: Math.max(1, Math.ceil((count ?? 0) / limit)),
    },
  });
};

module.exports = { getAllDocuments: getHistory };

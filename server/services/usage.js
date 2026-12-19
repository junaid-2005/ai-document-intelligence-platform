const defaultSupabase = require("../config/supabase");
const AppError = require("../lib/AppError");

const MESSAGES = {
  chat: "Daily AI chat limit reached. Try again tomorrow.",
  summary: "Daily AI summary limit reached. Try again tomorrow.",
};

/**
 * Atomically reserve one unit of daily usage (single SQL statement in
 * Postgres, so parallel requests cannot exceed the limit).
 * Returns the new count. Throws 429 when the limit is reached.
 */
const reserveUsage = async (userId, kind, limit, supabase = defaultSupabase) => {
  const { data, error } = await supabase.rpc("consume_usage", {
    p_user: userId,
    p_kind: kind,
    p_limit: limit,
  });

  if (error) throw error;
  if (data === null || data === undefined) {
    throw new AppError(429, MESSAGES[kind], "limit_reached");
  }

  return data;
};

/** Give a reserved unit back when the AI call fails. Never throws. */
const refundUsage = async (userId, kind, supabase = defaultSupabase) => {
  try {
    const { error } = await supabase.rpc("refund_usage", { p_user: userId, p_kind: kind });
    if (error) console.error("refundUsage failed:", error.message);
  } catch (error) {
    console.error("refundUsage failed:", error.message);
  }
};

module.exports = { reserveUsage, refundUsage };

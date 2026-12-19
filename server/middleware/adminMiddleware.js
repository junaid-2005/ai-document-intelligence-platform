const supabase = require("../config/supabase");
const AppError = require("../lib/AppError");

/** Must run after authMiddleware. Checks is_admin with the service role. */
const adminMiddleware = async (req, res, next) => {
  const { data, error } = await supabase
    .from("profiles")
    .select("is_admin")
    .eq("id", req.user.id)
    .maybeSingle();

  if (error) throw error;
  if (!data?.is_admin) throw new AppError(403, "Admin access required.", "forbidden");

  next();
};

module.exports = adminMiddleware;

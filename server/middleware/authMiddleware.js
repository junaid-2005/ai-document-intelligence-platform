const supabase = require("../config/supabase");
const AppError = require("../lib/AppError");

const authMiddleware = async (req, res, next) => {
  const header = req.headers.authorization;

  if (!header || !header.startsWith("Bearer ")) {
    throw new AppError(401, "No token provided.", "no_token");
  }

  const token = header.slice(7).trim();

  const {
    data: { user } = {},
    error,
  } = await supabase.auth.getUser(token);

  if (error || !user) {
    throw new AppError(401, "Unauthorized.", "unauthorized");
  }

  req.user = user;
  next();
};

module.exports = authMiddleware;

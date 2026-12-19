const env = require("../config/env");

const notFound = (req, res) =>
  res.status(404).json({ success: false, message: "Route not found.", code: "not_found" });

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  // body-parser errors (checked first: they also carry expose = true)
  if (err?.type === "entity.parse.failed") {
    return res
      .status(400)
      .json({ success: false, message: "Invalid JSON body.", code: "bad_json" });
  }
  if (err?.type === "entity.too.large") {
    return res
      .status(413)
      .json({ success: false, message: "Request body too large.", code: "too_large" });
  }

  // Errors we raised on purpose: safe to show.
  if (err?.expose) {
    return res
      .status(err.status || 400)
      .json({ success: false, message: err.message, code: err.code });
  }

  // multer (file upload) errors
  if (err?.name === "MulterError") {
    const tooLarge = err.code === "LIMIT_FILE_SIZE";
    return res.status(tooLarge ? 413 : 400).json({
      success: false,
      message: tooLarge ? "Maximum PDF size is 5 MB." : "Invalid file upload.",
      code: tooLarge ? "too_large" : "bad_upload",
    });
  }

  // Anything else is a bug or an upstream failure: log it, don't leak details.
  console.error(err);
  return res.status(500).json({
    success: false,
    message: env.isProd ? "Something went wrong. Please try again." : err?.message || "Server error",
    code: "server_error",
  });
};

module.exports = { notFound, errorHandler };

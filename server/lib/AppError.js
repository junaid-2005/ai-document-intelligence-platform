class AppError extends Error {
  constructor(status, message, code = "error") {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.expose = true; // safe to show to the client
  }
}

module.exports = AppError;

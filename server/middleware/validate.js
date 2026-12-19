const { z } = require("zod");
const AppError = require("../lib/AppError");

const firstIssue = (error) => {
  const issue = error.issues?.[0];
  if (!issue) return "Invalid request.";
  const field = issue.path?.length ? `${issue.path.join(".")}: ` : "";
  return `${field}${issue.message}`;
};

/** validate({ body, params, query }) with zod schemas. Replaces req values with parsed ones. */
const validate = (schemas) => (req, res, next) => {
  for (const part of ["params", "query", "body"]) {
    if (!schemas[part]) continue;
    const result = schemas[part].safeParse(req[part] ?? {});
    if (!result.success) {
      throw new AppError(400, firstIssue(result.error), "invalid_request");
    }
    if (part === "body") req.body = result.data;
    else req.validated = { ...(req.validated || {}), [part]: result.data };
  }
  next();
};

const idParam = (name) =>
  z.object({ [name]: z.coerce.number().int().positive("must be a positive number") });

module.exports = { validate, idParam, z };

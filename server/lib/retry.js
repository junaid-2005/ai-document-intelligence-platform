const isRetryable = (error) => {
  const status = error?.status || error?.code;
  if ([429, 500, 502, 503, 504].includes(Number(status))) return true;
  const msg = String(error?.message || "").toLowerCase();
  return (
    msg.includes("resource_exhausted") ||
    msg.includes("unavailable") ||
    msg.includes("overloaded") ||
    msg.includes("rate limit") ||
    msg.includes("fetch failed")
  );
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Retry transient failures with exponential backoff (800ms, 1.6s, 3.2s). */
const withRetry = async (fn, { retries = 3, baseMs = 800 } = {}) => {
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (error) {
      if (attempt >= retries || !isRetryable(error)) throw error;
      await sleep(baseMs * 2 ** attempt);
      attempt += 1;
    }
  }
};

module.exports = { withRetry, isRetryable };

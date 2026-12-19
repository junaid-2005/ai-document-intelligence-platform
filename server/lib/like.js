/** Escape LIKE wildcards so user input like "100%" or "a_b" is matched literally. */
const escapeLike = (value) => String(value).replace(/[\\%_]/g, (ch) => `\\${ch}`);

module.exports = { escapeLike };

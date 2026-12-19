/**
 * Split one page of text into chunks of AT MOST `size` characters, where
 * consecutive chunks share `overlap` characters. Chunk ends snap back to a
 * sentence or whitespace boundary when one exists near the end.
 */
const chunkPage = (text, { size = 1000, overlap = 200 } = {}) => {
  if (overlap >= size) throw new Error("overlap must be smaller than size");

  const clean = String(text || "")
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!clean) return [];
  if (clean.length <= size) return [clean];

  const chunks = [];
  let start = 0;

  while (start < clean.length) {
    let end = Math.min(start + size, clean.length);

    if (end < clean.length) {
      const window = clean.slice(start, end);
      const floor = Math.floor(size * 0.6);
      const boundary = Math.max(
        window.lastIndexOf(". "),
        window.lastIndexOf("\n"),
        window.lastIndexOf("? "),
        window.lastIndexOf("! "),
      );
      const space = window.lastIndexOf(" ");

      if (boundary >= floor) end = start + boundary + 1;
      else if (space >= floor) end = start + space;
    }

    const piece = clean.slice(start, end).trim();
    if (piece) chunks.push(piece);

    if (end >= clean.length) break;

    const next = end - overlap;
    start = next > start ? next : end; // always move forward
  }

  return chunks;
};

/**
 * pages: [{ page: 1, text: "..." }, ...]
 * returns: [{ page, index, text }] with a running index across the document.
 * Chunks never cross page boundaries so every chunk has one exact page number.
 */
const chunkPages = (pages, options = {}) => {
  const minChars = options.minChars ?? 20;
  const out = [];

  for (const { page, text } of pages) {
    for (const piece of chunkPage(text, options)) {
      if (piece.length < minChars) continue;
      out.push({ page, index: out.length, text: piece });
    }
  }

  return out;
};

module.exports = { chunkPage, chunkPages };

const AppError = require("../lib/AppError");
const env = require("../config/env");

const PDF_MAGIC = Buffer.from("%PDF-");

// pdfjs-dist is ESM-only, so it is loaded with a dynamic import (works from CommonJS).
let pdfjsPromise;
const loadPdfjs = () => {
  if (!pdfjsPromise) pdfjsPromise = import("pdfjs-dist/legacy/build/pdf.mjs");
  return pdfjsPromise;
};

/** Join pdf.js text items into lines, starting a new line when the baseline moves. */
const itemsToText = (items) => {
  let lastY;
  let text = "";
  for (const item of items) {
    if (!("str" in item)) continue;
    const y = item.transform?.[5];
    if (lastY !== undefined && y !== lastY) text += "\n";
    text += item.str;
    lastY = y;
  }
  return text;
};

/**
 * Parse a PDF once and return per-page text: { numPages, pages: [{ page, text }] }.
 * (Replaces pdf-parse, whose bundled 2018 PDF engine failed on some valid files
 * with "bad XRef entry".)
 */
const extractPages = async (buffer) => {
  const pdfjs = await loadPdfjs();

  const task = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    isEvalSupported: false,
    useSystemFonts: false,
    verbosity: 0,
  });

  try {
    const doc = await task.promise;
    const pages = [];

    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      pages.push({ page: i, text: itemsToText(content.items) });
      page.cleanup();
    }

    return { numPages: doc.numPages, pages };
  } finally {
    await task.destroy();
  }
};

/**
 * Validate the upload and return its parsed pages.
 * Rejects non-PDFs, oversized files, too many pages, and scanned PDFs.
 */
const parseAndValidatePdf = async (file) => {
  if (!file) throw new AppError(400, "PDF is required.", "no_file");

  if (file.mimetype !== "application/pdf") {
    throw new AppError(400, "Only PDF files are allowed.", "bad_type");
  }

  if (file.size > env.limits.maxPdfBytes) {
    throw new AppError(413, "Maximum PDF size is 5 MB.", "too_large");
  }

  if (!file.buffer || !file.buffer.subarray(0, 5).equals(PDF_MAGIC)) {
    throw new AppError(400, "File is not a valid PDF.", "bad_pdf");
  }

  let parsed;
  try {
    parsed = await extractPages(file.buffer);
  } catch (error) {
    console.error("PDF parse error:", error.message);
    throw new AppError(400, "Invalid or corrupted PDF file.", "bad_pdf");
  }

  if (parsed.numPages > env.limits.maxPdfPages) {
    throw new AppError(
      400,
      `Maximum ${env.limits.maxPdfPages} pages are allowed.`,
      "too_many_pages",
    );
  }

  const totalChars = parsed.pages.reduce((n, p) => n + p.text.trim().length, 0);
  if (totalChars < 50) {
    throw new AppError(
      400,
      "This PDF contains no selectable text. Please upload a text-based PDF.",
      "no_text",
    );
  }

  return parsed;
};

module.exports = { extractPages, parseAndValidatePdf };

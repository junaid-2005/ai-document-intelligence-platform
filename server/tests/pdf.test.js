require("./setup");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { extractPages, parseAndValidatePdf } = require("../services/pdf");

const fixture = (name) => fs.readFileSync(path.join(__dirname, "fixtures", name));
const asUpload = (buffer, overrides = {}) => ({
  mimetype: "application/pdf",
  size: buffer.length,
  buffer,
  originalname: "test.pdf",
  ...overrides,
});

test("extracts text per page with correct page numbers", async () => {
  const { numPages, pages } = await extractPages(fixture("sample.pdf"));
  assert.equal(numPages, 3);
  assert.equal(pages.length, 3);
  assert.match(pages[0].text, /Acme Corporation/);
  assert.match(pages[1].text, /two factor authentication/);
  assert.match(pages[2].text, /warranty period/);
  assert.equal(pages[1].page, 2);
  assert.doesNotMatch(pages[0].text, /warranty/);
});

test("accepts a valid text PDF", async () => {
  const parsed = await parseAndValidatePdf(asUpload(fixture("sample.pdf")));
  assert.equal(parsed.numPages, 3);
});

test("rejects a PDF with no selectable text", async () => {
  await assert.rejects(parseAndValidatePdf(asUpload(fixture("no-text.pdf"))), (e) => e.code === "no_text");
});

test("rejects non-PDF mimetype", async () => {
  await assert.rejects(
    parseAndValidatePdf(asUpload(Buffer.from("hello"), { mimetype: "text/plain" })),
    (e) => e.code === "bad_type",
  );
});

test("rejects a file that claims to be a PDF but is not", async () => {
  await assert.rejects(
    parseAndValidatePdf(asUpload(Buffer.from("MZ not a pdf at all"))),
    (e) => e.code === "bad_pdf",
  );
});

test("rejects files over 5 MB", async () => {
  await assert.rejects(
    parseAndValidatePdf(asUpload(fixture("sample.pdf"), { size: 6 * 1024 * 1024 })),
    (e) => e.status === 413,
  );
});

test("rejects a missing file", async () => {
  await assert.rejects(parseAndValidatePdf(undefined), (e) => e.code === "no_file");
});

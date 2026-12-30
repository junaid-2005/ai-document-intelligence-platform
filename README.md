# DocAI: AI Document Intelligence Platform

Upload a PDF, get an AI summary, and chat with it. Every answer is grounded in the document and **cites the page it came from**.

**Live demo:** https://ai-document-intelligence-platform-azure.vercel.app &nbsp;|&nbsp; **Stack:** React, Node.js/Express, PostgreSQL + pgvector (Supabase), Gemini API

## How it works

```mermaid
flowchart LR
  U[React client] -->|JWT| A[Express API]
  A -->|verify token| SA[Supabase Auth]
  A -->|PDF| ST[(Supabase Storage)]
  A -->|per-page text| C[Chunker<br/>1000 chars, 200 overlap]
  C -->|batched| E[Gemini embeddings]
  E --> V[(pgvector<br/>document_embeddings)]
  U -->|question| A
  A -->|embed question| E
  V -->|top 8 by cosine similarity| A
  A -->|labelled excerpts| G[Gemini]
  G -->|answer with p. N citations| U
```

**Upload pipeline:** validate (type, magic bytes, 5 MB, 50 pages, text present) → parse once per page → short AI summary → chunk each page (≤1000 characters, 200 overlap, chunks never cross pages so each has one exact page number) → embed in batches with retry/backoff → store in pgvector. If any step fails, everything is rolled back so a user is never left with a half-processed document.

**Chat pipeline:** reserve one unit of the daily quota atomically → embed the question → cosine-similarity search (`<=>`, top 8, threshold 0.15) inside that document → build a prompt where each excerpt is labelled with its page → Gemini answers using only those excerpts and cites `[p. N]` → the API returns the answer plus the retrieved sources (with the cited ones flagged). Quota is refunded if the AI call fails or nothing relevant is found.

## Features

- Page-level citations, shown under each answer with the supporting snippets
- Hybrid search across your documents: semantic (embeddings) plus exact keyword
- AI summaries (short on upload, structured on regenerate)
- Persistent chat history (paginated), reply-to-answer threads
- Per-user daily quotas (15 chats, 5 summaries), enforced atomically in Postgres
- Admin dashboard with aggregated, paginated user stats
- Supabase Auth (JWT) with admin role checks done server-side

## Security

- **Row-level security** on every table; the browser can only read its own rows. Users cannot edit `is_admin` (see `server/sql/001_upgrade.sql`).
- Service-role key and Gemini key live only on the server; RPC functions are executable only by the service role.
- Admin routes verified server-side (`authMiddleware` → `adminMiddleware`).
- `helmet`, per-IP rate limits (general, AI, uploads), 100 KB JSON body limit, zod validation on all inputs, production errors never leak internals.
- Prompt-injection hardening: document text is passed as labelled, untrusted data.
- LIKE wildcards are escaped in keyword search.

## API

| Method | Route | Notes |
| --- | --- | --- |
| POST | `/api/documents/upload` | multipart field `file` |
| GET | `/api/documents` | list with signed URLs |
| DELETE | `/api/documents/:id` | removes file, chunks, embeddings, chat |
| POST | `/api/chat/:documentId` | `{ question, replyTo? }` → `{ answer, sources[], remainingChats }` |
| POST | `/api/summary/:documentId` | regenerate structured summary |
| GET | `/api/search?query=` | hybrid semantic + keyword |
| GET | `/api/history?page=&limit=` | paginated |
| GET | `/api/dashboard` | per-user stats |
| GET | `/api/admin/dashboard?page=&limit=` | admin only |
| GET | `/health` | liveness |

Errors are JSON: `{ "success": false, "message": "...", "code": "limit_reached" }` with proper status codes (400, 401, 403, 404, 409, 413, 429, 502).

## Run locally

Requires Node 22.13+.

```bash
# 1. Database: paste server/sql/001_upgrade.sql into Supabase -> SQL Editor -> Run
# 2. Server
cd server
cp .env.example .env     # fill in SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GEMINI_API_KEY
npm install
npm run dev
# 3. Client (new terminal)
cd client
cp .env.example .env     # VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_API_URL=http://localhost:5000/api
npm install
npm run dev
```

Or with Docker: `docker compose up --build`.

## Tests

```bash
cd server && npm test
```

Covers chunking limits and overlap, real multi-page PDF parsing with page numbers, rejection of scanned/invalid PDFs, citation parsing, atomic quota logic under 10 parallel requests, retry/backoff, validation, error handling, and HTTP auth on every route. CI (GitHub Actions) runs the server tests, the client build and both Docker builds.

## Evaluation

Retrieval quality is measured, not assumed. `server/eval/run-eval.js` sends a question set to the real API and reports:

- **Answer accuracy:** expected key facts present in the answer
- **Retrieval hit rate:** the page containing the answer was retrieved
- **Citation accuracy:** the model cited the correct page
- **Abstain accuracy:** questions not in the PDF are refused instead of guessed
- **Latency:** median and p95

```bash
cd server
cp eval/questions.example.json eval/questions.json   # write ~30 questions about your test PDF
CHAT_DAILY_LIMIT=500 npm start                       # terminal 1
npm run eval                                         # terminal 2
```

**Latest run (December 2026):** 36 questions about a 9-page project report (30 with an answer in the document, 6 without), sent to the real pipeline (Supabase pgvector + Gemini).

| Metric | Result |
| --- | --- |
| Answer accuracy (30 answerable questions) | 100% (30/30) |
| Retrieval hit rate (the answer's page was retrieved) | 96.7% (29/30) |
| Citation accuracy (the answer cited the right page) | 96.7% (29/30) |
| Refusal accuracy (6 questions not in the document) | 100% (6/6) |
| Latency per answer | median 3.3 s, p95 4.7 s |

The question set is in [`server/eval/questions.json`](server/eval/questions.json) and the raw answers in [`server/eval/results.json`](server/eval/results.json). The questions were written by the author from the same document, so this is a sanity benchmark rather than an independent one.

## Known limitations

- Free plan: one active PDF per user, 5 MB, 50 pages, text-based PDFs only (no OCR).
- Chunks do not span page boundaries, so a fact split across two pages can be missed.
- Brute-force vector search per document (no ANN index); fine at this size (hundreds of chunks per document).
- Free-tier hosting cold starts add latency to the first request.


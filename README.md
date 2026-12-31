# VeriDoc RAG

[![CI](https://github.com/jeretgit/veridoc-rag/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/jeretgit/veridoc-rag/actions/workflows/ci.yml)

**Local-First Verifiable Document Q&A.** Upload your PDF, DOCX, Markdown, and text files, ask
questions, and get answers that are traceable to the exact page or logical section they came from —
running entirely on your own machine.

VeriDoc RAG is a full-stack retrieval-augmented generation system built as a monorepo. Every byte of
your documents, every embedding, and every model call stays on localhost; no document text is ever
sent to a third-party API unless you explicitly switch the provider to an OpenAI-compatible endpoint.

---

## Overview

| | |
|---|---|
| **Data privacy** | Documents, vectors, and inference all stay local through Docker + Ollama. |
| **Page-level provenance** | Every answer cites numbered sources as `[1] file.pdf · p.3 · 72%`, with the retrieved snippet one click away. |
| **Two-layer anti-hallucination** | A similarity floor short-circuits retrieval misses before the model is ever called; a strict grounding prompt forbids answering outside the retrieved context. |
| **Runtime tuning** | Chat model, top-K, similarity threshold, and chunk size are adjustable from the UI and persisted in `localStorage`. |
| **Installable** | Runs as a standalone desktop window via PWA install in Chrome, Edge, or Safari. |

Typical use case: reading a specification, policy handbook, or paper collection you cannot upload to
a cloud service, while keeping the ability to check every claim against its source page.

---

## Architecture

```
┌──────────────────────────────────────────────────────────────────────────────┐
│  Browser / installed PWA  (Angular 19 standalone, signals, pure CSS)         │
│    • Document library: upload, status, scope selection, re-ingest, delete     │
│    • Verifiable Q&A: pinned composer, scrollable feed, expandable citations   │
└──────────────────────────────────┬───────────────────────────────────────────┘
                                   │  same-origin fetch
                                   ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│  Nginx  (frontend container, port 4200)                                      │
│    • serves the built SPA   • proxies /api/ → Spring Boot                     │
│    • client_max_body_size 25m · proxy_read_timeout 180s for slow local models  │
└──────────────────────────────────┬───────────────────────────────────────────┘
                                   │  /api/**
                                   ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│  Spring Boot 3.4 · Java 17  (backend-java, port 8080)                        │
│    • Document CRUD, multipart upload, status state machine                    │
│    • Flyway migrations, JPA validate-only, Actuator health                    │
│    • Chat gateway: forwards questions, maps snake_case ↔ camelCase DTOs       │
└──────────────────────────────────┬───────────────────────────────────────────┘
                                   │  /internal/*  (HTTP/1.1, 120 s read timeout)
                                   ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│  FastAPI · Python 3.12  (ai-service-python, port 8000, internal only)        │
│    • Strategy parsers for PDF / DOCX / Markdown / text + windowed chunking   │
│    • Pluggable EmbeddingProvider / LLMProvider (Ollama or OpenAI-compatible)  │
│    • Vector search, grounding-prompt assembly, citation shaping              │
└──────────────────────────────────┬───────────────────────────────────────────┘
                                   │
              ┌────────────────────┴────────────────────┐
              ▼                                         ▼
┌───────────────────────────────┐        ┌──────────────────────────────────┐
│  PostgreSQL 16 + pgvector      │        │  Ollama (host machine)           │
│    documents / document_chunks │        │    nomic-embed-text (embeddings) │
│    embedding vector(768)       │        │    llama3.1:8b (generation)      │
└───────────────────────────────┘        └──────────────────────────────────┘
```

**Ingestion path:** upload → Java validates the extension and stores the file on a shared volume →
status `PROCESSING` → Python selects a parser strategy by extension, then chunks per page or logical
segment → embeddings are written to pgvector in one transaction → status `READY`. Failures never
roll back the stored document: the row becomes `FAILED` with a reason and can be re-ingested.

**Query path:** question → embedding → cosine search restricted to `READY` documents above the
similarity floor → if nothing qualifies, a refusal is returned **without calling the model** →
otherwise a numbered context block is assembled and each `[n]` marker resolves back to file, page,
chunk, and score.

---

## Key Engineering Features

**Flyway-managed schema.** `V1__init_documents_and_chunks.sql` owns the `documents` and
`document_chunks` tables, including the pgvector extension. Hibernate runs in `validate` mode, so the
entity model can never silently drift from the database.

**Cross-container shared storage.** The host directory `./data/uploads` is bind-mounted into both the
Java and Python containers at `/app/uploads`. Java writes the bytes once; Python reads the same path —
no document content travels over HTTP.

**Two-stage anti-hallucination.** Retrieval is filtered by cosine similarity *before* generation, so an
off-topic question returns `grounded: false` with no citations and costs zero tokens. When context does
exist, a five-rule system prompt restricts the model to that context, requires `[n]` markers, and
instructs it to state insufficiency rather than guess. Answers come back in the question's language.

**Strategy-pattern providers.** `EmbeddingProvider` and `LLMProvider` are abstract base classes with a
factory keyed on `LLM_PROVIDER`. Ollama (`/api/embed`, `/api/chat`) and any OpenAI-compatible backend
(`/embeddings`, `/chat/completions`) are interchangeable by configuration alone — including a
per-request model override, so the model can be switched from the UI without a restart.

**Idempotent ingestion.** Chunk replacement is a delete-then-insert inside a single transaction, so
re-running ingestion on the same document cannot duplicate chunks. Retries and chunk-size experiments
are safe by construction.

**Signal-based reactive workspace.** The Angular 19 frontend is dependency-free: `signal` / `computed`
state, a `localStorage`-backed settings store seeded from the server defaults, and CSS custom
properties. The shell is a locked `100dvh` flex column, so the composer stays pinned and the transcript
is the only scroll container.

**PWA installability.** A web manifest, vector plus raster icons, and a deliberately minimal service
worker make the app installable as a standalone window. The worker performs no precaching and never
intercepts `/api/`, so answers are always live.

---

## Quick Start

### Prerequisites

- **Docker Desktop** with Compose v2
- **Ollama** running on the host, with both models pulled:

  ```bash
  ollama pull nomic-embed-text     # 768-dim embeddings
  ollama pull llama3.1:8b          # default chat model
  ```

### Launch

```bash
git clone https://github.com/jeretgit/veridoc-rag.git
cd veridoc-rag

./start.sh      # macOS / Linux
start.bat       # Windows
```

`start.sh` copies `.env.example` to `.env` on first run, builds all four containers, and prints the
access URLs. Then open:

- **App:** http://localhost:4200
- **Backend health:** http://localhost:8080/api/health

Confirm the stack is wired end to end — the payload should report every subsystem:

```bash
curl -s http://localhost:8080/api/health
```

### Access from another device (LAN)

The frontend is published on the host's `FRONTEND_PORT` (default `4200`), so a phone or a second
laptop on the same network can open `http://<your-lan-ip>:4200`. `start.sh` prints the detected
address. Note that PWA installation requires a secure context: it is offered on `localhost` out of the
box, but over a plain-HTTP LAN address the browser withholds the install prompt.

### Install as a desktop app (PWA)

1. Open http://localhost:4200 in **Chrome** or **Edge**.
2. Click the **install** icon in the address bar (or *Menu → Cast, save and share → Install page as app*).
3. VeriDoc opens in its own frameless window and appears in your launcher or dock.

In **Safari** on macOS 14+, use *File → Add to Dock*.

---

## API Endpoints

Application routes are served by Nginx under `/api/` on port `4200` and proxied to Spring Boot.

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/health` | Aggregated status of backend, database, AI service, and real Ollama/embedding readiness |
| `POST` | `/api/documents` | Upload a PDF, DOCX, MD, or TXT file (`multipart/form-data`, field `file`; ≤ 20 MB) and ingest it |
| `GET` | `/api/documents` | List documents, newest first |
| `GET` | `/api/documents/{id}` | Fetch one document, including counts and failure reason |
| `POST` | `/api/documents/{id}/ingest` | Re-ingest with optional `chunkSize` / `chunkOverlap` |
| `DELETE` | `/api/documents/{id}` | Delete the document and cascade its chunks |
| `POST` | `/api/chat/query` | Grounded Q&A; returns `answer`, `grounded`, `modelUsed`, `citations[]` |
| `GET` | `/api/system/config` | Server defaults plus models detected from Ollama |

`/api/health` performs a real Ollama `/api/tags` probe with a short timeout and reports
`ollamaStatus`, `embeddingModelReady`, and `ollamaError` alongside the existing service statuses.

Internal Python routes (`/internal/ingest`, `/internal/query`, `/internal/config`) are not published to
the host; they are reachable only from the Java container.

<details>
<summary><strong>Example: ask a question</strong></summary>

```bash
curl -X POST http://localhost:8080/api/chat/query \
  -H "Content-Type: application/json" \
  -d '{
    "question": "What embedding model does this project use by default?",
    "topK": 5,
    "minScore": 0.55
  }'
```

```json
{
  "answer": "The project uses nomic-embed-text by default [1].",
  "grounded": true,
  "modelUsed": "llama3.1:8b",
  "citations": [
    {
      "documentId": "…",
      "fileName": "handbook.pdf",
      "pageNumber": 2,
      "chunkIndex": 3,
      "score": 0.7686,
      "snippet": "The default embedding model is nomic-embed-text…"
    }
  ]
}
```

An unrelated question returns `grounded: false` with an empty `citations` array.

</details>

---

## Testing

Both services carry unit suites that run without a database, a model, or Docker.

```bash
# Java — JUnit 5 + MockMvc + Mockito
cd backend-java && mvn test

# Python — pytest with mocked providers and connections
cd ai-service-python
pip install -r requirements.txt
pytest

# Frontend — the production build must compile clean
cd frontend-angular && npm ci && npx ng build --configuration production
```

| Suite | Coverage |
|---|---|
| Java (32 tests) | Upload validation, delete semantics, ingest status transitions, chat controller and client mapping, system-config gateway |
| Python (33 tests) | Page-aware chunking and overlap windows, blank-page handling, grounded prompt assembly, refusal short-circuit, config endpoint degradation |

---

## Configuration

Copy `.env.example` to `.env` and adjust as needed. The values that most affect answer quality:

| Variable | Default | Notes |
|---|---|---|
| `LLM_PROVIDER` | `ollama` | `ollama`, or `openai` for any OpenAI-compatible endpoint |
| `OLLAMA_BASE_URL` | `http://host.docker.internal:11434` | Ollama URL as seen from the AI container; override for remote Ollama |
| `CHAT_MODEL` | `llama3.1:8b` | Overridable per request from the Settings drawer |
| `EMBEDDING_MODEL` | `nomic-embed-text` | Changing it requires re-ingesting documents |
| `MIN_SIMILARITY_SCORE` | `0.35` | Legacy transitional default for the old `nomic-embed-text` setup; will be calibrated against the Step 1 evaluation set (0.50–0.60 was the earlier recommendation) |
| `TOP_K` | `5` | Chunks retrieved per question |
| `CHUNK_SIZE` / `CHUNK_OVERLAP` | `600` / `100` | Applied on upload or re-ingest |

---

## Project Layout

```
veridoc-rag/
├── backend-java/          Spring Boot 3.4 · Java 17 · Flyway · JPA
├── ai-service-python/     FastAPI · parser/LLM strategies · pgvector
├── frontend-angular/      Angular 19 standalone · signals · PWA assets
├── db/init.sql            Creates the pgvector extension on first boot
├── docker-compose.yml     Four services, one shared upload volume
├── .env.example           All tunables with documented defaults
└── start.sh / start.bat   One-command launch for macOS/Linux and Windows
```

## License

No license has been declared for this repository yet. Until one is added, the code is
all-rights-reserved by the author.

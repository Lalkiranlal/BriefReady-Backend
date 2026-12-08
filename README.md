# BriefReady Backend

**Express + TypeScript API for BriefReady**

This service powers BriefReady's structured brief analysis, deterministic Zero-Assumption guardrails, conversational scoping assistant, document parsing (`.docx`, `.pdf`, `.md`, `.txt`, `.csv`), and brief export (`.docx`, `.pdf`).

---

## API Endpoints

- `GET /health` — Service health check.
- `POST /api/analyze` — Runs a structured 8-dimension, 5-perspective audit on `rawRequest`, enforces verbatim-quote verification, computes weighted readiness & PM Go/No-Go gates, and caches identical requests (`30m` TTL, bypassable via `forceRefresh: true`).
- `POST /api/chat` — Conversational scoping assistant grounded in the current brief, uploaded files, intentional blocker notes, and past session context; detects when follow-up updates or re-evaluation should trigger a fresh audit.
- `POST /api/parse-document` — Extracts text from uploaded `.docx`, `.pdf`, `.md`, `.txt`, and `.csv` files (`10 MB` limit).
- `POST /api/export-document` — Exports updated briefs to formatted `.docx` or `.pdf` files.

---

## Setup & Scripts

```bash
cp .env.example .env   # Configure your AI provider API key(s) and CORS_ORIGIN
npm install
npm run dev            # http://localhost:4000
npm run build          # Compile TypeScript to dist/
npm start              # Run compiled server (node dist/server.js)
```

---

## License

Copyright (c) 2026 Kiran Lal K (BriefReady). All Rights Reserved. See [LICENSE](./LICENSE).

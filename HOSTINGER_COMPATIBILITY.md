# Foundix Academy LMS — Hostinger Web Hosting Compatibility

Checked against Hostinger's published documentation on 2026-12-12. Limits change; re-check the pages below for **your** plan before go-live.

- Node.js limits: https://www.hostinger.com/support/hostinger-node-js-limits-for-web-and-cloud-plans/
- Plan parameters: https://www.hostinger.com/support/6976044-parameters-and-limits-of-hosting-plans-in-hostinger/
- Supported Node versions / deployment: https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/
- MySQL connection errors: https://www.hostinger.com/support/?p=1268

## 1. Platform constraints

| Constraint | Hostinger Web Hosting (Business / "Unlimited", v6) | Impact on this LMS |
|---|---|---|
| Node.js availability | Business/Unlimited and Cloud plans (not Single/Premium per current docs) | **Confirm your plan.** |
| Node.js versions | 18.x, 20.x, 22.x, 24.x | Target **Node 22 LTS**; `"engines": {"node": ">=20 <25"}` |
| CPU / RAM | 2 cores / 3 GB (shared by all sites on the plan) | Keep the app lean; budget ≈ 300–500 MB |
| Process limit (NPROC) | 120 processes **and threads**, shared by all sites; exceeding it → 503 | One Express process (~11 threads). `domain` and `www.domain` each spawn a process → redirect `www` at DNS/hPanel level. No `cluster`, no worker threads. |
| Entry processes | 60 concurrent | Fine for an institute-sized LMS; avoid long requests |
| Request timeout | **120 s per request** | No long synchronous reports/imports; chunk them |
| Inbound WebSockets | **Not supported** | No Socket.IO/live push. Keep HTTP polling (already used). |
| Background workers | **Not supported** (stopped on deploy/restart) | No queues, no `setInterval` jobs inside the app. Use Hostinger **cron jobs**. |
| Docker / Redis / Python | Not available | No Redis rate-limit/session store; Python backend cannot run → migrate to Node |
| Custom ports | Not allowed | Listen on `process.env.PORT` only |
| MySQL | Database size 3 GB; **75 connections per DB user** | mysql2 pool `connectionLimit: 10`; always release connections |
| Disk / inodes | 50 GB / 600,000 inodes | Uploaded files need a size/type policy; `node_modules` consumes inodes |
| Builds | Separate, higher limits; very long builds can fail | Keep build = `npm ci && npm run build` |

## 2. Module-by-module compatibility

Legend: ✅ compatible as is · 🟡 works, change recommended · 🔴 must change

| Module | Current implementation | Hostinger compatibility | Required modification | Alternative solution |
|---|---|---|---|---|
| Backend runtime | Django + DRF + gunicorn (Python) | 🔴 Python services not supported | Re-implement on Node 22 + Express + mysql2 (Phase 2) | — |
| Frontend hosting | Vite SPA, separate deploy | ✅ | Build with Vite; served by the Express app (`express.static` + SPA fallback) so one Node app hosts both | Upload `dist/` to `public_html` as static site + API as Node app on a sub-domain (uses 2 site slots, needs CORS) |
| Authentication (JWT) | SimpleJWT, tokens in localStorage | ✅ stateless | Node `jsonwebtoken`; rotate refresh tokens; store refresh-token hashes in a new table for logout/revocation | Stateless refresh only (no revocation) |
| Password hashes | Django PBKDF2-SHA256 | 🟡 | Verify PBKDF2 with Node `crypto`, upgrade to bcrypt (`bcryptjs`, pure JS — no native build) on successful login | Keep PBKDF2 permanently (Node supports it natively) |
| Login rate limiting | none | ✅ (no Redis) | `express-rate-limit` with in-memory store (single process ⇒ accurate) | DB-backed counter table if multiple processes are ever used |
| Users / roles / permission matrix | DRF viewsets | ✅ | Port 1:1 | — |
| Students / Staff / Courses / Batches / Enrollment / Schedule / Notes / Assessments / Certificates / Announcements CRUD | DRF viewsets, full-list responses | ✅ | Port 1:1 + server-side pagination/search/sort/filter | — |
| Syllabus tree + paste-outline import | single transaction | ✅ (sub-second) | Port; cap outline size (e.g. 2,000 lines) | — |
| Attendance bulk / closure sync / note upsert | transactions | ✅ | Port; add the input validation missing today | — |
| Fees & payments | row lock (`SELECT … FOR UPDATE`) | ✅ InnoDB supports it | Port in a transaction | — |
| Live "Join class" window | `/live/` polled every 30 s per open tab; N+1 queries | 🟡 no WebSockets | Keep polling (HTTP is allowed); rewrite as 3 set-based queries; pause polling when tab hidden; add `Cache-Control: private, max-age=15` | Increase poll interval to 60 s outside class hours |
| Dashboards | Browser downloads every table, computes in JS | 🟡 heavy on mobile & bandwidth | Server-side aggregate endpoints per role (`/api/dashboard/admin|trainer|student`) with SQL `COUNT/SUM/GROUP BY` | — |
| Reports (8) | computed in browser from full tables | 🟡 | Server-side report endpoints, paginated; each well under 120 s | For very large exports: cron-generated file downloaded later |
| PDF / Excel export | client-side jsPDF / SheetJS | ✅ no server load | Keep; export uses server "all filtered rows" endpoint capped (e.g. 10,000 rows) | — |
| Excel import (students) | 1 POST + 1 full GET per row, up to 500 | 🟡 ~1,000 requests | New `POST /students/import` bulk endpoint, client sends chunks of ≤200 rows, each chunk in one transaction (seconds, far below 120 s) | — |
| Certificates PDF | client-side jsPDF | ✅ | Keep | Server-side PDF (pdfkit) only if verification links/QR are wanted |
| File uploads (new) | none today — materials are links | 🟡 persistent storage needs care | Multer → disk, stored **outside** the deploy directory (e.g. `~/domains/<domain>/uploads/` — verify path on your account), served via authenticated download route; type/size limits | Keep materials as external links (Google Drive/YouTube) — zero storage |
| Assignment submissions (new, optional) | not implemented | ✅ if built as request/response | New table + upload route; size limit (e.g. 10 MB) | — |
| Email / notifications | none | — | If added: send via SMTP (Hostinger mail) inside the request or batched by cron | Third-party API (Brevo, SES) |
| Scheduled tasks | none today | ✅ cron available | Future examples: mark overdue fees, auto-complete batches past end date, nightly DB backup, purge expired refresh tokens → `node scripts/<job>.js` via hPanel cron | HTTPS cron hitting a secret-protected endpoint |
| Logging | Django defaults | 🟡 | `pino` JSON logs to stdout + rotating file in a `logs/` dir outside the deploy dir | — |
| Bootstrap (admin & built-in roles) | Django `post_migrate` | 🔴 | `npm run db:bootstrap` (idempotent) | — |
| Schema migrations | Django migrations | 🔴 | Plain `.sql` migration files with paired rollback files, applied by a small runner (`npm run db:migrate`) or via phpMyAdmin | — |
| Third-party APIs | none (Meet links are plain URLs) | ✅ | — | — |
| PWA | none | ✅ static files | `vite-plugin-pwa` (service worker caches the app shell only, never API data) | — |
| Android (Capacitor) | none | ✅ (the app is a client of the API) | API must allow the `https://localhost` / `capacitor://localhost` origin via CORS | — |

**No module requires a VPS.** Only these would ever justify one: real-time push (inbound WebSockets), continuously running workers (video transcoding, queues), or traffic beyond the plan's process/connection limits.

## 3. Recommended production layout on Hostinger

```
Hostinger Node.js app (one website slot)
  entry:  backend/src/server.js     (listens on process.env.PORT)
  /api/*  → Express API
  /*      → frontend/dist (built React app, SPA fallback to index.html)
MySQL     → existing database (hPanel → Databases)
Cron      → optional scripts in backend/scripts/
Uploads   → directory outside the deploy folder (env UPLOAD_DIR)
```

Benefits: one process (respects NPROC), same origin (no CORS for the web app, cookie-friendly), one deploy.

## 4. Things to verify on your hPanel before go-live

1. The plan offers **Websites → Add website → Node.js app**.
2. Which deploy method you will use (GitHub repository or ZIP upload) and the build/start commands fields.
3. The absolute home path to use for `UPLOAD_DIR` and `LOG_DIR`, and that it survives a redeploy.
4. Database host name (often `localhost` from the same account), user, and whether it is MySQL or MariaDB.
5. Cron: whether `node` is on the cron PATH (else use the full path shown in hPanel, or a `curl` cron to a protected endpoint).

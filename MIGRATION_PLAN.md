# Foundix Academy LMS — Migration Plan

Companion to `PROJECT_AUDIT.md`, `DATABASE_AUDIT.md` and `HOSTINGER_COMPATIBILITY.md`.

> **Update 2026-12-13: decisions received.** These override the parts of this plan that assumed an existing database:
> - **No real data exists** → a fresh, clean schema (`docs/database/SCHEMA.md`). Parity testing against Django, password-hash conversion (D3) and the "preserve tables" rule no longer apply; **feature parity** with the original app still applies.
> - **Hosting:** domain `foundixacademy.com` (main site on Netlify). The LMS goes on a subdomain on Hostinger **Unlimited** web hosting, bought at go-live.
> - **Scale:** at most 2 concurrent batches × 20 students; classes 6 days/week, 1 hour.
> - **Recordings:** every class (online and offline) runs in a Google Meet created for the batch; recordings are saved automatically and attached to the class day; students must not be able to share them. This needs **Google Workspace Business Standard** (1 academy account, bought later) and a protected video service (AWS S3 + CloudFront or Bunny Stream, decided later).
> - **Local development:** Git, Node.js 24 and MariaDB 11.4 are installed; the repo has a baseline commit (D11 done).

## 1. Guiding rules

1. **Nothing is deleted.** The Django backend stays in the repo, untouched, until the Node backend has passed parity testing. Then it is moved (not deleted) to `legacy/django-backend/` — only with your OK.
2. **Same database, same tables, same rows.** No table is renamed or dropped. Schema changes are additive only, shipped as `NNN_name.up.sql` + `NNN_name.down.sql`, tested on a copy first.
3. **Runnable after every step.** Each phase ends with the app working end-to-end.
4. **Work on a copy of the data.** All development and parity tests use a restored backup, never the live database.
5. **No fake data.** Dashboards show only real records.

## 2. Decisions needed from you (before Phase 2 starts)

| # | Decision | Options | My recommendation |
|---|---|---|---|
| D1 | Confirm the current database | MySQL / MariaDB / actually SQLite | Send the read-only checks in DATABASE_AUDIT §7. If the data is in SQLite, add a one-off SQLite→MySQL copy step. |
| D2 | Hostinger plan | Premium / Business / Cloud | Business or higher (needed for Node.js apps). |
| D3 | Password hash upgrade | (a) Verify Django PBKDF2, re-hash to bcrypt on login, store as `bcrypt$<hash>` (Django-readable if you ever roll back with `BCryptPasswordHasher` enabled) · (b) keep PBKDF2 forever | **(a)**. No user has to reset their password. |
| D4 | Token storage | (a) Access token in memory + refresh token in an httpOnly cookie (web) / secure storage (Android), rotation + server-side revocation (new table `auth_refresh_token`) · (b) keep localStorage | **(a)**. Fixes S4; needs one new table. |
| D5 | Assignment submissions | (a) Build: students upload work, trainers grade, real "pending/recent submissions" · (b) keep manual counts | Your call. It is a **new feature** (new table + uploads), not a migration. I suggest doing it after the redesign. |
| D6 | Material file uploads | (a) Allow PDF/slide uploads (Multer, size limit) · (b) links only | (a) with a 25 MB limit, stored outside the deploy folder. |
| D7 | Activity feed on admin dashboard | (a) Derived from latest real records (no schema change) · (b) new audit-log table | (a) now; (b) later if you need an audit trail. |
| D8 | Enrolment beyond batch capacity | block / warn only (current) | Warn only, to keep current behaviour. |
| D9 | "Leads" announcement audience (CRM leftover) | remove from the form / keep | Remove from the form only; existing rows stay. |
| D10 | Android application ID | placeholder `com.foundixacademy.lms` | Confirm or give yours. It cannot change after the first Play Store upload. |
| D11 | Git | `git init` now, commit current state as baseline | **Yes.** Makes every step reversible. |

## 3. Target structure (adapted to the existing repo)

```
lms-app/
  backend/                     ← existing Django files stay here until cut-over
    config/ core/ lms/ manage.py requirements.txt     (Django – untouched)
    package.json  .env.example (Node keys added, Django keys kept)
    src/
      app.js  server.js
      config/        env.js (zod-validated env), db.js (mysql2 pool), logger.js
      middleware/    auth.js, permissions.js (ScreenPermission port), scope.js, rateLimit.js, validate.js, errors.js, upload.js
      routes/        index.js + one file per resource
      controllers/   thin HTTP layer
      services/      business logic (codes, grading, fees, closures, syllabus import, live classes, dashboards)
      validators/    zod schemas per resource
      database/      migrations/*.up.sql|down.sql, migrate.js, bootstrap.js
      utils/         pagination.js, dates.js (Asia/Kolkata), passwords.js (pbkdf2+bcrypt), codes.js
    scripts/         cron jobs (none required at launch)
    tests/           parity + integration tests (vitest + supertest)
  frontend/          existing app, redesigned in place
  android/           Capacitor Android project (capacitor.config sets android.path = '../android')
  docs/deployment/  docs/database/
  legacy/            (later) archived Django backend
```

## 4. Phases

### Phase 0 — Safety net (½ day)
- `git init`, commit current code as `baseline`.
- You take a full `mysqldump` (DATABASE_AUDIT §8); restore it as `foundix_dev` locally (or a second Hostinger DB).
- Run the read-only schema checks; update DATABASE_AUDIT with any differences.
- Install locally: Node 22 LTS, MySQL 8 / MariaDB 10.11, (optional) Python 3.12 to run Django side-by-side for parity tests.

### Phase 1 — Audit ✅ (this delivery)

### Phase 2 — Node.js backend, contract-compatible (largest phase)
Goal: the **existing, unmodified frontend** works against the Node backend with identical behaviour.

1. Skeleton: Express, helmet, cors (allow-list), compression, pino, zod env validation, mysql2 pool (`dateStrings`, `timezone:'Z'`, `supportBigNumbers`, `charset:'utf8mb4'`, `connectionLimit:10`), central error handler mapping to the DRF error shape (`{detail}` / `{field:[msg]}`), 404/409 handling.
2. Auth: `/auth/login` (PBKDF2→bcrypt upgrade, updates `last_login`), `/auth/refresh`, `/auth/me`, `/auth/change-password`, `/auth/logout` (new). Rate limit login (e.g. 10 / 15 min per IP+username).
3. Permissions: port `is_admin`, `perms_of`, `ScreenPermission` (incl. lookup/read_screens/dashboard-reports rule) and `scoped()` as SQL `WHERE … IN (subquery)` clauses — one table-driven definition per resource, unit-tested against the matrix in PROJECT_AUDIT §2.2.
4. Generic resource engine: one config per table (columns, FKs, defaults, read-only fields, write screen, lookup flag, scope rules, default ordering, delete cascade/protect rules from DATABASE_AUDIT §3) → list/retrieve/create/update/patch/delete. **Every query parameterized** (`?` placeholders; column names only from the whitelist).
5. Business logic services B1–B14 (PROJECT_AUDIT §2.3) + the fixes F2–F7, F9 (retry on duplicate code), F11.
6. Custom actions: syllabus-import, attendance bulk, fees pay, closures sync, notes upsert, live classes (set-based), users, roles, team, system/status.
7. **Pagination/search/sort/filter added additively**: when `page` is present → `{count, page, page_size, results}`; when absent → plain array (today's contract). `search=`, `ordering=field|-field` (whitelisted), `<field>=value` filters.
8. Bootstrap script (Administrator role, first admin from env — **no default password**; refuses to run without `ADMIN_PASSWORD`), Trainer/Student role refresh.
9. **Parity testing**: run Django and Node against two copies of the same DB; a script replays the same requests as admin, a trainer, a student and a custom level and diffs the JSON. Every endpoint, every role, every error case. Results committed to `docs/database/parity-report.md`.
10. Serve `frontend/dist` from Express in production.

Exit criteria: parity report clean; existing UI fully usable on Node; Django no longer needed.

### Phase 3 — Additive DB migrations (on the dev copy first)
- `001_add_query_indexes` (DATABASE_AUDIT §6).
- `002_auth_refresh_token` (if D4a): `id, user_id, token_hash CHAR(64) UNIQUE, expires_at, revoked_at NULL, created_at, user_agent` — down: `DROP TABLE auth_refresh_token`.
- Feature tables only if approved (D5 `lms_assignment_submission`, D7b `lms_activity_log`).
Each `down.sql` reverses only what its `up.sql` added; no existing column/row is altered.

### Phase 4 — Design system
Tokens (colour, type scale, spacing, radius, shadow, motion durations), then components: Button, IconButton, Input/Select/DatePicker/Textarea with React Hook Form + Zod, Card, StatCard, DataTable (server-driven: debounced search, sort, filters, clear filters, pagination, skeleton, empty/error states, mobile card layout), Modal, SlideOver, ConfirmDialog, Toast (non-blocking, replaces the current centred popup), Tabs, Badge, Avatar, EmptyState, Skeleton, Sidebar/Drawer, Topbar, Charts wrappers. Rebrand to **Foundix Academy**. Reference site used for direction only; no copied assets.

### Phase 5–6 — Dashboards and every CRUD screen
- New aggregate endpoints `/api/dashboard/{admin,trainer,student}` and `/api/reports/:id` (SQL aggregates); the browser stops downloading whole tables. `loadAll()` is retired screen by screen; dropdowns use small `/lookup` endpoints.
- Migrate screens one module at a time onto the new DataTable/EntityPage (server pagination). Order: Students → Staff → Courses/Syllabus → Batches → Enrollment → Schedule → Attendance flow → Notes → Assignments → Assessments → Monitoring → Materials → Fees → Certificates → Announcements → Reports → Users/Levels → Settings.
- Fix F1, F12, F13 (bulk import endpoint), F14 along the way.

### Phase 7 — Responsive + PWA
Mobile drawer, touch targets ≥ 44 px, tables → stacked cards on small screens, responsive charts, `vite-plugin-pwa` (app shell only; API never cached).

### Phase 8 — Android (Capacitor)
`@capacitor/core`, `@capacitor/android`, `@capacitor/app` (hardware back button), `@capacitor/network`, `@capacitor/preferences`/secure storage for the refresh token, `@capacitor/filesystem` + share for downloads, `@capacitor/splash-screen`; app name **Foundix Academy**, ID per D10; icon/splash via `@capacitor/assets`. Docs: build, keystore creation, `./gradlew bundleRelease`, Play App Signing, testing tracks. Not called "Play Store ready" until a signed AAB is built and tested on devices and the Play Console checklist (privacy policy, data safety form, target API level) is complete.

### Phase 9 — Security & production hardening
Helmet + CSP, HSTS, strict CORS allow-list (web domain + Capacitor origins), upload validation (MIME sniffing, extension allow-list, size limits, random file names, no execution), password policy (≥ 8), error responses without stack traces, logs without secrets/tokens, backup + restore runbook.

### Phase 10–11 — Testing & deployment
Automated: unit (services, permissions), integration (supertest against a test DB), parity (Phase 2). Manual: role-by-role checklist, responsive checks, Android device test. Deliver `docs/deployment/hostinger.md` with exact steps and local run commands.

## 5. API contract evolution

| Aspect | Today (Django) | Phase 2 (Node, compatible) | Phase 5+ |
|---|---|---|---|
| List | array | array, or `{count,page,page_size,results}` when `?page=` | paginated everywhere |
| Errors | `{detail}` / `{field:[msg]}` | same | same + `code` field |
| Field names | snake_case | snake_case (frontend converts) | unchanged |
| Auth | Bearer access + refresh in body | same + `/auth/logout` | cookie (web) / secure storage (Android) refresh |
| Trailing slash | required | accepted with and without | — |

## 6. Rollback

| Stage | Rollback |
|---|---|
| Node backend live | Point the domain back to the Django deployment (or redeploy the previous Node release). The database is unchanged in shape, so Django keeps working. |
| Passwords upgraded to bcrypt | Add `django.contrib.auth.hashers.BCryptPasswordHasher` to Django `PASSWORD_HASHERS` and `pip install bcrypt` — users keep their passwords. |
| New indexes/tables | Run the matching `NNN_*.down.sql`. |
| Anything else | Restore the Phase 0 `mysqldump`. |

## 7. Risks

| Risk | Mitigation |
|---|---|
| Real schema differs from migrations | Phase 0 schema check before any code touches the DB |
| Cascade behaviour differs (Django emulated it) | Explicit cascade/protect table + delete tests per resource |
| Date/time-zone drift (DATE/TIME/UTC datetimes) | `dateStrings`, UTC connection, Asia/Kolkata helpers, parity tests at day boundaries |
| MariaDB JSON returned as text | defensive parse in the role repository |
| Shared-host process/connection limits | single process, pool of 10, no background timers |
| Scope regressions (a student seeing others' data) | permission matrix tests per role per endpoint |

## 8. Local run commands (once Phase 2 lands)

```bash
# backend
cd backend
cp .env.example .env          # fill DB_* and JWT secrets; never commit .env
npm install
npm run db:migrate            # applies pending additive migrations (dev copy!)
npm run db:bootstrap          # admin + built-in roles (idempotent)
npm run dev                   # http://localhost:8002/api

# frontend
cd frontend
cp .env.example .env          # VITE_API_URL=http://localhost:8002/api
npm install
npm run dev                   # http://localhost:5174
```

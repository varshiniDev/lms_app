# Foundix Academy LMS — Project Audit

Audit date: 2026-12-12 · Scope: every source file in `backend/` and `frontend/` · No code was changed during this audit.

> **Limits of this audit.** The machine it was done on has no Node.js, Python or MySQL client, no `backend/.env`, no `frontend/.env`, no `node_modules`, no database file and no SQL dump. So the app was **read, not run**, and the **live MySQL database was not inspected**. The schema in `DATABASE_AUDIT.md` is derived from the Django models and migrations, which define it exactly *if* the database was created by `python manage.py migrate`. Section 9 lists what is needed to confirm it against the real database.

---

## 1. Summary

| Item | Finding |
|---|---|
| Backend | **Django 5.0–5.1 + Django REST Framework + SimpleJWT** (Python). Two apps: `core` (auth, users, roles, permissions) and `lms` (all LMS data). ~1,000 lines of Python. |
| Frontend | **React 18 + Vite 5 + Tailwind 3 + React Router 6**, Axios, Recharts, lucide-react, jsPDF, SheetJS (xlsx). ~45 components/screens. |
| Database | Configurable: SQLite (default in `.env.example`), MySQL (via PyMySQL) or PostgreSQL. 17 LMS/core tables + 10 Django system tables. |
| Auth | JWT (access 60 min, refresh 7 days, no rotation, no revocation). Django PBKDF2-SHA256 password hashes in `auth_user`. |
| Roles | **Administrator** (system), **Trainer** and **Student** (built-in portal roles linked to a Staff/Student record), plus unlimited **custom user levels** with a per-screen View/Add/Edit/Delete matrix. |
| Hosting target (as written) | Render (gunicorn + whitenoise). Not Hostinger. |
| Tests | **None.** No backend or frontend tests exist. |
| Version control | The folder is **not a git repository**. |
| Brand | Still "Elysium Academy" (`frontend/.env.example`, `src/config/brand.js`, `public/logo.svg`). |

The application is **feature-rich and mostly coherent**. It is a generic "institute template" (leftovers from a sibling CRM template remain) that has been extended with a well-designed class-day workflow (attendance → syllabus closure → class notes) and a live "Join class" window. The biggest architectural limitation is that the **frontend downloads every table in full on login and does all filtering, pagination and dashboard maths in the browser**.

---

## 2. Backend architecture (Django)

```
backend/
  manage.py
  config/settings.py   env config, DB selection, SCREENS list, SYSTEM_ROLES, JWT, CORS, DRF defaults
  config/urls.py       /api/auth/*, /api/team/, /api/system/status/, includes core + lms routers
  core/
    models.py          Role, Profile
    permissions.py     is_admin, role_kind, linked_of, perms_of, ScreenPermission, IsAdminRole
    accounts.py        MeView, ChangePasswordView, TeamView, SystemStatus, RoleVS, UserVS
    api.py             build_serializer(), Base viewset (IntegrityError→400), next_code()
    serializers.py     BaseSerializer ("" → null), fk()
    exceptions.py      ProtectedError → 409
    apps.py            post_migrate: creates Administrator role + first admin user + Trainer/Student roles
    management/commands/dbinfo.py
  lms/
    models.py          15 models (see DATABASE_AUDIT.md)
    views.py           scoped(), ScopedVS, 16 viewsets, outline parser, LiveClasses
    urls.py            DefaultRouter
    migrations/0001–0003 (0003 seeds the "Full Stack Python with React" syllabus: 12 modules / 156 topics)
```

### 2.1 Complete API inventory

All paths are under `/api/` and **require a trailing slash**. All endpoints except login/refresh need `Authorization: Bearer <access>`.

**Auth & system**

| Method | Path | Who | Behaviour |
|---|---|---|---|
| POST | `auth/login/` | public | `{username,password}` → `{access,refresh}`. Inactive users rejected (401). `last_login` is **not** updated (SimpleJWT default). |
| POST | `auth/refresh/` | public | `{refresh}` → `{access}` (no rotation). |
| GET | `auth/me/` | any login | `{id, username, name, role, kind, is_admin, linked_id, linked_name, permissions}` |
| POST | `auth/change-password/` | any login | `{old_password,new_password}`; new ≥ 6 chars. |
| GET | `team/` | any login | All active users `{id,name}`. **Not used by the frontend.** |
| GET | `system/status/` | any login | `{system:"lms", database:"mysql"}` |
| GET | `/api/` | any login | DRF router index (side effect of `DefaultRouter`). |

**Users & roles (Administrator only)**

| Resource | Endpoints | Rules preserved in migration |
|---|---|---|
| `users/` | list, create, retrieve, update, partial_update, destroy | Password required on create, min 6. Role required. Trainer/Student roles must link to an existing Staff/Student; **one login per record**. Cannot disable or demote self. Cannot delete self. Response includes `role_name, role_kind, linked_name, last_login`. |
| `roles/` | list, create, retrieve, update, partial_update, destroy | `permissions` validated against `SCREENS`; add/edit/delete auto-add view. Built-in levels (Administrator, Trainer, Student) cannot be edited or deleted. `user_count` computed. Deleting a role still in use → 409 (PROTECT). |

**LMS resources** — each is a full CRUD viewset (`GET` list, `POST`, `GET/PUT/PATCH/DELETE {id}/`)

| Path | Model | Screen key for writes | Lookup (readable by any login)? | Extra actions |
|---|---|---|---|---|
| `courses/` | Course | courses | yes | `POST {id}/syllabus-import/` (needs courses:edit) |
| `topics/` | Topic | courses | yes | — |
| `staff/` | Staff | staff | yes | — |
| `students/` | Student | students | yes | — |
| `batches/` | Batch | batches | yes | — (validates: Online ⇒ meet_link required) |
| `enrollments/` | Enrollment | enrollment | yes | — |
| `attendance/` | Attendance | attendance | yes | `POST bulk/` (needs attendance:add). List limited to last `?days=` (default 90). |
| `sessions/` | ClassSession | schedule | yes | — |
| `materials/` | Material | materials | yes | — |
| `assignments/` | Assignment | assignments | no | — |
| `assessments/` | Assessment | assessments | no | — (grade auto-computed) |
| `fees/` | Fee | fees | no | `POST {id}/pay/` (needs fees:edit). `paid/status/last_payment_on` read-only; `balance` computed. |
| `certificates/` | Certificate | certificates | no | — (certificate_no auto) |
| `announcements/` | Announcement | announcements | yes | — |
| `closures/` | TopicClosure | syllabus | yes | `POST sync/` (needs syllabus:add) |
| `notes/` | ClassNote | notes | yes | `POST upsert/` (needs notes:add) |
| `live/` | (computed) | — | any login | Today's classes with join window |

Responses: plain JSON arrays/objects (no pagination, no envelope). Errors use the DRF shape: `{"detail": "..."}` or `{"field": ["msg"]}`. Foreign keys are exposed as `<name>_id`. Dates `YYYY-MM-DD`, times `HH:MM`, datetimes ISO-8601 in `Asia/Kolkata`.

### 2.2 Authorization model (must be reproduced exactly)

`ScreenPermission` (applies to every LMS endpoint):
1. Not logged in / inactive → 403/401.
2. **Admin** (`is_superuser` OR role `is_system`) → everything.
3. View has no `screen` (me, team, status, live) → allowed.
4. Needed action = custom action mapping (`bulk→add`, `pay→edit`, `sync→add`, `upsert→add`, `syllabus_import→edit`) else HTTP method (`GET→view, POST→add, PUT/PATCH→edit, DELETE→delete`). Allowed if the role grants it on that screen.
5. Otherwise, for safe (GET) requests only:
   - `lookup` viewsets → allowed (dropdown data);
   - portal roles (trainer/student) → denied;
   - custom roles with `read_screens` view, or with **Dashboard** or **Reports** view → allowed (read-only).

**Row-level scoping** (`scoped()` in `lms/views.py`) — applies only to Trainer/Student portal logins; custom levels and admin see all rows:

| Data | Student sees | Trainer sees |
|---|---|---|
| students | self | students enrolled in their batches |
| staff | instructors of their batches | self |
| courses / topics / materials | courses of their batches | courses they teach |
| batches | batches they are enrolled in | batches they teach |
| enrollments, attendance, sessions, assignments, closures, notes | own / their batches | their batches |
| assessments, fees, certificates | own | assessments of their batches; **no fees, no certificates** |
| announcements | Active, audience Everyone/Students | Active, audience Everyone/Staff |
| portal login with no linked record | nothing | nothing |

**Trainer write checks** (`ScopedVS._check`): writes must reference their own batch; materials only for courses they teach; student must be enrolled in that batch. For all roles: a closure's topic must belong to the batch's course.

**Built-in role permissions** (re-applied on every `migrate`):
- Trainer: dashboard/students/courses/batches/monitoring/announcements **view**; schedule/notes/assignments/assessments/materials **full**; attendance **view+add**; syllabus **view+add+delete**.
- Student: view-only on dashboard, courses, batches, schedule, attendance, syllabus, notes, monitoring, assignments, assessments, materials, fees, certificates, announcements.

### 2.3 Business logic inventory (to preserve 1:1)

| # | Logic | Where |
|---|---|---|
| B1 | Auto codes: `STU-0001`, `INS-001`, `CERT-00001` (next id, skip if taken) | `core/api.py next_code`, model `save()` |
| B2 | Assessment grade: ≥90 A+, ≥80 A, ≥70 B+, ≥60 B, ≥50 C, else F (from marks/max_marks) | `Assessment.save` |
| B3 | Fee status: Paid if total>0 and paid≥total; Partial if paid>0; else Pending — recomputed on every save | `Fee.save` |
| B4 | Fee payment: row lock, amount capped at balance, ≤0 rejected, Payment row created, `paid/mode/last_payment_on` updated | `FeeVS.pay` |
| B5 | Online batch requires a Meet link | `_batch_validate` |
| B6 | Attendance bulk: replace the whole roster for one batch+date in a transaction | `AttendanceVS.bulk` |
| B7 | Closure sync: ticked topics closed on date; topics closed that date but unticked are re-opened; other days untouched; only topics of the batch's course | `ClosureVS.sync` |
| B8 | Notes upsert: one note per batch per day | `NoteVS.upsert` |
| B9 | Syllabus outline import: `1.` module / `1.1` topic / `1.1.1` sub-topic, "12 topics" lines ignored, `mode=replace` clears tree, positions continue after existing items | `parse_outline`, `CourseVS.syllabus_import` |
| B10 | Live classes: Active batches within start/end dates; explicit sessions for today override the weekly pattern (`Mon,Wed,Fri` / `Mon-Fri`); Cancelled sessions hidden; states upcoming / joinable (15 min before) / live / ended; computed in `TIME_ZONE` (Asia/Kolkata) | `LiveClasses`, `parse_days` |
| B11 | `""` from forms → `null` (or dropped) for non-text fields | `BaseSerializer` |
| B12 | Unique conflicts → 400 "That record already exists…"; deleting a PROTECTed parent → 409 "still used by other records" | `Base.handle_exception`, `exceptions.handler` |
| B13 | First admin + Administrator role created after migrate; Trainer/Student role permissions refreshed | `core/apps.py` |
| B14 | Default values: see model defaults in DATABASE_AUDIT.md (e.g. `joined_on = today in Asia/Kolkata`) | models |

---

## 3. Frontend architecture (React)

```
frontend/src/
  main.jsx, App.jsx           routes (lazy-loaded), <Allow> screen guard, role-based Dash / Attendance
  config/                     brand.js, navigation.js (menu + role-specific labels), collections.js (18 endpoints), constants.js
  context/                    AuthContext (JWT in localStorage), ToastContext (centred popup)
  services/                   api.js (axios, camelCase⇄snake_case, 401 → refresh → retry), store.js (global client cache),
                              exporters.js (PDF/Excel), certificate.js (jsPDF certificate)
  hooks/                      useDb (useSyncExternalStore), useLookup, useRemote, useLive (polls /live/ every 30 s)
  lib/                        access.js (can/canSee/visibleNav), metrics.js, syllabus.js (tree, progress), format.js
  components/common/          EntityPage (config-driven CRUD), DataTable, Modal, FormFields, ImportModal, ExportMenu,
                              PermissionMatrix, ReportsPage, StatCard, MiniTable, Badge, Avatar, Pagination, PageHeader …
  components/layout/          AppShell, Sidebar (drawer on mobile), Topbar, LiveBanner
  components/lms/             SyllabusTree, TodayClasses
  components/charts/          ChartCard, Bars, Lines, Donut (Recharts)
  modules/auth                LoginPage
  modules/dashboard           LmsDashboard (admin/custom), TrainerDashboard, StudentDashboard
  modules/lms                 Students, Staff, Courses, Syllabus, Batches, Enrollment, Schedule, AttendanceCards,
                              AttendanceBatch, MyAttendance, SyllabusProgress, Notes, Assignments, Assessments,
                              Monitoring, Materials, Fees, Certificates, LmsReports (+ reportDefs.js: 8 reports),
                              CreateLoginModal, SyllabusImportModal
  modules/general             Users, UserLevels, Settings, Announcements
```

**Data flow.** After login, `AppShell` calls `loadAll()`, which GETs **all 18 collections in full** (attendance: last 120 days) into one in-memory store. Every screen, dashboard and report then filters/joins/aggregates in the browser. After any create/update the affected collection is re-downloaded; after any delete **all 18** are re-downloaded. This is simple and consistent, but it does not scale (see §6) and it conflicts with the requirement for API-level pagination/search/sort.

### 3.1 Screen / module inventory

| Route | Screen | Roles (default) | CRUD | Notes |
|---|---|---|---|---|
| `/` | Dashboard (3 variants) | all | read | Admin: students, active batches, attendance %, fees outstanding, low attendance, classes ahead, 4 charts, 4 mini-tables, today's classes. Trainer and Student variants. |
| `/students` | Students | admin, trainer (view) | full + Excel import + "Create student login" | |
| `/staff` | Instructors | admin | full + "Create trainer login" | |
| `/courses`, `/courses/:id/syllabus` | Courses, Syllabus tree | admin; trainer/student view | full; tree add/edit/delete/reorder/paste outline | |
| `/batches` | Batches | admin; portals view | full | Online (Meet) / Offline (room), days, times, capacity |
| `/enrollment` | Enrollment | admin | full | |
| `/schedule` | Class schedule | admin, trainer full; student view | full | |
| `/attendance` | Batch cards / My attendance | admin, trainer / student | — | |
| `/attendance/:batchId` | Class day workflow | admin, trainer | bulk save | attendance → topics closed → notes |
| `/syllabus` | Syllabus progress | all | view | |
| `/notes` | Class notes | admin, trainer full; student view | full | |
| `/assignments` | Assignments | admin, trainer full; student view | full | Submissions are **manually typed counts** |
| `/assessments` | Assessments / results | admin, trainer full; student view | full | |
| `/monitoring` | Progress monitoring | all | view | at-risk / on-track / excellent |
| `/materials` | Study materials | admin, trainer full; student view | full | **links only, no uploads** |
| `/fees` | Fees & payments | admin; student view | full + record payment | |
| `/certificates` | Certificates | admin; student view | full + PDF download (client-side) | |
| `/announcements` | Announcements | admin; portals view | full | |
| `/reports` | Reports (8) | admin | view + PDF/Excel | all computed in browser |
| `/users`, `/levels` | Users, User levels | admin only | full | permission matrix |
| `/settings` | Settings | all | change own password | |

Every list has search, sort, client-side pagination (10/25/50/100), filters, PDF/Excel export, view/edit/delete modals and delete confirmation — the **behaviour** exists; the redesign is mainly visual plus moving data work to the server.

---

## 4. Bugs and broken functionality found

| # | Severity | Location | Problem |
|---|---|---|---|
| F1 | Medium | `frontend/src/modules/lms/Enrollment.jsx:17` | Student dropdown label uses `s.studentId` (doesn't exist) → shows "Name (undefined)". Should be `s.studentCode`. |
| F2 | Medium | `backend/lms/views.py:185` (`FeeVS.pay`) | Non-numeric `amount` → `ValueError` → HTTP 500. Unknown fee id → `DoesNotExist` → 500. |
| F3 | Medium | `backend/lms/views.py:203` (`ClosureVS.sync`), `:162` (`?days=`) | Non-integer input → 500. |
| F4 | Medium | `backend/lms/views.py:166-175` (`AttendanceVS.bulk`) | `entries` not validated: any `student_id` (even not enrolled in the batch) and any `status` string are accepted; a bad id → IntegrityError → 500. A trainer can write attendance for students outside their batch. |
| F5 | Low | `ScopedVS._check` | On PATCH, only changed fields are validated, so a trainer can change an assessment's `student_id` to a student not in the batch (the enrolment check needs `batch` in the same request). |
| F6 | Low | `Assessment` | `marks` may exceed `max_marks` (no validation) → grade/percent > 100 %. |
| F7 | Low | `Fee` | `total` can be edited below `paid` → negative balance, status "Paid". |
| F8 | Low | `Batch.capacity` | Capacity is only shown in red in the UI; enrolment beyond capacity is not prevented (may be intentional — confirm). |
| F9 | Low | `next_code()` | Race condition: two simultaneous creates can compute the same code → second request gets a generic 400 "already exists". |
| F10 | Low | `core.Profile.linked_id` | Not a real foreign key. Deleting a Student/Staff leaves an active login pointing at nothing (it then sees no data). |
| F11 | Low | `auth/login/` | `last_login` never updated (SimpleJWT `UPDATE_LAST_LOGIN=False`), so the Users screen's last-login column is always empty. |
| F12 | Low | Announcements | Audience option **"Leads"** is a CRM leftover; no LMS login can ever see such announcements. |
| F13 | Low | `ImportModal` | Imports up to 500 rows as 500 sequential POSTs, each followed by a full re-download of the collection (≈1,000 requests). |
| F14 | Low | `api.js` | Default API URL `127.0.0.1:8000` but README/`.env.example` use port 8002; parallel 401s trigger one refresh call per request (no single-flight). |
| F15 | Info | Docs | README numbering skips §4; mentions CRM tables; `APP_NAME` "crm or lms" switch; `TeamView` comment about "Owner / Assigned to" — template leftovers. |

## 5. Unfinished / missing features (relative to the dashboards you described)

| Requested dashboard item | Supported by current data? | Notes |
|---|---|---|
| Total students, active courses, trainers, enrollments | Yes | |
| Revenue / pending payments | Yes | `lms_fee` + `lms_payment` (manual payments; no gateway) |
| Recent student registrations | Yes | `lms_student.joined_on` / id order |
| Course performance, enrollment analytics | Yes | from enrollments, assessments, attendance |
| Recent activities | **Partly** | No activity/audit log table. Can be derived from latest real records (new students, payments, certificates, closures, notes). A true audit trail needs a new table. |
| Trainer: assigned courses, active batches, today's classes, student progress | Yes | |
| Trainer: pending assignments, **recent student submissions** | **No** | `Assignment.submitted/total` are numbers typed by staff. There is no submission table and students cannot submit anything. |
| Student: enrolled courses, progress, continue learning, upcoming classes, announcements, certificates | Yes | "Continue learning" = next open syllabus topic / latest notes / materials |
| Student: **quiz performance** | **Partly** | Assessments (marks entered by staff) exist; there is no online quiz module. |
| File uploads/downloads | **No uploads exist** | Materials are URLs; certificates are generated in the browser. |

Nothing above will be silently added or removed — the new features (submissions, uploads, quizzes, audit log) are **listed as decisions** in `MIGRATION_PLAN.md`.

## 6. Duplicate code / structural issues

- Dashboards, reports and the Students/Monitoring screens each re-implement attendance % / average score / progress calculations over the full client-side dataset (`metrics.js` helps, but joins are repeated per screen). These should become server-side aggregate endpoints.
- `loadAll()` design: an admin's browser downloads every student, fee, assessment and 120 days of attendance on each login. Example: 300 students × 120 days ≈ 36,000 attendance rows (~3 MB JSON) before the first screen renders — slow on phones and wasteful on shared hosting.
- `LiveClasses` runs 2–3 queries per batch per call (N+1) and is polled every 30 s by every open browser tab.
- Inline one-line JSX with many statements per line makes components hard to maintain (style, not a bug).

## 7. Security findings

| # | Severity | Finding |
|---|---|---|
| S1 | **High** | Default admin credentials are hard-coded as a fallback (`core/apps.py:17`) **and published in README.md**. If `ADMIN_USERNAME/ADMIN_PASSWORD` were not set before the first migrate, the production admin password may still be the default. **Check and change it.** |
| S2 | **High** | `DJANGO_DEBUG` defaults to **True** when unset → insecure fallback secret key, `CORS_ALLOW_ALL_ORIGINS=True`, and Django debug pages. `ALLOWED_HOSTS` defaults to `*`. |
| S3 | High | No login rate limiting / lockout → password brute force is possible. Minimum password length is 6 with no other rules. |
| S4 | Medium | JWTs stored in `localStorage` (readable by any XSS). Refresh tokens are not rotated and cannot be revoked; **logout only clears the browser** — a stolen refresh token stays valid for 7 days. |
| S5 | Medium | "Lookup" endpoints (`students`, `staff`, …) are readable by **every** custom-level login regardless of its screen permissions → full student list with phone numbers/emails is exposed to, e.g., a "Front desk" level with no Students access. |
| S6 | Medium | F4 (attendance bulk writes unvalidated student ids). |
| S7 | Low | Weak security headers: `XFrameOptionsMiddleware` and CSRF middleware are not installed (CSRF is moot for Bearer-token APIs), no CSP, HSTS not configured (`SECURE_HSTS_SECONDS` unset). |
| S8 | Low | `team/` exposes every active user's name to students; `system/status/` exposes the DB engine. |
| S9 | Low | No structured logging, no error logging beyond Django defaults. |
| S10 | OK | SQL injection: all DB access goes through the Django ORM (parameterized). Passwords are hashed with PBKDF2-SHA256. `.env` is git-ignored. |

## 8. Dependencies that change for production on Hostinger

| Current | Why it must change | Replacement |
|---|---|---|
| Django, DRF, SimpleJWT, gunicorn, whitenoise, PyMySQL | Hostinger web hosting runs **Node.js only** (no Python services) | Express, mysql2, jsonwebtoken, bcryptjs, zod, helmet, cors, express-rate-limit, pino |
| Django PBKDF2 password hashes | bcrypt cannot read them | Node verifies PBKDF2 natively (`crypto.pbkdf2`) and re-hashes to bcrypt on next login — **no password resets needed** |
| `python manage.py migrate` bootstrap (admin, roles) | no Django | `npm run db:bootstrap` script (idempotent) |
| Native `bcrypt` npm package | needs a C++ build toolchain that may not exist on shared hosting | `bcryptjs` (pure JS, same hash format) |
| Separate frontend + backend deploys (Render) | Hostinger counts processes/websites | One Node app serves `/api` **and** the built React app (one process, no CORS) |
| Frontend libs | fine as is | add react-hook-form, zod, framer-motion (`motion`); Capacitor for Android |

## 9. What I still need from you

1. **Where is the data today?** `backend/.env.example` defaults to SQLite. Please confirm the production data is really in MySQL (host, version — MySQL or MariaDB) and whether it was created by `manage.py migrate`.
2. **A schema-only dump** (no personal data needed): `mysqldump --no-data --routines <db_name> > schema.sql`, plus row counts: `SELECT table_name, table_rows FROM information_schema.tables WHERE table_schema='<db_name>';` — and `SELECT app, name FROM django_migrations;`.
3. **Your Hostinger plan name** (Premium / Business / Cloud). Node.js web apps currently require **Business or higher**.
4. Answers to the decisions listed in `MIGRATION_PLAN.md §2`.

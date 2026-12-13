# Foundix Academy LMS — Database Audit

> **Update 2026-12-13:** no real data exists, so this audit of the original Django schema is kept for reference only. The new database design is `docs/database/SCHEMA.md`.

> **Source of truth used:** Django models (`backend/core/models.py`, `backend/lms/models.py`) and migrations (`core 0001–0002`, `lms 0001–0003`). The live MySQL database was **not** available during the audit. Everything below must be confirmed against `mysqldump --no-data` before any migration script runs (see §7).

## 1. Engine-specific notes (Django on MySQL / MariaDB)

| Django type | MySQL column | Node.js handling required |
|---|---|---|
| `BigAutoField` (all `id`) | `BIGINT AUTO_INCREMENT` | mysql2 `supportBigNumbers: true`; ids stay well within JS safe integers |
| `PositiveIntegerField` | `INT UNSIGNED` (+ `CHECK >= 0` on MySQL ≥ 8.0.16) | validate ≥ 0 in Zod |
| `DateField` | `DATE` | mysql2 **`dateStrings: true`** — otherwise JS shifts dates by the server time zone |
| `TimeField` | `TIME(6)` | format as `HH:MM` in responses (Django did) |
| `DateTimeField` (USE_TZ=True) | `DATETIME(6)` stored in **UTC** | connection `timezone: 'Z'`; render in Asia/Kolkata |
| `JSONField` (`core_role.permissions`) | `JSON` on MySQL; `LONGTEXT` + JSON CHECK on **MariaDB** (Hostinger) | parse defensively (`typeof v === 'string' ? JSON.parse(v) : v`) |
| `BooleanField` | `TINYINT(1)` | map to `true/false` |
| `EmailField` | `VARCHAR(254)` | |
| charset | `utf8mb4` (set in settings) | pool `charset: 'utf8mb4'` |

## 2. Tables (application)

Names are Django defaults: `<app>_<modelname-lowercase>`.

### `auth_user` (Django built-in — **holds all logins**)
`id INT AUTO_INCREMENT` · `password VARCHAR(128)` (format `pbkdf2_sha256$<iterations>$<salt>$<hash>`) · `last_login DATETIME NULL` · `is_superuser` · `username VARCHAR(150) UNIQUE` · `first_name VARCHAR(150)` (used as display name) · `last_name` · `email` · `is_staff` · `is_active` · `date_joined DATETIME`.
All columns except `last_login` are NOT NULL — Node inserts must fill `last_name=''`, `is_staff=0`, `is_superuser=0`, `date_joined=UTC now`.

### `core_role`
| Column | Type | Rules |
|---|---|---|
| id | bigint PK | |
| name | varchar(60) | **UNIQUE** |
| description | varchar(200) | default '' |
| permissions | json | `{screen: [view/add/edit/delete]}` |
| is_system | bool | Administrator only |
| kind | varchar(10) | `custom` \| `trainer` \| `student` |

### `core_profile`
| Column | Type | Rules |
|---|---|---|
| id | bigint PK | |
| user_id | int → `auth_user.id` | **UNIQUE**, ON DELETE CASCADE (Django-enforced) |
| role_id | bigint NULL → `core_role.id` | PROTECT |
| linked_id | int unsigned NULL | **soft link** (no FK) to `lms_student.id` (kind student) or `lms_staff.id` (kind trainer) |

### LMS tables

| Table | Columns (type, default) | Keys / constraints |
|---|---|---|
| `lms_course` | name varchar(150); code varchar(30); weeks uint=12; fee uint=0; level varchar(20)='Beginner'; status varchar(10)='Active'; description text | `code` UNIQUE |
| `lms_topic` | course_id; parent_id NULL (self); position uint=0; title varchar(250); week uint=1; minutes uint=0; status varchar(10)='Active'; description text | FK course CASCADE; FK parent CASCADE |
| `lms_staff` | staff_code varchar(20); name varchar(120); email; phone varchar(20); designation varchar(60)='Instructor'; joined_on date NULL; status varchar(10)='Active' | `staff_code` UNIQUE |
| `lms_student` | student_code varchar(20); name varchar(120); email; phone varchar(20); city varchar(80); guardian varchar(120); joined_on date=today; status varchar(12)='Active' | `student_code` UNIQUE |
| `lms_batch` | name varchar(120); course_id; staff_id NULL; start_date; end_date NULL; days varchar(30); start_time NULL; end_time NULL; capacity uint=30; mode varchar(10)='Online'; meet_link varchar(300); room varchar(120); status varchar(10)='Upcoming' | `name` UNIQUE; course **PROTECT**; staff SET NULL |
| `lms_enrollment` | student_id; batch_id; mode varchar(10)='Offline'; enrolled_on date=today; status varchar(10)='Active' | UNIQUE(student_id, batch_id); both CASCADE |
| `lms_attendance` | batch_id; student_id; date; status varchar(8) | UNIQUE(batch_id, student_id, date); both CASCADE |
| `lms_classsession` | batch_id; title varchar(200); date; start_time NULL; end_time NULL; link varchar(300); status varchar(12)='Scheduled' | batch CASCADE |
| `lms_material` | course_id; title varchar(200); kind varchar(10)='Link'; url varchar(400); description text; added_on date=today | course CASCADE |
| `lms_assignment` | title varchar(200); batch_id; due_date; max_marks uint=100; submitted uint=0; total uint=0; status varchar(10)='Open'; description text | batch CASCADE |
| `lms_assessment` | student_id; batch_id; title varchar(150); date=today; marks uint=0; max_marks uint=100; grade varchar(3) (computed) | both CASCADE |
| `lms_fee` | student_id; course_id; total uint=0; paid uint=0; due_date NULL; mode varchar(20)='UPI'; status varchar(10)='Pending' (computed); last_payment_on NULL | student CASCADE; course **PROTECT** |
| `lms_payment` | fee_id; amount uint; mode varchar(20)='UPI'; paid_on date=today | fee CASCADE |
| `lms_certificate` | certificate_no varchar(20); student_id; course_id; issued_on=today; grade varchar(10); remarks varchar(200) | `certificate_no` UNIQUE; student CASCADE; course **PROTECT** |
| `lms_topicclosure` | batch_id; topic_id; date=today; remarks varchar(200); closed_by_id NULL → auth_user | UNIQUE(batch_id, topic_id); closed_by SET NULL |
| `lms_classnote` | batch_id; date=today; content text; homework text; posted_by_id NULL → auth_user; updated_at datetime (auto) | UNIQUE(batch_id, date); posted_by SET NULL |
| `lms_announcement` | title varchar(200); audience varchar(20)='Everyone'; message text; date=today; status varchar(10)='Active' | — |

Default ordering used by the API (must be reproduced in Node): course name · topic position,id · staff name · student −id · batch −id · enrollment −id · attendance −date · session date,start_time · material −id · assignment −due_date · assessment −date,−id · fee −id · payment −id · certificate −id · closure −date,−id · note −date,−id · announcement −date,−id · role id · user id.

## 3. Relationships

```
auth_user 1─1 core_profile N─1 core_role
core_profile.linked_id ··· lms_student.id | lms_staff.id   (soft link)

lms_course 1─N lms_topic (self-tree via parent_id)
lms_course 1─N lms_batch N─1 lms_staff
lms_batch  1─N lms_enrollment N─1 lms_student
lms_batch  1─N lms_attendance N─1 lms_student
lms_batch  1─N lms_classsession | lms_assignment | lms_assessment | lms_topicclosure | lms_classnote
lms_course 1─N lms_material | lms_fee | lms_certificate
lms_student 1─N lms_fee 1─N lms_payment
lms_student 1─N lms_assessment | lms_certificate
lms_topic 1─N lms_topicclosure
auth_user 1─N lms_topicclosure.closed_by | lms_classnote.posted_by
```

### ⚠ ON DELETE behaviour is enforced by Django, not by MySQL
Django creates the MySQL foreign keys **without** `ON DELETE CASCADE / SET NULL`. Cascades and PROTECT checks were performed by Django in Python. **The Node backend must reproduce them explicitly inside a transaction**, otherwise deletes will fail with FK errors (or, worse, behave differently). Deletion rules to implement:

| Delete | Must also | Blocked (409) if |
|---|---|---|
| Course | delete topics (+their closures), materials | any batch, fee or certificate references it |
| Topic | delete child topics recursively + their closures | — |
| Staff | set `lms_batch.staff_id = NULL` | — |
| Student | delete enrollments, attendance, assessments, fees (+payments), certificates | — |
| Batch | delete enrollments, attendance, sessions, assignments, assessments, closures, notes | — |
| Fee | delete payments | — |
| User | delete profile; set closures.closed_by / notes.posted_by NULL | — |
| Role | — | any profile uses it |

## 4. Django system tables (keep, do not drop)
`django_migrations`, `django_content_type`, `django_session`, `auth_permission`, `auth_group`, `auth_group_permissions`, `auth_user_groups`, `auth_user_user_permissions`. The Node backend will not use them, but they are kept so that the Django backend can be switched back on unchanged (rollback path).

## 5. Seed data
- Migration `lms 0003` inserts course **FSPR – Full Stack Python with React** with 12 modules / 156 topics (only if that course has no topics).
- `post_migrate` creates the **Administrator** role, the first admin user, and the **Trainer** / **Student** roles.
No demo data exists anywhere — dashboards will show real data only.

## 6. Index review

Existing (created by Django): all PKs; one index per FK column; the UNIQUE keys listed above (the composite uniques also serve `batch_id` look-ups).

Recommended **additive** indexes (migration `001_add_query_indexes.sql`, see MIGRATION_PLAN.md):

| Index | Serves |
|---|---|
| `lms_attendance (date)` | dashboard "attendance today/last 7 days", `?days=` window |
| `lms_attendance (student_id, date)` | per-student attendance % |
| `lms_classsession (date, batch_id)` | live classes, upcoming classes |
| `lms_fee (status)`, `lms_fee (due_date)` | dues / overdue lists |
| `lms_payment (paid_on)` | revenue by month |
| `lms_student (status)`, `lms_student (name)` | list filters/search |
| `lms_assessment (batch_id, date)` | trends |
| `core_profile (linked_id)` | portal-login look-ups |
| `lms_announcement (status, date)` | portal feeds |

Rollback: `DROP INDEX <name> ON <table>;` — indexes carry no data.

## 7. Confirmation checklist (run on the real database, read-only)

```sql
SELECT VERSION();                                   -- MySQL or MariaDB?
SELECT app, name FROM django_migrations ORDER BY id; -- expect core 0001-0002, lms 0001-0003
SELECT table_name, table_rows FROM information_schema.tables WHERE table_schema = DATABASE();
SHOW CREATE TABLE lms_batch;  SHOW CREATE TABLE core_role;  SHOW CREATE TABLE auth_user;
SELECT LEFT(password, 20) AS hash_prefix, COUNT(*) FROM auth_user GROUP BY 1;   -- hash algorithms in use
SELECT kind, name, is_system FROM core_role;
```
Any difference from this document will be recorded here before the Node backend is pointed at the database.

## 8. Backup & recovery (before **any** change)

```bash
# Full logical backup (structure + data + routines), consistent snapshot for InnoDB
mysqldump --single-transaction --routines --triggers --default-character-set=utf8mb4 -u <user> -p <db_name> > foundix_backup_YYYYMMDD.sql
# Restore into an empty database
mysql -u <user> -p <new_db_name> < foundix_backup_YYYYMMDD.sql
```
On Hostinger: hPanel → Databases → phpMyAdmin → Export (SQL, custom: include structure + data), and hPanel's automatic backups. Keep at least one backup off the server.

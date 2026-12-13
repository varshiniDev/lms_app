# Foundix Academy LMS — Database Design

Status: **proposed, awaiting approval** · Schema file: `backend/src/database/migrations/001_initial_schema.up.sql` (rollback: `.down.sql`)
Tested on MariaDB 11.4: applies cleanly, 11 data-rule checks reject bad data, cascades clean up correctly, rollback and re-apply work.

## 1. Principles

- **Fresh database.** There is no real data, so this is a clean design. Every feature of the original app is kept (see §5).
- **The database enforces the rules**, not only the application: real foreign keys with explicit `ON DELETE` behaviour, `UNIQUE` keys, `CHECK` constraints, fixed value lists (`ENUM`/`SET`).
- **Money is `DECIMAL(10,2)`** (exact rupees and paise), never a floating-point number.
- **Time:** `DATETIME` columns hold UTC; class dates and times (`DATE`, `TIME`) are academy-local (Asia/Kolkata).
- **The class day is the centre of the design.** Every class is one `class_sessions` row; attendance, topics covered, notes, homework and recordings all attach to it. This gives students their day-by-day record directly.
- Compatible with Hostinger (MariaDB) and MySQL 8.

## 2. Tables (25)

| Area | Table | Purpose |
|---|---|---|
| People | `students` | Learners (`STU-0001` codes) |
| | `staff` | Trainers and other staff (`INS-001`); `is_trainer` marks who can teach a batch |
| Logins | `roles` | User levels: Administrator, Trainer, Student (built-in) + custom levels with a per-screen View/Add/Edit/Delete matrix |
| | `users` | Logins. A trainer login points to one `staff` row, a student login to one `students` row (each record has at most one login) |
| | `refresh_tokens` | Signed-in devices; makes **logout real** and lets an admin sign a user out everywhere |
| Courses | `courses` | Catalogue, fee, level, duration |
| | `syllabus_topics` | Syllabus tree: modules (1) → topics (1.1) → sub-topics (1.1.1) |
| Batches | `batches` | Course + trainer + Online/Offline + **Meet link for every batch** (used for recording) + class days/time |
| | `enrollments` | Which student is in which batch |
| Class days | `class_sessions` | One row per class: date, time, status (Scheduled/Completed/Cancelled), regular or extra, **notes and homework** |
| | `attendance` | Present/Late/Absent per student per class; `source` = Manual or Meet (pre-filled from Google Meet) |
| | `topic_closures` | Syllabus topics covered, linked to the class day they were covered (once per batch) |
| | `session_recordings` | Class recordings: where the video came from (Meet / upload / link), where it is stored, processing status |
| | `recording_views` | Which student watched which recording, how often (progress + accountability if a video leaks) |
| Learning | `materials` | Study materials: a link **or an uploaded file**, per course (optionally per batch) |
| | `assignments` | Tasks per batch with due date and marks |
| | `assignment_submissions` | **Real submissions**: student uploads/answers, late flag, marks, feedback. Staff can also record an offline submission |
| | `assessments` | A test/quiz/exam for a batch (title, date, max marks) |
| | `assessment_results` | Marks + auto grade per student |
| Money | `fees` | Fee per student per course: total, paid, due date, status |
| | `payments` | Each instalment with an automatic **receipt number** (`RCPT-00001`) |
| Other | `certificates` | Certificate number + a **verification code** (for a future "verify certificate" page) |
| | `announcements` | Notices for Everyone/Students/Staff, optionally for one batch, with an expiry date |
| | `app_settings` | Academy profile and integration settings (secrets stored encrypted) |
| | `code_sequences` | Race-free generation of STU/INS/CERT/RCPT numbers |

## 3. Relationships

```
roles 1─N users ─0..1─ students
                └0..1─ staff

courses 1─N syllabus_topics (tree)        courses 1─N batches N─0..1 staff (trainer)
batches 1─N enrollments N─1 students
batches 1─N class_sessions 1─N attendance N─1 students
                           1─N topic_closures N─1 syllabus_topics
                           1─N session_recordings 1─N recording_views N─1 students
batches 1─N assignments 1─N assignment_submissions N─1 students
batches 1─N assessments 1─N assessment_results N─1 students
courses 1─N materials (optionally per batch)
students 1─N fees 1─N payments            students 1─N certificates
```

## 4. What happens on delete

| Deleting a… | Also removes | Blocked if… |
|---|---|---|
| Student | enrollments, attendance, submissions, results, recording views, **their login** | they have **fee/payment records or certificates** |
| Staff member | **their login**; their batches become "no trainer" | — |
| Course | syllabus, materials | any batch, fee or certificate uses it |
| Syllabus module/topic | its sub-topics and their closures | — |
| Batch | enrollments, class days (with attendance, closures), assignments, assessments, batch materials, batch announcements. Recordings are kept but unlinked, so the stored video can be cleaned up | — |
| Fee | — | it has payments |
| User (login) | their signed-in devices; "posted by / marked by" fields become empty | it is the last administrator (application rule) |
| User level | — | any login uses it |

## 5. Changes compared with the original app (for your approval)

| # | Change | Why |
|---|---|---|
| C1 | **Fees, payments and certificates are protected**: a student with fee records or certificates cannot be deleted (mark them *Dropped* instead), and a fee with payments cannot be deleted. The old app deleted them silently. | Financial and official records should not disappear by accident. |
| C2 | Deleting a student or staff member now **deletes their login** (it used to stay active but empty). | Removes useless, active logins. |
| C3 | Attendance, topics covered and notes are now linked to a **class day** instead of just a batch + date. Two classes on the same day are still supported. | Gives the day-by-day record and a place for recordings. |
| C4 | Assignments get **real submissions**; the "submitted / total" numbers are calculated instead of typed in. | Requested dashboard items (pending assignments, recent submissions). |
| C5 | Assessments are split into the **test** and the **per-student results**. | Batch averages per test become exact; no repeated titles. |
| C6 | Every batch has a **Meet link**, including offline batches (the classroom laptop joins it to record). | Automatic recordings for every class. |
| C7 | Announcement audience **"Leads"** removed (CRM leftover). | No LMS user could ever see it. |
| C8 | Payments get a **receipt number** and reference number; certificates get a verification code; announcements can target one batch and expire. | Small additions that the redesign uses. |
| C9 | The unused syllabus `week` field is dropped; staff get an explicit `is_trainer` flag (instead of checking whether the designation contains "Instructor"). | Clean-up. |

## 6. Seed data (inserted by the setup script, not by the schema)

- Built-in user levels: **Administrator**, **Trainer**, **Student** with the same screen permissions as the original app (plus a new *Recordings* screen).
- The first administrator, created from `ADMIN_USERNAME` / `ADMIN_PASSWORD` in `.env`. There is **no default password**: setup stops if none is given.
- Optional: the original **Full Stack Python with React** syllabus (12 modules, 156 topics) as a one-command import (`npm run db:seed:fspr`), because Foundix may teach different courses.

## 7. Backup

```bash
mysqldump --single-transaction --routines --triggers --default-character-set=utf8mb4 -u <user> -p <db_name> > foundix_backup_YYYYMMDD.sql
mysql -u <user> -p <db_name> < foundix_backup_YYYYMMDD.sql      # restore
```
On Hostinger: hPanel → Databases → phpMyAdmin → Export, plus the plan's automatic backups. Keep a copy off the server.

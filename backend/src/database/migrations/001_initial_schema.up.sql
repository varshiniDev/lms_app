-- Foundix Academy LMS - initial schema (fresh database)
-- Target: MariaDB 10.6+ / MySQL 8.0.16+ (InnoDB, utf8mb4). All DATETIME columns hold UTC.
-- DATE / TIME columns hold academy-local values (Asia/Kolkata).
-- Design notes: docs/database/SCHEMA.md

SET NAMES utf8mb4;

-- ---------------------------------------------------------------------------
-- Code sequences (race-free STU-0001 / INS-001 / CERT-00001 / RCPT-00001)
-- ---------------------------------------------------------------------------
CREATE TABLE code_sequences (
  name        VARCHAR(30)      NOT NULL,
  prefix      VARCHAR(10)      NOT NULL,
  pad         TINYINT UNSIGNED NOT NULL,
  next_value  INT UNSIGNED     NOT NULL DEFAULT 1,
  PRIMARY KEY (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO code_sequences (name, prefix, pad, next_value) VALUES
  ('student',     'STU-',  4, 1),
  ('staff',       'INS-',  3, 1),
  ('certificate', 'CERT-', 5, 1),
  ('receipt',     'RCPT-', 5, 1);

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------
CREATE TABLE staff (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  staff_code   VARCHAR(20)  NOT NULL,
  name         VARCHAR(120) NOT NULL,
  email        VARCHAR(254) NULL,
  phone        VARCHAR(20)  NULL,
  designation  VARCHAR(60)  NOT NULL DEFAULT 'Instructor',
  is_trainer   TINYINT(1)   NOT NULL DEFAULT 1,
  joined_on    DATE         NULL,
  status       ENUM('Active','Inactive') NOT NULL DEFAULT 'Active',
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_staff_code (staff_code),
  KEY ix_staff_name (name),
  KEY ix_staff_status (status, is_trainer)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE students (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_code    VARCHAR(20)  NOT NULL,
  name            VARCHAR(120) NOT NULL,
  email           VARCHAR(254) NULL,
  phone           VARCHAR(20)  NOT NULL,
  city            VARCHAR(80)  NULL,
  guardian_name   VARCHAR(120) NULL,
  guardian_phone  VARCHAR(20)  NULL,
  joined_on       DATE         NOT NULL,
  status          ENUM('Active','Completed','Dropped') NOT NULL DEFAULT 'Active',
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_students_code (student_code),
  KEY ix_students_name (name),
  KEY ix_students_phone (phone),
  KEY ix_students_status (status, joined_on)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Logins, user levels, sessions
-- ---------------------------------------------------------------------------
CREATE TABLE roles (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name         VARCHAR(60)  NOT NULL,
  kind         ENUM('admin','trainer','student','custom') NOT NULL DEFAULT 'custom',
  description  VARCHAR(255) NOT NULL DEFAULT '',
  permissions  LONGTEXT     NOT NULL DEFAULT ('{}') CHECK (JSON_VALID(permissions)),
  is_system    TINYINT(1)   NOT NULL DEFAULT 0,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_roles_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE users (
  id                    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username              VARCHAR(60)  NOT NULL,
  full_name             VARCHAR(120) NOT NULL,
  email                 VARCHAR(254) NULL,
  password_hash         VARCHAR(100) NOT NULL,
  role_id               INT UNSIGNED NOT NULL,
  student_id            INT UNSIGNED NULL,
  staff_id              INT UNSIGNED NULL,
  is_active             TINYINT(1)   NOT NULL DEFAULT 1,
  must_change_password  TINYINT(1)   NOT NULL DEFAULT 0,
  failed_logins         SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  locked_until          DATETIME     NULL,
  last_login_at         DATETIME     NULL,
  password_changed_at   DATETIME     NULL,
  created_at            DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_username (username),
  UNIQUE KEY uq_users_student (student_id),
  UNIQUE KEY uq_users_staff (staff_id),
  KEY ix_users_role (role_id),
  CONSTRAINT ck_users_one_link CHECK (student_id IS NULL OR staff_id IS NULL),
  CONSTRAINT fk_users_role    FOREIGN KEY (role_id)    REFERENCES roles (id)    ON DELETE RESTRICT,
  CONSTRAINT fk_users_student FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE,
  CONSTRAINT fk_users_staff   FOREIGN KEY (staff_id)   REFERENCES staff (id)    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE refresh_tokens (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id      INT UNSIGNED NOT NULL,
  token_hash   CHAR(64)     NOT NULL,
  family_id    CHAR(36)     NOT NULL,
  expires_at   DATETIME     NOT NULL,
  revoked_at   DATETIME     NULL,
  user_agent   VARCHAR(255) NULL,
  ip_address   VARCHAR(45)  NULL,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_refresh_hash (token_hash),
  KEY ix_refresh_user (user_id),
  KEY ix_refresh_family (family_id),
  KEY ix_refresh_expiry (expires_at),
  CONSTRAINT fk_refresh_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Courses and syllabus tree
-- ---------------------------------------------------------------------------
CREATE TABLE courses (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  code            VARCHAR(30)  NOT NULL,
  name            VARCHAR(150) NOT NULL,
  description     TEXT         NULL,
  duration_weeks  SMALLINT UNSIGNED NOT NULL DEFAULT 12,
  fee             DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  level           ENUM('Beginner','Intermediate','Advanced') NOT NULL DEFAULT 'Beginner',
  status          ENUM('Active','Inactive') NOT NULL DEFAULT 'Active',
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_courses_code (code),
  KEY ix_courses_name (name),
  CONSTRAINT ck_courses_fee CHECK (fee >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- parent_id NULL = module (1, 2, 3 ...); children = topics (1.1) and sub-topics (1.1.1)
CREATE TABLE syllabus_topics (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  course_id        INT UNSIGNED NOT NULL,
  parent_id        INT UNSIGNED NULL,
  position         SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  title            VARCHAR(250) NOT NULL,
  planned_minutes  SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  description      TEXT         NULL,
  created_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_topics_tree (course_id, parent_id, position),
  KEY ix_topics_parent (parent_id),
  CONSTRAINT fk_topics_course FOREIGN KEY (course_id) REFERENCES courses (id)         ON DELETE CASCADE,
  CONSTRAINT fk_topics_parent FOREIGN KEY (parent_id) REFERENCES syllabus_topics (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Batches and enrollment
-- ---------------------------------------------------------------------------
CREATE TABLE batches (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name         VARCHAR(120) NOT NULL,
  course_id    INT UNSIGNED NOT NULL,
  trainer_id   INT UNSIGNED NULL,
  mode         ENUM('Online','Offline') NOT NULL DEFAULT 'Online',
  meet_link    VARCHAR(300) NULL,
  meet_code    VARCHAR(20)  NULL,
  room         VARCHAR(120) NULL,
  class_days   SET('Mon','Tue','Wed','Thu','Fri','Sat','Sun') NOT NULL DEFAULT '',
  start_time   TIME         NULL,
  end_time     TIME         NULL,
  start_date   DATE         NOT NULL,
  end_date     DATE         NULL,
  capacity     SMALLINT UNSIGNED NOT NULL DEFAULT 30,
  status       ENUM('Upcoming','Active','Completed') NOT NULL DEFAULT 'Upcoming',
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_batches_name (name),
  KEY ix_batches_course (course_id),
  KEY ix_batches_trainer (trainer_id),
  KEY ix_batches_status (status),
  KEY ix_batches_meet_code (meet_code),
  CONSTRAINT ck_batches_dates CHECK (end_date IS NULL OR end_date >= start_date),
  CONSTRAINT ck_batches_times CHECK (start_time IS NULL OR end_time IS NULL OR end_time > start_time),
  CONSTRAINT fk_batches_course  FOREIGN KEY (course_id)  REFERENCES courses (id) ON DELETE RESTRICT,
  CONSTRAINT fk_batches_trainer FOREIGN KEY (trainer_id) REFERENCES staff (id)   ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE enrollments (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id   INT UNSIGNED NOT NULL,
  batch_id     INT UNSIGNED NOT NULL,
  mode         ENUM('Online','Offline') NOT NULL DEFAULT 'Offline',
  enrolled_on  DATE         NOT NULL,
  status       ENUM('Active','Completed','Dropped') NOT NULL DEFAULT 'Active',
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_enrollments_student_batch (student_id, batch_id),
  KEY ix_enrollments_batch (batch_id, status),
  CONSTRAINT fk_enrollments_student FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE,
  CONSTRAINT fk_enrollments_batch   FOREIGN KEY (batch_id)   REFERENCES batches (id)  ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Class days: one row per actual class. Attendance, topics covered, notes,
-- homework and recordings all hang off this row ("that day's record").
-- ---------------------------------------------------------------------------
CREATE TABLE class_sessions (
  id                    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  batch_id              INT UNSIGNED NOT NULL,
  session_date          DATE         NOT NULL,
  start_time            TIME         NOT NULL,
  end_time              TIME         NULL,
  title                 VARCHAR(200) NULL,
  kind                  ENUM('Regular','Extra') NOT NULL DEFAULT 'Regular',
  status                ENUM('Scheduled','Completed','Cancelled') NOT NULL DEFAULT 'Scheduled',
  meet_link             VARCHAR(300) NULL,
  notes                 TEXT         NULL,
  homework              TEXT         NULL,
  notes_updated_by      INT UNSIGNED NULL,
  notes_updated_at      DATETIME     NULL,
  attendance_marked_by  INT UNSIGNED NULL,
  attendance_marked_at  DATETIME     NULL,
  created_at            DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sessions_batch_slot (batch_id, session_date, start_time),
  KEY ix_sessions_date (session_date, status),
  CONSTRAINT ck_sessions_times CHECK (end_time IS NULL OR end_time > start_time),
  CONSTRAINT fk_sessions_batch      FOREIGN KEY (batch_id)             REFERENCES batches (id) ON DELETE CASCADE,
  CONSTRAINT fk_sessions_notes_by   FOREIGN KEY (notes_updated_by)     REFERENCES users (id)   ON DELETE SET NULL,
  CONSTRAINT fk_sessions_att_by     FOREIGN KEY (attendance_marked_by) REFERENCES users (id)   ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE attendance (
  id                INT UNSIGNED NOT NULL AUTO_INCREMENT,
  session_id        INT UNSIGNED NOT NULL,
  student_id        INT UNSIGNED NOT NULL,
  status            ENUM('Present','Late','Absent') NOT NULL,
  source            ENUM('Manual','Meet') NOT NULL DEFAULT 'Manual',
  minutes_attended  SMALLINT UNSIGNED NULL,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_attendance_session_student (session_id, student_id),
  KEY ix_attendance_student (student_id, status),
  CONSTRAINT fk_attendance_session FOREIGN KEY (session_id) REFERENCES class_sessions (id) ON DELETE CASCADE,
  CONSTRAINT fk_attendance_student FOREIGN KEY (student_id) REFERENCES students (id)       ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A syllabus topic is closed once per batch, on the class day it was covered.
-- batch_id duplicates class_sessions.batch_id so the database can enforce "once per batch".
CREATE TABLE topic_closures (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  batch_id    INT UNSIGNED NOT NULL,
  topic_id    INT UNSIGNED NOT NULL,
  session_id  INT UNSIGNED NOT NULL,
  remarks     VARCHAR(200) NULL,
  closed_by   INT UNSIGNED NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_closures_batch_topic (batch_id, topic_id),
  KEY ix_closures_session (session_id),
  KEY ix_closures_topic (topic_id),
  CONSTRAINT fk_closures_batch   FOREIGN KEY (batch_id)   REFERENCES batches (id)         ON DELETE CASCADE,
  CONSTRAINT fk_closures_topic   FOREIGN KEY (topic_id)   REFERENCES syllabus_topics (id) ON DELETE CASCADE,
  CONSTRAINT fk_closures_session FOREIGN KEY (session_id) REFERENCES class_sessions (id)  ON DELETE CASCADE,
  CONSTRAINT fk_closures_user    FOREIGN KEY (closed_by)  REFERENCES users (id)           ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Class recordings. session_id is NULL while a recording that arrived automatically
-- is waiting to be matched to a class day; deleting a class keeps the row so the
-- stored video can still be found and removed.
CREATE TABLE session_recordings (
  id                INT UNSIGNED NOT NULL AUTO_INCREMENT,
  session_id        INT UNSIGNED NULL,
  batch_id          INT UNSIGNED NULL,
  title             VARCHAR(200) NULL,
  source            ENUM('google_meet','upload','link') NOT NULL,
  source_ref        VARCHAR(255) NULL,
  provider          ENUM('google_drive','bunny','s3','youtube','external') NOT NULL,
  video_ref         VARCHAR(500) NULL,
  status            ENUM('pending','copying','processing','ready','failed','hidden') NOT NULL DEFAULT 'pending',
  duration_seconds  INT UNSIGNED NULL,
  size_bytes        BIGINT UNSIGNED NULL,
  error_message     VARCHAR(500) NULL,
  recorded_at       DATETIME NULL,
  ready_at          DATETIME NULL,
  created_by        INT UNSIGNED NULL,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_recordings_source (source, source_ref),
  KEY ix_recordings_session (session_id, status),
  KEY ix_recordings_batch (batch_id),
  KEY ix_recordings_status (status),
  CONSTRAINT fk_recordings_session FOREIGN KEY (session_id) REFERENCES class_sessions (id) ON DELETE SET NULL,
  CONSTRAINT fk_recordings_batch   FOREIGN KEY (batch_id)   REFERENCES batches (id)        ON DELETE SET NULL,
  CONSTRAINT fk_recordings_user    FOREIGN KEY (created_by) REFERENCES users (id)          ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Who watched which recording (progress for trainers, accountability if a video leaks)
CREATE TABLE recording_views (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  recording_id     INT UNSIGNED NOT NULL,
  student_id       INT UNSIGNED NOT NULL,
  view_count       INT UNSIGNED NOT NULL DEFAULT 1,
  first_viewed_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_viewed_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_views_recording_student (recording_id, student_id),
  KEY ix_views_student (student_id),
  CONSTRAINT fk_views_recording FOREIGN KEY (recording_id) REFERENCES session_recordings (id) ON DELETE CASCADE,
  CONSTRAINT fk_views_student   FOREIGN KEY (student_id)   REFERENCES students (id)           ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Study materials (links or uploaded files)
-- ---------------------------------------------------------------------------
CREATE TABLE materials (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  course_id      INT UNSIGNED NOT NULL,
  batch_id       INT UNSIGNED NULL,
  title          VARCHAR(200) NOT NULL,
  kind           ENUM('Video','PDF','Slides','Link','Code','Document') NOT NULL DEFAULT 'Link',
  source         ENUM('Link','Upload') NOT NULL DEFAULT 'Link',
  url            VARCHAR(500) NULL,
  file_path      VARCHAR(255) NULL,
  original_name  VARCHAR(255) NULL,
  mime_type      VARCHAR(100) NULL,
  size_bytes     INT UNSIGNED NULL,
  description    TEXT         NULL,
  uploaded_by    INT UNSIGNED NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_materials_course (course_id, kind),
  KEY ix_materials_batch (batch_id),
  CONSTRAINT ck_materials_source CHECK ((source = 'Link' AND url IS NOT NULL) OR (source = 'Upload' AND file_path IS NOT NULL)),
  CONSTRAINT fk_materials_course FOREIGN KEY (course_id)   REFERENCES courses (id) ON DELETE CASCADE,
  CONSTRAINT fk_materials_batch  FOREIGN KEY (batch_id)    REFERENCES batches (id) ON DELETE CASCADE,
  CONSTRAINT fk_materials_user   FOREIGN KEY (uploaded_by) REFERENCES users (id)   ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Assignments and submissions
-- ---------------------------------------------------------------------------
CREATE TABLE assignments (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  batch_id       INT UNSIGNED NOT NULL,
  title          VARCHAR(200) NOT NULL,
  description    TEXT         NULL,
  due_date       DATE         NOT NULL,
  max_marks      SMALLINT UNSIGNED NOT NULL DEFAULT 100,
  status         ENUM('Open','Closed') NOT NULL DEFAULT 'Open',
  accepts_files  TINYINT(1)   NOT NULL DEFAULT 1,
  created_by     INT UNSIGNED NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_assignments_batch (batch_id, due_date),
  KEY ix_assignments_status (status, due_date),
  CONSTRAINT ck_assignments_marks CHECK (max_marks > 0),
  CONSTRAINT fk_assignments_batch FOREIGN KEY (batch_id)   REFERENCES batches (id) ON DELETE CASCADE,
  CONSTRAINT fk_assignments_user  FOREIGN KEY (created_by) REFERENCES users (id)   ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per student per assignment. Staff can also record an offline submission (no file).
CREATE TABLE assignment_submissions (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  assignment_id  INT UNSIGNED NOT NULL,
  student_id     INT UNSIGNED NOT NULL,
  status         ENUM('Submitted','Graded','Returned') NOT NULL DEFAULT 'Submitted',
  submitted_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  is_late        TINYINT(1)   NOT NULL DEFAULT 0,
  answer_text    TEXT         NULL,
  file_path      VARCHAR(255) NULL,
  original_name  VARCHAR(255) NULL,
  mime_type      VARCHAR(100) NULL,
  size_bytes     INT UNSIGNED NULL,
  marks          DECIMAL(6,2) NULL,
  feedback       TEXT         NULL,
  graded_by      INT UNSIGNED NULL,
  graded_at      DATETIME     NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_submissions_assignment_student (assignment_id, student_id),
  KEY ix_submissions_student (student_id),
  KEY ix_submissions_status (status, submitted_at),
  CONSTRAINT ck_submissions_marks CHECK (marks IS NULL OR marks >= 0),
  CONSTRAINT fk_submissions_assignment FOREIGN KEY (assignment_id) REFERENCES assignments (id) ON DELETE CASCADE,
  CONSTRAINT fk_submissions_student    FOREIGN KEY (student_id)    REFERENCES students (id)    ON DELETE CASCADE,
  CONSTRAINT fk_submissions_grader     FOREIGN KEY (graded_by)     REFERENCES users (id)       ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Assessments (tests / quizzes / exams) and per-student results
-- ---------------------------------------------------------------------------
CREATE TABLE assessments (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  batch_id     INT UNSIGNED NOT NULL,
  title        VARCHAR(150) NOT NULL,
  kind         ENUM('Test','Quiz','Exam','Project','Viva') NOT NULL DEFAULT 'Test',
  assessed_on  DATE         NOT NULL,
  max_marks    SMALLINT UNSIGNED NOT NULL DEFAULT 100,
  created_by   INT UNSIGNED NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_assessments_batch (batch_id, assessed_on),
  CONSTRAINT ck_assessments_marks CHECK (max_marks > 0),
  CONSTRAINT fk_assessments_batch FOREIGN KEY (batch_id)   REFERENCES batches (id) ON DELETE CASCADE,
  CONSTRAINT fk_assessments_user  FOREIGN KEY (created_by) REFERENCES users (id)   ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- grade is computed by the application from marks / max_marks (A+ >= 90, A >= 80, B+ >= 70, B >= 60, C >= 50, else F)
CREATE TABLE assessment_results (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  assessment_id  INT UNSIGNED NOT NULL,
  student_id     INT UNSIGNED NOT NULL,
  marks          DECIMAL(6,2) NOT NULL,
  grade          VARCHAR(3)   NOT NULL,
  remarks        VARCHAR(200) NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_results_assessment_student (assessment_id, student_id),
  KEY ix_results_student (student_id),
  CONSTRAINT ck_results_marks CHECK (marks >= 0),
  CONSTRAINT fk_results_assessment FOREIGN KEY (assessment_id) REFERENCES assessments (id) ON DELETE CASCADE,
  CONSTRAINT fk_results_student    FOREIGN KEY (student_id)    REFERENCES students (id)    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Fees and payments (financial records are never deleted by cascade)
-- ---------------------------------------------------------------------------
CREATE TABLE fees (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id       INT UNSIGNED NOT NULL,
  course_id        INT UNSIGNED NOT NULL,
  batch_id         INT UNSIGNED NULL,
  total_amount     DECIMAL(10,2) NOT NULL,
  paid_amount      DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  due_date         DATE          NULL,
  status           ENUM('Pending','Partial','Paid') NOT NULL DEFAULT 'Pending',
  last_payment_on  DATE          NULL,
  remarks          VARCHAR(255)  NULL,
  created_by       INT UNSIGNED  NULL,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_fees_student (student_id),
  KEY ix_fees_course (course_id),
  KEY ix_fees_status_due (status, due_date),
  CONSTRAINT ck_fees_amounts CHECK (total_amount >= 0 AND paid_amount >= 0 AND paid_amount <= total_amount),
  CONSTRAINT fk_fees_student FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE RESTRICT,
  CONSTRAINT fk_fees_course  FOREIGN KEY (course_id)  REFERENCES courses (id)  ON DELETE RESTRICT,
  CONSTRAINT fk_fees_batch   FOREIGN KEY (batch_id)   REFERENCES batches (id)  ON DELETE SET NULL,
  CONSTRAINT fk_fees_user    FOREIGN KEY (created_by) REFERENCES users (id)    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE payments (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  fee_id        INT UNSIGNED NOT NULL,
  receipt_no    VARCHAR(20)  NOT NULL,
  amount        DECIMAL(10,2) NOT NULL,
  mode          ENUM('UPI','Card','Cash','Bank Transfer','Cheque') NOT NULL DEFAULT 'UPI',
  reference_no  VARCHAR(100) NULL,
  paid_on       DATE         NOT NULL,
  remarks       VARCHAR(255) NULL,
  received_by   INT UNSIGNED NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_payments_receipt (receipt_no),
  KEY ix_payments_fee (fee_id),
  KEY ix_payments_paid_on (paid_on),
  CONSTRAINT ck_payments_amount CHECK (amount > 0),
  CONSTRAINT fk_payments_fee  FOREIGN KEY (fee_id)      REFERENCES fees (id)  ON DELETE RESTRICT,
  CONSTRAINT fk_payments_user FOREIGN KEY (received_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Certificates and announcements
-- ---------------------------------------------------------------------------
CREATE TABLE certificates (
  id                 INT UNSIGNED NOT NULL AUTO_INCREMENT,
  certificate_no     VARCHAR(20)  NOT NULL,
  verification_code  CHAR(12)     NOT NULL,
  student_id         INT UNSIGNED NOT NULL,
  course_id          INT UNSIGNED NOT NULL,
  batch_id           INT UNSIGNED NULL,
  issued_on          DATE         NOT NULL,
  grade              VARCHAR(10)  NULL,
  remarks            VARCHAR(200) NULL,
  issued_by          INT UNSIGNED NULL,
  created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_certificates_no (certificate_no),
  UNIQUE KEY uq_certificates_verification (verification_code),
  KEY ix_certificates_student (student_id),
  KEY ix_certificates_issued (issued_on),
  CONSTRAINT fk_certificates_student FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE RESTRICT,
  CONSTRAINT fk_certificates_course  FOREIGN KEY (course_id)  REFERENCES courses (id)  ON DELETE RESTRICT,
  CONSTRAINT fk_certificates_batch   FOREIGN KEY (batch_id)   REFERENCES batches (id)  ON DELETE SET NULL,
  CONSTRAINT fk_certificates_user    FOREIGN KEY (issued_by)  REFERENCES users (id)    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE announcements (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  title       VARCHAR(200) NOT NULL,
  message     TEXT         NOT NULL,
  audience    ENUM('Everyone','Students','Staff') NOT NULL DEFAULT 'Everyone',
  batch_id    INT UNSIGNED NULL,
  publish_on  DATE         NOT NULL,
  expires_on  DATE         NULL,
  status      ENUM('Active','Closed') NOT NULL DEFAULT 'Active',
  created_by  INT UNSIGNED NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_announcements_feed (status, publish_on),
  KEY ix_announcements_batch (batch_id),
  CONSTRAINT ck_announcements_dates CHECK (expires_on IS NULL OR expires_on >= publish_on),
  CONSTRAINT fk_announcements_batch FOREIGN KEY (batch_id)   REFERENCES batches (id) ON DELETE CASCADE,
  CONSTRAINT fk_announcements_user  FOREIGN KEY (created_by) REFERENCES users (id)   ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Application settings (academy profile, integration settings; secrets are
-- encrypted by the application before they are stored)
-- ---------------------------------------------------------------------------
CREATE TABLE app_settings (
  setting_key    VARCHAR(100) NOT NULL,
  setting_value  TEXT         NOT NULL,
  is_secret      TINYINT(1)   NOT NULL DEFAULT 0,
  updated_by     INT UNSIGNED NULL,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (setting_key),
  CONSTRAINT fk_settings_user FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

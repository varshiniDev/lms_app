-- Rollback of 001_initial_schema.
-- WARNING: this removes every LMS table and all data in them. It exists only to reset an
-- empty development database. Never run it against a database with real data -
-- take a mysqldump backup first (docs/database/SCHEMA.md, "Backup").

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS app_settings;
DROP TABLE IF EXISTS announcements;
DROP TABLE IF EXISTS certificates;
DROP TABLE IF EXISTS payments;
DROP TABLE IF EXISTS fees;
DROP TABLE IF EXISTS assessment_results;
DROP TABLE IF EXISTS assessments;
DROP TABLE IF EXISTS assignment_submissions;
DROP TABLE IF EXISTS assignments;
DROP TABLE IF EXISTS materials;
DROP TABLE IF EXISTS recording_views;
DROP TABLE IF EXISTS session_recordings;
DROP TABLE IF EXISTS topic_closures;
DROP TABLE IF EXISTS attendance;
DROP TABLE IF EXISTS class_sessions;
DROP TABLE IF EXISTS enrollments;
DROP TABLE IF EXISTS batches;
DROP TABLE IF EXISTS syllabus_topics;
DROP TABLE IF EXISTS courses;
DROP TABLE IF EXISTS refresh_tokens;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS roles;
DROP TABLE IF EXISTS students;
DROP TABLE IF EXISTS staff;
DROP TABLE IF EXISTS code_sequences;
SET FOREIGN_KEY_CHECKS = 1;

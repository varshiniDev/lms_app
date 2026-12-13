-- Profile pictures for logins. The file lives in UPLOAD_DIR/avatars under a random, unguessable name.
ALTER TABLE users ADD COLUMN avatar_path VARCHAR(100) NULL AFTER email;

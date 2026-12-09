-- ============================================================
-- 26: Notifications (the bell) and teacher announcements (branch class-tests).
-- notifications: one row per student per notification; read_at NULL = unread. ref_key (optional)
--   makes a notification once-only per user, e.g. 'ct:12:start' for "class test starting now".
-- announcements: what an admin sent, to whom (NULL branch/semester = all students), how many got it.
-- Additive and safe to re-run. TiDB-compatible.
-- ============================================================

CREATE TABLE IF NOT EXISTS notifications (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  type VARCHAR(40) NOT NULL,
  title VARCHAR(200) NOT NULL,
  body VARCHAR(1000) NULL,
  link VARCHAR(500) NULL,
  ref_key VARCHAR(80) NULL,
  read_at DATETIME NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_nt_user (user_id, id),
  UNIQUE KEY uq_nt_user_ref (user_id, ref_key),
  CONSTRAINT fk_nt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS announcements (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  body VARCHAR(1000) NOT NULL,
  branch VARCHAR(20) NULL,
  semester TINYINT UNSIGNED NULL,
  recipients INT NOT NULL DEFAULT 0,
  sent_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_an_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

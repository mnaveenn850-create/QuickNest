-- Redesign phase — additive migration. Nothing is dropped or renamed, no
-- existing column changes type, and the complaint status enum is untouched.
-- Run once, after 002_item_recovery.sql:
--   mysql -u root -p apartment_complaint_system < database/migrations/003_redesign.sql

-- 1. Guided complaint form: structured details that used to have nowhere to go.
--    `location` (free text) and `description` stay exactly as they were.
ALTER TABLE complaints
    ADD COLUMN location_area        VARCHAR(40)  NULL AFTER location,
    ADD COLUMN location_block       VARCHAR(20)  NULL AFTER location_area,
    ADD COLUMN location_floor       VARCHAR(10)  NULL AFTER location_block,
    ADD COLUMN issue_started_at     DATETIME     NULL AFTER location_floor,
    ADD COLUMN is_recurring         BOOLEAN      NULL AFTER issue_started_at,
    ADD COLUMN affected_area        VARCHAR(200) NULL AFTER is_recurring,
    ADD COLUMN access_availability  VARCHAR(100) NULL AFTER affected_area,
    ADD COLUMN permission_to_enter  BOOLEAN      NULL AFTER access_availability,
    ADD COLUMN additional_info      TEXT         NULL AFTER permission_to_enter;

-- 2. Staff work-time tracking. An append-only event log; durations are
--    computed from it. Complaint status values are NOT changed — "paused" is
--    derived from the latest event here, not stored on the complaint.
CREATE TABLE IF NOT EXISTS complaint_work_logs (
    log_id        INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    complaint_id  INT UNSIGNED NOT NULL,
    staff_id      INT UNSIGNED NOT NULL,
    action        ENUM('start','pause','resume','complete') NOT NULL,
    reason        VARCHAR(255) NULL,
    created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (complaint_id) REFERENCES complaints(complaint_id) ON DELETE CASCADE,
    FOREIGN KEY (staff_id) REFERENCES users(user_id),
    INDEX idx_worklog_complaint (complaint_id, created_at),
    INDEX idx_worklog_staff (staff_id, created_at)
) ENGINE=InnoDB;

-- 3. Announcements: editing + per-user read tracking.
ALTER TABLE announcements
    ADD COLUMN updated_at DATETIME NULL,
    ADD COLUMN updated_by INT UNSIGNED NULL,
    ADD CONSTRAINT fk_announcements_updated_by FOREIGN KEY (updated_by) REFERENCES users(user_id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS announcement_reads (
    announcement_id  INT UNSIGNED NOT NULL,
    user_id          INT UNSIGNED NOT NULL,
    read_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (announcement_id, user_id),
    FOREIGN KEY (announcement_id) REFERENCES announcements(announcement_id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 4. Apartments: active / inactive flag (existing rows stay active).
ALTER TABLE apartments
    ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE;

-- 5. Staff ID, generated for existing maintenance staff. It is derived from
--    user_id, so it is unique by construction. No UNIQUE KEY is added on
--    purpose: the live `users` table is already at MySQL's 64-index limit
--    because of duplicate email_N / phone_N indexes left by earlier
--    sequelize.sync({ alter: true }) runs. Cleaning those up is a separate,
--    optional task.
ALTER TABLE users
    ADD COLUMN staff_code VARCHAR(20) NULL;

UPDATE users SET staff_code = CONCAT('STF-', LPAD(user_id, 4, '0'))
 WHERE role = 'maintenance_staff' AND staff_code IS NULL;

-- 6. Audit log filtering (by action / date) without a full scan.
ALTER TABLE audit_logs
    ADD INDEX idx_audit_created (created_at),
    ADD INDEX idx_audit_action (action);

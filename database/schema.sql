-- =====================================================================
-- Smart Apartment Complaint & Issue Tracking System
-- MySQL 8+ Schema
--
-- Covers: Auth, Apartment Users, Complaint Management, Digital Evidence,
--         Admin, Maintenance Staff, Complaint Tracking, Notifications,
--         Reports & Dashboard
--
-- Design notes / decisions made while reconciling the two spec docs:
--   1. Status workflow: the abstract doc lists 7 stages
--      (Submitted -> Verified -> Assigned -> In Progress -> Completed ->
--      Resident Confirmed -> Closed) while the Complaint Management module
--      doc lists 6 (...-> Resolved -> Closed). This schema uses the fuller
--      7-stage flow ('Resolved' instead of 'Completed') so resident
--      confirmation is trackable; drop 'Resident Confirmed' from the ENUM
--      if you want the simpler 6-stage flow instead.
--   2. "Remarks" mentioned separately in several modules are folded into
--      complaint_history.remarks rather than a separate remarks table,
--      since every remark the spec describes is tied to a status update.
--   3. flat_number lives on apartments, not users -- resident_apartment
--      is the join table, so a resident's unit can change over time
--      without losing history.
-- =====================================================================

CREATE DATABASE IF NOT EXISTS apartment_complaint_system
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE apartment_complaint_system;

-- ---------------------------------------------------------------------
-- 1. USERS  (residents, admins, maintenance staff)
-- ---------------------------------------------------------------------
CREATE TABLE users (
    user_id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    full_name       VARCHAR(120)  NOT NULL,
    email           VARCHAR(150)  NOT NULL,
    phone           VARCHAR(20)   NOT NULL,
    password_hash   VARCHAR(255)  NOT NULL,
    role            ENUM('resident','admin','maintenance_staff') NOT NULL,
    status          ENUM('active','inactive','suspended') NOT NULL DEFAULT 'active',
    staff_category  VARCHAR(60)   NULL,      -- e.g. 'Plumbing', 'Electrical' (maintenance_staff only)
    created_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    last_login      DATETIME      NULL,
    UNIQUE KEY uq_users_email (email),
    UNIQUE KEY uq_users_phone (phone),
    INDEX idx_users_role_status (role, status)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 2. APARTMENTS
-- ---------------------------------------------------------------------
CREATE TABLE apartments (
    apartment_id     INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    flat_number      VARCHAR(20)  NOT NULL,
    block            VARCHAR(20)  NOT NULL,
    floor            VARCHAR(10)  NULL,
    occupancy_status ENUM('occupied','vacant') NOT NULL DEFAULT 'vacant',
    UNIQUE KEY uq_block_flat (block, flat_number)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 3. RESIDENT <-> APARTMENT MAPPING
-- ---------------------------------------------------------------------
CREATE TABLE resident_apartment (
    id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id       INT UNSIGNED NOT NULL,
    apartment_id  INT UNSIGNED NOT NULL,
    is_current    BOOLEAN      NOT NULL DEFAULT TRUE,
    assigned_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (apartment_id) REFERENCES apartments(apartment_id) ON DELETE CASCADE,
    INDEX idx_resapt_apartment (apartment_id, is_current)
) ENGINE=InnoDB;
-- NOTE: MySQL has no partial/filtered unique index, so "only one current
-- resident per apartment" must be enforced in the application layer
-- (e.g. a transaction that sets is_current=FALSE on the old row before
-- inserting the new one).

-- ---------------------------------------------------------------------
-- 4. COMPLAINT CATEGORIES
-- ---------------------------------------------------------------------
CREATE TABLE complaint_categories (
    category_id  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name         VARCHAR(60)  NOT NULL,
    description  VARCHAR(255) NULL,
    is_active    BOOLEAN      NOT NULL DEFAULT TRUE,
    UNIQUE KEY uq_category_name (name)
) ENGINE=InnoDB;

INSERT INTO complaint_categories (name, description) VALUES
 ('Plumbing & Water', 'Water supply, leaks, plumbing issues'),
 ('Electrical',        'Electrical faults and wiring issues'),
 ('Lift/Elevator',     'Lift breakdowns and maintenance'),
 ('Cleaning',          'Cleaning and sanitation issues'),
 ('Security',          'Security concerns and incidents'),
 ('Parking',           'Parking related issues'),
 ('Maintenance',       'General maintenance requests'),
 ('Other',             'Issues not covered by other categories');

-- ---------------------------------------------------------------------
-- 5. COMPLAINTS
-- ---------------------------------------------------------------------
CREATE TABLE complaints (
    complaint_id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    complaint_code         VARCHAR(20)  NOT NULL,   -- human-readable, e.g. CMP-2026-000123
    resident_id            INT UNSIGNED NOT NULL,
    apartment_id            INT UNSIGNED NOT NULL,
    title                   VARCHAR(150) NOT NULL,
    category_id             INT UNSIGNED NOT NULL,
    problem_other           VARCHAR(150) NULL,       -- free-text detail when category = 'Other'
    priority                ENUM('Low','Medium','High','Emergency') NOT NULL DEFAULT 'Low',
    description             TEXT         NOT NULL,
    location                VARCHAR(150) NULL,       -- e.g. 'Kitchen', 'Parking - Slot 12'
    status                  ENUM('Submitted','Verified','Assigned','In Progress',
                                  'Resolved','Resident Confirmed','Closed')
                             NOT NULL DEFAULT 'Submitted',
    assigned_staff_id       INT UNSIGNED NULL,
    verified_by             INT UNSIGNED NULL,
    verified_at             DATETIME NULL,
    assigned_at             DATETIME NULL,
    resolved_at             DATETIME NULL,
    resident_confirmed_at   DATETIME NULL,
    closed_at               DATETIME NULL,
    rating                  TINYINT UNSIGNED NULL,   -- 1-5, set when the resident rates a confirmed/closed complaint
    feedback                TEXT NULL,
    created_at              DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at              DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_complaint_code (complaint_code),
    FOREIGN KEY (resident_id) REFERENCES users(user_id),
    FOREIGN KEY (apartment_id) REFERENCES apartments(apartment_id),
    FOREIGN KEY (category_id) REFERENCES complaint_categories(category_id),
    FOREIGN KEY (assigned_staff_id) REFERENCES users(user_id),
    FOREIGN KEY (verified_by) REFERENCES users(user_id),
    INDEX idx_complaints_status (status),
    INDEX idx_complaints_priority (priority),
    INDEX idx_complaints_category (category_id),
    INDEX idx_complaints_staff (assigned_staff_id),
    INDEX idx_complaints_resident (resident_id),
    INDEX idx_complaints_created (created_at)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 6. COMPLAINT STATUS HISTORY / REMARKS (audit trail)
-- ---------------------------------------------------------------------
CREATE TABLE complaint_history (
    history_id       INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    complaint_id     INT UNSIGNED NOT NULL,
    previous_status  VARCHAR(30) NULL,
    new_status       VARCHAR(30) NOT NULL,
    updated_by       INT UNSIGNED NOT NULL,
    remarks          TEXT NULL,
    created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (complaint_id) REFERENCES complaints(complaint_id) ON DELETE CASCADE,
    FOREIGN KEY (updated_by) REFERENCES users(user_id),
    INDEX idx_history_complaint (complaint_id, created_at)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 7. COMPLAINT EVIDENCE (photos/videos)
-- ---------------------------------------------------------------------
CREATE TABLE complaint_evidence (
    evidence_id     INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    complaint_id    INT UNSIGNED NOT NULL,
    uploaded_by     INT UNSIGNED NOT NULL,
    user_role       ENUM('resident','maintenance_staff','admin') NOT NULL,
    evidence_stage  ENUM('issue','verification','repair','completion') NOT NULL DEFAULT 'issue',
    file_name       VARCHAR(255) NOT NULL,
    file_type       VARCHAR(50)  NOT NULL,
    file_size       INT UNSIGNED NOT NULL,   -- bytes
    file_path       VARCHAR(500) NOT NULL,
    description     VARCHAR(255) NULL,
    uploaded_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (complaint_id) REFERENCES complaints(complaint_id) ON DELETE CASCADE,
    FOREIGN KEY (uploaded_by) REFERENCES users(user_id),
    INDEX idx_evidence_complaint (complaint_id, evidence_stage)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 8. NOTIFICATIONS
-- ---------------------------------------------------------------------
CREATE TABLE notifications (
    notification_id    INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id             INT UNSIGNED NOT NULL,   -- recipient
    complaint_id        INT UNSIGNED NULL,
    notification_type   VARCHAR(50)  NOT NULL,   -- e.g. 'complaint_assigned', 'status_changed'
    title                VARCHAR(150) NOT NULL,
    message              VARCHAR(500) NOT NULL,
    priority             ENUM('normal','high','emergency') NOT NULL DEFAULT 'normal',
    is_read              BOOLEAN NOT NULL DEFAULT FALSE,
    created_at           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    read_at              DATETIME NULL,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (complaint_id) REFERENCES complaints(complaint_id) ON DELETE SET NULL,
    INDEX idx_notifications_user_unread (user_id, is_read)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 9. NOTIFICATION PREFERENCES
-- ---------------------------------------------------------------------
CREATE TABLE notification_preferences (
    user_id                INT UNSIGNED PRIMARY KEY,
    email_enabled           BOOLEAN NOT NULL DEFAULT TRUE,
    notify_status_change    BOOLEAN NOT NULL DEFAULT TRUE,
    notify_assignment       BOOLEAN NOT NULL DEFAULT TRUE,
    notify_resolution       BOOLEAN NOT NULL DEFAULT TRUE,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 10. EMAIL DELIVERY LOG
-- ---------------------------------------------------------------------
CREATE TABLE email_logs (
    email_log_id     INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id           INT UNSIGNED NOT NULL,
    notification_id   INT UNSIGNED NULL,
    email_address     VARCHAR(150) NOT NULL,
    subject           VARCHAR(200) NOT NULL,
    status            ENUM('sent','failed','pending') NOT NULL DEFAULT 'pending',
    error_message     VARCHAR(500) NULL,
    sent_at           DATETIME NULL,
    created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (notification_id) REFERENCES notifications(notification_id) ON DELETE SET NULL,
    INDEX idx_emaillogs_status (status)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 11. PASSWORD RESET TOKENS
-- ---------------------------------------------------------------------
CREATE TABLE password_reset_tokens (
    token_id     INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id      INT UNSIGNED NOT NULL,
    token_hash   VARCHAR(255) NOT NULL,
    expires_at   DATETIME NOT NULL,
    used         BOOLEAN NOT NULL DEFAULT FALSE,
    created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    INDEX idx_reset_token_hash (token_hash)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 12. LOGIN OTPS (passwordless email sign-in)
-- ---------------------------------------------------------------------
CREATE TABLE login_otps (
    otp_id       INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id      INT UNSIGNED NOT NULL,
    code_hash    VARCHAR(255) NOT NULL,
    expires_at   DATETIME NOT NULL,
    attempts     TINYINT UNSIGNED NOT NULL DEFAULT 0,
    used         BOOLEAN NOT NULL DEFAULT FALSE,
    created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    INDEX idx_login_otps_user (user_id, used, expires_at)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 13. ANNOUNCEMENTS (admin broadcasts -- apartment notices, maintenance
--     windows, etc. -- fanned out as a Notification row per matching user)
-- ---------------------------------------------------------------------
CREATE TABLE announcements (
    announcement_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    admin_id        INT UNSIGNED NOT NULL,
    title           VARCHAR(150) NOT NULL,
    message         VARCHAR(1000) NOT NULL,
    audience        ENUM('all','resident','maintenance_staff') NOT NULL DEFAULT 'all',
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (admin_id) REFERENCES users(user_id),
    INDEX idx_announcements_created (created_at)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 14. AUDIT LOGS (admin actions)
-- ---------------------------------------------------------------------
CREATE TABLE audit_logs (
    audit_id     INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    admin_id     INT UNSIGNED NOT NULL,
    action       VARCHAR(100) NOT NULL,     -- e.g. 'verify_complaint', 'assign_staff'
    target_type  VARCHAR(50)  NOT NULL,     -- e.g. 'complaint', 'user'
    target_id    INT UNSIGNED NOT NULL,
    details      TEXT NULL,
    created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (admin_id) REFERENCES users(user_id),
    INDEX idx_audit_target (target_type, target_id)
) ENGINE=InnoDB;

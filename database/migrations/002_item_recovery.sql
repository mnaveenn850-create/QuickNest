-- Resident Item Recovery & Return Management — additive migration.
-- Safe to run once on an existing database; touches no existing data.
USE apartment_complaint_system;

CREATE TABLE IF NOT EXISTS app_settings (
    setting_key    VARCHAR(60) PRIMARY KEY,
    setting_value  VARCHAR(255) NOT NULL,
    updated_by     INT UNSIGNED NULL,
    updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (updated_by) REFERENCES users(user_id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS item_recovery_requests (
    id                    INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    request_id            VARCHAR(20) NOT NULL UNIQUE,            -- REC-2026-0001
    resident_id           INT UNSIGNED NOT NULL,
    apartment_id          INT UNSIGNED NULL,
    room_number           VARCHAR(40) NOT NULL,
    check_in_date         DATE NOT NULL,
    check_out_date        DATE NOT NULL,
    item_name             VARCHAR(120) NOT NULL,
    item_category         VARCHAR(40) NOT NULL,
    item_description      TEXT NOT NULL,
    last_seen_location    VARCHAR(150) NOT NULL,
    missing_date          DATE NOT NULL,
    item_photo            VARCHAR(255) NULL,
    additional_info       TEXT NULL,
    found_item_photo      VARCHAR(255) NULL,
    status                VARCHAR(40) NOT NULL DEFAULT 'Submitted',
    admin_remarks         TEXT NULL,
    verified_by           INT UNSIGNED NULL,
    closed_at             DATETIME NULL,
    created_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (resident_id) REFERENCES users(user_id) ON DELETE RESTRICT,
    FOREIGN KEY (apartment_id) REFERENCES apartments(apartment_id) ON DELETE SET NULL,
    FOREIGN KEY (verified_by) REFERENCES users(user_id) ON DELETE SET NULL,
    INDEX idx_recovery_resident (resident_id),
    INDEX idx_recovery_status (status),
    INDEX idx_recovery_created (created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS item_recovery_delivery (
    id                      INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    recovery_request_id     INT UNSIGNED NOT NULL UNIQUE,
    delivery_method         ENUM('Collection','Courier') NOT NULL,
    collection_date         DATE NULL,
    collection_time         VARCHAR(10) NULL,
    collection_remarks      VARCHAR(500) NULL,
    delivery_name           VARCHAR(120) NULL,
    address                 VARCHAR(300) NULL,
    city                    VARCHAR(80) NULL,
    state                   VARCHAR(80) NULL,
    pincode                 VARCHAR(10) NULL,
    phone                   VARCHAR(20) NULL,
    courier_company         VARCHAR(100) NULL,
    tracking_number         VARCHAR(100) NULL,
    dispatch_date           DATE NULL,
    expected_delivery_date  DATE NULL,
    courier_remarks         VARCHAR(500) NULL,
    delivery_status         ENUM('Not Started','Preparing Package','Shipped','In Transit','Delivered')
                                NOT NULL DEFAULT 'Not Started',
    delivered_date          DATETIME NULL,
    resident_confirmed      BOOLEAN NOT NULL DEFAULT FALSE,
    resident_confirmed_at   DATETIME NULL,
    admin_delivery_remarks  VARCHAR(500) NULL,
    created_at              DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at              DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (recovery_request_id) REFERENCES item_recovery_requests(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- No card/UPI data is ever stored: only the amount (set server-side), a
-- status, and the gateway/admin-supplied reference.
CREATE TABLE IF NOT EXISTS item_recovery_payment (
    id                    INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    recovery_request_id   INT UNSIGNED NOT NULL UNIQUE,
    amount                DECIMAL(10,2) NOT NULL,
    payment_status        ENUM('Payment Pending','Payment Initiated','Payment Completed','Payment Failed','Refunded')
                              NOT NULL DEFAULT 'Payment Pending',
    payment_reference     VARCHAR(100) NULL,
    failure_reason        VARCHAR(255) NULL,
    confirmed_by          INT UNSIGNED NULL,
    paid_at               DATETIME NULL,
    created_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (recovery_request_id) REFERENCES item_recovery_requests(id) ON DELETE CASCADE,
    FOREIGN KEY (confirmed_by) REFERENCES users(user_id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS item_recovery_history (
    id                    INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    recovery_request_id   INT UNSIGNED NOT NULL,
    previous_status       VARCHAR(40) NULL,
    new_status            VARCHAR(40) NOT NULL,
    changed_by            INT UNSIGNED NOT NULL,
    changed_by_role       VARCHAR(30) NOT NULL,
    remarks               TEXT NULL,
    created_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (recovery_request_id) REFERENCES item_recovery_requests(id) ON DELETE CASCADE,
    FOREIGN KEY (changed_by) REFERENCES users(user_id) ON DELETE RESTRICT,
    INDEX idx_recovery_history_req (recovery_request_id)
) ENGINE=InnoDB;

-- Reuse the existing notification system: just let a notification point at
-- a recovery request instead of a complaint.
ALTER TABLE notifications
    ADD COLUMN recovery_request_id INT UNSIGNED NULL AFTER complaint_id,
    ADD CONSTRAINT fk_notifications_recovery
        FOREIGN KEY (recovery_request_id) REFERENCES item_recovery_requests(id) ON DELETE SET NULL;

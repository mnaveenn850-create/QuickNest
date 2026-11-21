-- Store the SMTP provider's message ID for every email the server accepted, so
-- "sent" can be traced back to the provider (and to the recipient's mailbox).
-- Additive and nullable: existing rows keep working (their message_id is NULL).
ALTER TABLE email_logs
    ADD COLUMN message_id VARCHAR(255) NULL AFTER error_message;

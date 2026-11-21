-- Adds the "Common Area" complaint category used by the guided complaint form.
-- Idempotent: safe to run more than once.
INSERT INTO complaint_categories (name, description)
SELECT 'Common Area', 'Corridors, lobbies, gardens, terraces and other shared spaces'
WHERE NOT EXISTS (SELECT 1 FROM complaint_categories WHERE name = 'Common Area');

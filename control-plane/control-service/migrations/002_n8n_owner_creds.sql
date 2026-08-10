-- 002_n8n_owner_creds.sql — n8n owner credentials (UI login) to display on the final screen.
-- The end user needs to log into n8n if they wish; we recommend changing the password afterwards.
ALTER TABLE provisions ADD COLUMN IF NOT EXISTS n8n_owner_email    TEXT;
ALTER TABLE provisions ADD COLUMN IF NOT EXISTS n8n_owner_password TEXT;

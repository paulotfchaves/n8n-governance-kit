-- 003_purge_retention.sql — retenção declarada de PII (Task 7).
-- Índice que a retenção de requests usa: purgeOldRequests filtra por created_at.
CREATE INDEX IF NOT EXISTS provision_requests_created_idx ON provision_requests (created_at);

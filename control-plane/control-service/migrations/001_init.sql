-- 001_init.sql — schema fundacional do control-service.

CREATE TABLE IF NOT EXISTS buyers (
  provisioning_id        TEXT PRIMARY KEY,
  email                  TEXT UNIQUE NOT NULL CHECK (email = lower(trim(email))),
  nome                   TEXT,
  plano                  TEXT NOT NULL DEFAULT 'default',
  status                 TEXT NOT NULL DEFAULT 'whitelisted',
  hubla_user_id          TEXT,
  hubla_subscription_id  TEXT,
  n8n_url                TEXT,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS provision_requests (
  id            BIGSERIAL PRIMARY KEY,
  request_ip    TEXT,
  email         TEXT,
  project_name  TEXT,
  user_agent    TEXT,
  gate_result   TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS provisions (
  id            TEXT PRIMARY KEY,
  buyer_id      TEXT REFERENCES buyers(provisioning_id),
  request_ip    TEXT,
  project_name  TEXT,
  slug          TEXT,
  n8n_url       TEXT,
  kit_version   TEXT,
  download_token TEXT,
  phases        JSONB NOT NULL DEFAULT '[]'::jsonb,
  state         TEXT NOT NULL DEFAULT 'requested',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS provisions_buyer_month_idx ON provisions (buyer_id, created_at);

CREATE TABLE IF NOT EXISTS hubla_events (
  idempotency_key TEXT PRIMARY KEY,
  type            TEXT,
  received_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS updates_registry (
  version         TEXT PRIMARY KEY CHECK (version ~ '^\d{4}-\d{2}$'),
  artifacts       JSONB NOT NULL,
  min_kit_version TEXT,
  published_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

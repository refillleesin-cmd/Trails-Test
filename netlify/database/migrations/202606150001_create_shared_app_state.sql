CREATE TABLE IF NOT EXISTS shared_app_state (
  id text PRIMARY KEY,
  data jsonb,
  version bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text NOT NULL DEFAULT ''
);

INSERT INTO shared_app_state (id, data, version, updated_by)
VALUES ('primary', NULL, 0, '')
ON CONFLICT (id) DO NOTHING;

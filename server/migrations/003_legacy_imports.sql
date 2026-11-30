CREATE TABLE IF NOT EXISTS legacy_imports (
  imported_by uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  data_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (imported_by, data_hash)
);

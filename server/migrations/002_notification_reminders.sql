ALTER TABLE users ADD COLUMN IF NOT EXISTS reminder_days integer NOT NULL DEFAULT 3 CHECK (reminder_days IN (1, 3, 7));
CREATE TABLE IF NOT EXISTS notification_dedup (
  recipient_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  generated_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(recipient_id, generated_key)
);
CREATE INDEX IF NOT EXISTS notification_dedup_task_idx ON notification_dedup(task_id);

CREATE TABLE IF NOT EXISTS scada_schema_migrations (
    version integer PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO scada_schema_migrations (version) VALUES (1)
ON CONFLICT (version) DO NOTHING;

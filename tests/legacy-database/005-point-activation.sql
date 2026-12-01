ALTER TABLE scada_points ADD COLUMN IF NOT EXISTS enabled boolean NOT NULL DEFAULT false;
ALTER TABLE scada_points ADD COLUMN IF NOT EXISTS is_calculated boolean NOT NULL DEFAULT false;

INSERT INTO scada_schema_migrations (version) VALUES (5)
ON CONFLICT (version) DO NOTHING;

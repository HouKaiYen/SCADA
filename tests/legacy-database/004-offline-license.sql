CREATE TABLE IF NOT EXISTS scada_offline_license (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    payload text NOT NULL,
    signature text NOT NULL
);

INSERT INTO scada_schema_migrations (version) VALUES (4)
ON CONFLICT (version) DO NOTHING;

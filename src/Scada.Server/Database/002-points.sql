CREATE TABLE IF NOT EXISTS scada_device_categories (
    code text PRIMARY KEY,
    name text NOT NULL
);

INSERT INTO scada_device_categories (code, name) VALUES
    ('ventilation', '送排風'),
    ('water', '給排水'),
    ('security', '安全'),
    ('power', '電力'),
    ('fire', '消防'),
    ('lighting', '照明'),
    ('intercom', '對講機'),
    ('parking', '停管'),
    ('elevator', '電梯'),
    ('surveillance', '監視'),
    ('hvac', '空調'),
    ('access-control', '門禁')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS scada_devices (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    category_code text NOT NULL REFERENCES scada_device_categories(code),
    name text NOT NULL CHECK (length(trim(name)) > 0)
);

CREATE TABLE IF NOT EXISTS scada_points (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    device_id uuid NOT NULL REFERENCES scada_devices(id),
    name text NOT NULL CHECK (length(trim(name)) > 0)
);

CREATE TABLE IF NOT EXISTS scada_point_bindings (
    point_id uuid PRIMARY KEY REFERENCES scada_points(id),
    address text NOT NULL CHECK (length(trim(address)) > 0)
);

INSERT INTO scada_schema_migrations (version) VALUES (2)
ON CONFLICT (version) DO NOTHING;

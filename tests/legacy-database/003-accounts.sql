CREATE TABLE IF NOT EXISTS scada_accounts (
    username text PRIMARY KEY,
    password_hash text NOT NULL,
    role text NOT NULL CHECK (role IN ('administrator', 'engineer', 'operator', 'viewer')),
    password_change_required boolean NOT NULL DEFAULT false
);

BEGIN;
INSERT INTO scada_devices (id, category_code, name)
VALUES ('00000000-0000-0000-0000-000000000101', 'ventilation', 'BDD fan');

INSERT INTO scada_points (id, device_id, name)
VALUES ('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000101', 'Running');

CREATE TABLE graphics_reference (point_id uuid REFERENCES scada_points(id));
CREATE TABLE alarm_reference (point_id uuid REFERENCES scada_points(id));
INSERT INTO graphics_reference VALUES ('00000000-0000-0000-0000-000000000201');
INSERT INTO alarm_reference SELECT point_id FROM graphics_reference;

INSERT INTO scada_point_bindings (point_id, address)
SELECT point_id, 'coil:1' FROM graphics_reference;
UPDATE scada_point_bindings SET address = 'coil:2' WHERE point_id IN (SELECT point_id FROM graphics_reference);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM graphics_reference g
        JOIN alarm_reference a USING (point_id)
        JOIN scada_point_bindings b USING (point_id)
        WHERE b.address = 'coil:2'
    ) THEN
        RAISE EXCEPTION 'Both consumers must resolve the original point after rebinding';
    END IF;
    IF (SELECT count(*) FROM scada_device_categories) <> 13 THEN
        RAISE EXCEPTION 'Expected the twelve device categories and the communication module category';
    END IF;
END $$;
ROLLBACK;

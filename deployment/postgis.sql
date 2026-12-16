-- Optional PostgreSQL deployment step after Django migrations.
-- Run in a reviewed change window under a schema owner distinct from the runtime role.
BEGIN;
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE care_facilityrelease ADD COLUMN IF NOT EXISTS coordinates geography(Point,4326)
    GENERATED ALWAYS AS (ST_SetSRID(ST_MakePoint(longitude,latitude),4326)::geography) STORED;
CREATE INDEX IF NOT EXISTS facility_coordinates_gist ON care_facilityrelease USING gist(coordinates);
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='active_room_overlap' AND conrelid='surgery_appointments'::regclass) THEN
        ALTER TABLE surgery_appointments ADD CONSTRAINT active_room_overlap
            EXCLUDE USING gist (room_id WITH =, tstzrange("start","end",'[)') WITH &&)
            WHERE (status IN ('scheduled','confirmed','in_progress'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='active_surgeon_overlap' AND conrelid='surgery_appointments'::regclass) THEN
        ALTER TABLE surgery_appointments ADD CONSTRAINT active_surgeon_overlap
            EXCLUDE USING gist (surgeon_id WITH =, tstzrange("start","end",'[)') WITH &&)
            WHERE (status IN ('scheduled','confirmed','in_progress'));
    END IF;
END $$;
CREATE OR REPLACE FUNCTION prevent_history_rewrite() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Historical records are append only';
END $$;
CREATE OR REPLACE TRIGGER preserve_audit BEFORE UPDATE OR DELETE OR TRUNCATE ON audit_logs
    FOR EACH STATEMENT EXECUTE FUNCTION prevent_history_rewrite();
CREATE OR REPLACE TRIGGER preserve_appointments BEFORE UPDATE OR DELETE OR TRUNCATE ON appointment_history
    FOR EACH STATEMENT EXECUTE FUNCTION prevent_history_rewrite();
COMMIT;

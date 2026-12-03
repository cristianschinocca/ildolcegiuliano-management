import { pool } from '../auth.js'

export async function migrateMenu() {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock($1)', [94721001])
    await client.query(`
      CREATE TABLE IF NOT EXISTS menu_schema_migrations (
        version integer PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `)
    const applied = await client.query('SELECT 1 FROM menu_schema_migrations WHERE version = $1', [1])
    if (!applied.rowCount) {
      await client.query(`
        CREATE TABLE menu_categories (
          id uuid PRIMARY KEY,
          name varchar(100) NOT NULL CHECK (length(trim(name)) > 0),
          position integer NOT NULL CHECK (position >= 0),
          favorite boolean NOT NULL DEFAULT false,
          CONSTRAINT menu_categories_position_unique UNIQUE (position) DEFERRABLE INITIALLY DEFERRED
        );
        CREATE TABLE menu_products (
          id uuid PRIMARY KEY,
          category_id uuid NOT NULL REFERENCES menu_categories(id) ON DELETE RESTRICT,
          name varchar(100) NOT NULL CHECK (length(trim(name)) > 0),
          description varchar(300) NOT NULL DEFAULT '',
          price_cents integer NOT NULL CHECK (price_cents >= 0),
          image_url varchar(2048),
          note varchar(100),
          position integer NOT NULL CHECK (position >= 0),
          favorite boolean NOT NULL DEFAULT false,
          CONSTRAINT menu_products_position_unique UNIQUE (category_id, position) DEFERRABLE INITIALLY DEFERRED
        );
        CREATE INDEX menu_products_category_order_idx ON menu_products (category_id, position);
      `)
      await client.query('INSERT INTO menu_schema_migrations (version) VALUES ($1)', [1])
    }
    const appliedV2 = await client.query('SELECT 1 FROM menu_schema_migrations WHERE version = $1', [2])
    if (!appliedV2.rowCount) {
      await client.query(`
        CREATE TABLE menu_photos (id uuid PRIMARY KEY, content_type text NOT NULL, data bytea NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
        CREATE TABLE menu_qr_settings (id boolean PRIMARY KEY DEFAULT true CHECK (id), menu_url text NOT NULL DEFAULT '', ssid text NOT NULL DEFAULT '', security text NOT NULL DEFAULT 'WPA', encrypted_password text NOT NULL DEFAULT '');
      `)
      await client.query('INSERT INTO menu_schema_migrations (version) VALUES ($1)', [2])
    }
    const appliedV3 = await client.query('SELECT 1 FROM menu_schema_migrations WHERE version = $1', [3])
    const authTable = await client.query(`SELECT to_regclass('"user"') AS table_name`)
    if (!appliedV3.rowCount && authTable.rows[0].table_name) {
      const users = await client.query('SELECT id FROM "user"')
      if (users.rowCount && users.rowCount > 1) throw new Error('No se puede asignar el dueño automáticamente: existe más de una cuenta.')
      await client.query(`ALTER TABLE "user" ADD COLUMN team_role text NOT NULL DEFAULT 'employee' CHECK (team_role IN ('owner', 'employee'))`)
      if (users.rowCount === 1) await client.query(`UPDATE "user" SET team_role = 'owner' WHERE id = $1`, [users.rows[0].id])
      await client.query('INSERT INTO menu_schema_migrations (version) VALUES ($1)', [3])
    }
    const appliedV4 = await client.query('SELECT 1 FROM menu_schema_migrations WHERE version = $1', [4])
    const sessionTable = await client.query(`SELECT to_regclass('"session"') AS table_name`)
    if (!appliedV4.rowCount && sessionTable.rows[0].table_name) {
      const active = await client.query('SELECT count(*)::int AS count FROM "session" WHERE "expiresAt" > now()')
      if (active.rows[0].count > 6) throw new Error('Hay más de seis sesiones activas. Cerrá sesiones antes de aplicar la migración.')
      await client.query(`
        CREATE FUNCTION enforce_active_session_limit() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW."expiresAt" > now() THEN
            PERFORM pg_advisory_xact_lock(94721004);
            IF (SELECT count(*) FROM "session" WHERE "expiresAt" > now() AND id <> NEW.id) >= 6 THEN
              RAISE EXCEPTION 'SESSION_LIMIT_REACHED' USING ERRCODE = 'P0001';
            END IF;
          END IF;
          RETURN NEW;
        END;
        $$;
        CREATE TRIGGER enforce_active_session_limit BEFORE INSERT OR UPDATE OF "expiresAt" ON "session"
        FOR EACH ROW EXECUTE FUNCTION enforce_active_session_limit();
      `)
      await client.query('INSERT INTO menu_schema_migrations (version) VALUES ($1)', [4])
    }
    const appliedV5 = await client.query('SELECT 1 FROM menu_schema_migrations WHERE version = $1', [5])
    if (!appliedV5.rowCount) {
      await client.query('ALTER TABLE menu_photos ADD COLUMN thumbnail bytea')
      await client.query('INSERT INTO menu_schema_migrations (version) VALUES ($1)', [5])
    }
    const appliedV6 = await client.query('SELECT 1 FROM menu_schema_migrations WHERE version = $1', [6])
    if (!appliedV6.rowCount) {
      await client.query(`ALTER TABLE menu_photos ALTER COLUMN data DROP NOT NULL;
        ALTER TABLE menu_photos ADD COLUMN storage_key text;
        ALTER TABLE menu_photos ADD CONSTRAINT menu_photos_storage_check CHECK (
          (storage_key IS NULL AND data IS NOT NULL) OR (storage_key IS NOT NULL AND data IS NULL AND thumbnail IS NULL)
        )`)
      await client.query('INSERT INTO menu_schema_migrations (version) VALUES ($1)', [6])
    }
    const appliedV7 = await client.query('SELECT 1 FROM menu_schema_migrations WHERE version = $1', [7])
    if (!appliedV7.rowCount) {
      await client.query('CREATE TABLE photo_deletion_queue (storage_key text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now())')
      await client.query('INSERT INTO menu_schema_migrations (version) VALUES ($1)', [7])
    }
    const appliedV8 = await client.query('SELECT 1 FROM menu_schema_migrations WHERE version = $1', [8])
    if (!appliedV8.rowCount) {
      await client.query('ALTER TABLE menu_photos ADD COLUMN staged_until timestamptz')
      await client.query('INSERT INTO menu_schema_migrations (version) VALUES ($1)', [8])
    }
    const appliedV9 = await client.query('SELECT 1 FROM menu_schema_migrations WHERE version = $1', [9])
    if (!appliedV9.rowCount && sessionTable.rows[0].table_name) {
      await client.query(`UPDATE "session" SET "expiresAt" = LEAST("expiresAt", "updatedAt" + interval '1 day')`)
      await client.query('INSERT INTO menu_schema_migrations (version) VALUES ($1)', [9])
    }
    const appliedV10 = await client.query('SELECT 1 FROM menu_schema_migrations WHERE version = $1', [10])
    if (!appliedV10.rowCount) {
      await client.query('ALTER TABLE menu_products ADD COLUMN visible boolean NOT NULL DEFAULT true')
      await client.query('INSERT INTO menu_schema_migrations (version) VALUES ($1)', [10])
    }
    const appliedV11 = await client.query('SELECT 1 FROM menu_schema_migrations WHERE version = $1', [11])
    if (!appliedV11.rowCount) {
      await client.query('ALTER TABLE menu_products ADD COLUMN price_per_unit boolean NOT NULL DEFAULT false')
      await client.query('INSERT INTO menu_schema_migrations (version) VALUES ($1)', [11])
    }
    const appliedV12 = await client.query('SELECT 1 FROM menu_schema_migrations WHERE version = $1', [12])
    if (!appliedV12.rowCount) {
      await client.query('ALTER TABLE menu_products ADD COLUMN dozen_price_cents integer CHECK (dozen_price_cents >= 0)')
      await client.query('INSERT INTO menu_schema_migrations (version) VALUES ($1)', [12])
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

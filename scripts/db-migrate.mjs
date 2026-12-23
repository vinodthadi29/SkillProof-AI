#!/usr/bin/env node
/*
 * Applies every SQL file in supabase/migrations exactly once, in filename
 * order, each inside its own transaction. Applied files are tracked in
 * public.schema_migrations.
 *
 * Usage: node scripts/db-migrate.mjs
 * Connection string: POSTGRES_URL (or POSTGRES_URL_NON_POOLING), loaded from
 * the environment or .env.development.local.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function loadEnvFile() {
  const file = join(root, '.env.development.local');
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    if (process.env[key]) continue;
    process.env[key] = rawValue.replace(/^['"]|['"]$/g, '');
  }
}

loadEnvFile();

const connectionString = process.env.POSTGRES_URL_NON_POOLING || process.env.POSTGRES_URL;
if (!connectionString) {
  console.error('Missing POSTGRES_URL / POSTGRES_URL_NON_POOLING');
  process.exit(1);
}

const migrationsDir = join(root, 'supabase', 'migrations');
const files = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();

// The sandbox terminates TLS with an internal CA; drop any sslmode from the
// URL so our explicit ssl settings win.
const cleanUrl = new URL(connectionString);
cleanUrl.searchParams.delete('sslmode');
cleanUrl.searchParams.delete('uselibpqcompat');
const client = new pg.Client({ connectionString: cleanUrl.toString(), ssl: { rejectUnauthorized: false } });
await client.connect();

try {
  await client.query(`
    CREATE TABLE IF NOT EXISTS public.schema_migrations (
      id text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  for (const file of files) {
    const { rows } = await client.query('SELECT 1 FROM public.schema_migrations WHERE id = $1', [file]);
    if (rows.length > 0) {
      console.log(`skip   ${file}`);
      continue;
    }
    const sql = readFileSync(join(migrationsDir, file), 'utf8');
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO public.schema_migrations (id) VALUES ($1)', [file]);
      await client.query('COMMIT');
      console.log(`apply  ${file}`);
    } catch (error) {
      await client.query('ROLLBACK');
      console.error(`FAILED ${file}: ${error.message}`);
      process.exitCode = 1;
      break;
    }
  }
} finally {
  await client.end();
}

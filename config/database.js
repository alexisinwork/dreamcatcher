import pg from 'pg';

const { Pool } = pg;

const isProduction = process.env.NODE_ENV === 'production';

/**
 * Render exposes a Postgres instance under two hostnames:
 *
 *   Internal  dpg-xxxx-a                          resolves only inside Render
 *   External  dpg-xxxx-a.<region>-postgres.render.com   resolves anywhere
 *
 * Deployed, DATABASE_URL (internal) is the one to use — it is faster and keeps
 * traffic off the public internet. Locally it cannot resolve at all and fails
 * with ENOTFOUND, so development reads EXTERNAL_DATABASE_URL instead.
 *
 * Production deliberately ignores EXTERNAL_DATABASE_URL: if the external string
 * ever leaks into the deployed environment, this keeps live traffic on the
 * private network rather than silently routing it over the internet.
 */
const connectionString = isProduction
  ? process.env.DATABASE_URL
  : process.env.EXTERNAL_DATABASE_URL || process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    isProduction
      ? 'DATABASE_URL is not set (production).'
      : 'Set EXTERNAL_DATABASE_URL to Render\'s External Database URL for local development, or DATABASE_URL to any reachable Postgres.',
  );
}

const pool = new Pool({
  connectionString,
  // Render's Postgres presents a certificate Node's default CA bundle does not
  // trust, so verification is off. The connection is encrypted but not
  // authenticated. That was a small risk over Render's private network; over
  // the external hostname it crosses the public internet, so prefer pinning
  // Render's CA certificate here (ssl: { ca }) once you have it.
  ssl: {
    rejectUnauthorized: false,
  },
});

export default pool;

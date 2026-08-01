// Must be the first import: ESM evaluates imports before this module's body,
// so .env has to be loaded before any module that reads process.env at import
// time (utils/ai-openai.js builds its client there).
import 'dotenv/config';

import express from 'express';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import helmet from 'helmet'
import pool from './config/database.js';
import { initDatabase } from './config/database-init.js';
import dreamsRouter from './routes/dreams.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();

const isProduction = process.env.NODE_ENV === 'production';

// Add securiy headers
if (isProduction) {
  app.use(helmet());
}

const PORT = process.env.PORT || 3001;
 
// Middleware
app.use(express.json());
app.use(express.static(join(__dirname, 'public')));

// health endpoint
app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({
      status: 'ok',
      db: 'connected',
      uptime: process.uptime()
    });
  } catch (err) {
    res.status(503).json({
      status: 'error',
      db: 'disconnected',
      message: err.message,
      uptime: process.uptime()
    })
  }
})

// API Routes
app.use('/api/dreams', dreamsRouter);

// Listen first, so the port is bound and the front end is served regardless of
// how schema setup goes. Previously this was gated on the database, so an
// unreachable Postgres meant no port was bound at all.
const server = app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});

/**
 * Graceful shutdown.
 *
 * POST, never GET: a GET route is reachable by a browser prefetch, a link
 * crawler, or an <img src> on any page, so anything that merely touches the URL
 * could kill the service.
 *
 * Off in production unless SHUTDOWN_TOKEN is set, and token-checked whenever
 * that variable exists. An open shutdown endpoint on a public host is a
 * one-request denial of service — on Render it would restart, so a loop of
 * requests keeps the service permanently down.
 */
app.post('/shutdown', (req, res) => {
  const token = process.env.SHUTDOWN_TOKEN;

  if (isProduction && !token) {
    return res.status(404).json({ error: 'Not found' });
  }
  if (token && req.get('x-shutdown-token') !== token) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  // Reply before tearing anything down, so the caller gets an answer rather
  // than a dropped connection. Same teardown path as SIGTERM.
  res.json({ status: 'shutting down', uptime: process.uptime() });
  gracefulShutdown('Shutdown requested over HTTP');
});

// Schema setup runs alongside. A failure here is fatal on purpose: exiting
// non-zero makes Render mark the deploy failed and restart, rather than leaving
// a server up that would 500 on every write. Outages *after* a successful boot
// are not fatal — those are what /health reports.
initDatabase().catch(error => {
  console.error('Database initialization failed, exiting:', error.message);
  process.exit(1)
});

// Render sends SIGTERM on every deploy, restart, and scale-down.
process.on('SIGTERM', () => gracefulShutdown('SIGTERM received'));
process.on('SIGINT', () => gracefulShutdown('SIGINT received'));

// The single teardown path, shared by the signals above and POST /shutdown.
async function gracefulShutdown(reason) {
  console.log(`${reason}, shutting down gracefully`);

  // Close the server first (stop accepting new connections)
  server.close(() => {
    console.log('HTTP server closed');
  });

  // A keep-alive connection can hold server.close() open indefinitely. Don't
  // wait on it forever; unref() so this timer never delays a clean exit.
  setTimeout(() => {
    console.error('Shutdown timed out after 5s, exiting anyway');
    process.exit(0);
  }, 5000).unref();

  // Then close database pool
  try {
    await pool.end();
    console.log('Database pool closed');
    process.exit(0)
  } catch (error) {
    console.error('Error closing database pool:', error);
    process.exit(1)
  }
}
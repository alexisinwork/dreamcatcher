import 'dotenv/config';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import express from 'express';

import { initDatabase } from './config/initDatabase.js';
import { closeDatabase } from './config/database.js';
import dreamsRouter from './routes/dreams.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

// 3001, not 3000 — PollyGlot in the sibling repo already uses 3000.
const { AI_KEY, AI_URL, AI_MODEL, PORT = 3001 } = process.env;

// Fail at boot rather than on the first user request.
for (const [name, value] of Object.entries({ AI_KEY, AI_URL, AI_MODEL })) {
  if (!value) {
    console.error(`Missing ${name}. Copy .env.example to .env and fill it in.`);
    process.exit(1);
  }
}

const app = express();

app.use(express.json({ limit: '64kb' }));

// The front end is plain HTML/CSS/JS — no build step, Express serves it directly.
app.use(express.static(join(__dirname, 'public')));

app.use('/api/dreams', dreamsRouter);

app.get('/api/health', (req, res) => res.json({ ok: true }));

// Any unmatched request is a mistyped URL, not a client-side route.
app.use((req, res) => res.status(404).json({ error: 'Not found' }));

// Create the dreams table before accepting traffic, so the first request
// can't race the schema.
await initDatabase();

const server = app.listen(PORT, () => {
  console.log(`DreamCatcher running on http://localhost:${PORT}`);
});

// Close the SQLite handle so the file is left in a clean state on Ctrl-C.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(async () => {
      await closeDatabase();
      process.exit(0);
    });
  });
}

# DreamCatcher

Record your dreams and get an AI interpretation of each one. Vanilla JS front
end, Express API, SQLite for storage. The API key stays on the server and is
never sent to the browser.

**Why this project exists:** the app itself is deliberately small — the point is
to practice the *deployment* process for AI apps rather than the app-building
part. Getting an AI app onto a host surfaces a set of problems that never come
up on localhost: keeping the provider API key server-side and out of the image,
supplying it as a platform secret instead of a `.env` file, binding to the
port the host assigns, surviving an ephemeral filesystem, and paying for
inference from a machine you don't control. Deployment here is done with
[Render](https://render.com) — see [Deployment](#deployment).

Part of the [AI Engineering](https://github.com/alexisinwork/ai_engineering)
umbrella repo.

## Running it

```bash
npm install
cp .env.example .env   # then fill in AI_KEY
npm run dev
```

Open http://localhost:3001.

`npm run dev` restarts the server on file changes; `npm start` runs it once.

## Configuration

All config lives in `.env` — see `.env.example` for the annotated version.

| Variable | Purpose |
| --- | --- |
| `AI_URL` | Provider base URL. Any OpenAI-compatible endpoint works. |
| `AI_KEY` | API key for that provider. |
| `AI_MODEL` | Model used to interpret dreams. |
| `PORT` | Port for the Express server. Defaults to `3001`. |
| `DATABASE_PATH` | Optional. Defaults to `./dreams.db`. |

The server exits at boot if `AI_URL`, `AI_KEY`, or `AI_MODEL` is missing, rather
than failing on the first user request. Added staging env.

## Layout

```
server.js              Express app — serves the API and the front end
config/database.js     SQLite connection (opened lazily, reused)
config/initDatabase.js Creates the dreams table at boot
routes/dreams.js       REST handlers for /api/dreams
utils/ai-openai.js     Interpretation via the OpenAI SDK  ← in use
utils/ai-gemini.js     Same contract, Google Gemini SDK   ← alternative
utils/validateText.js  Input validation for dream text
public/                index.html, styles.css, app.js, dream-logo.png
```

## API

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/dreams` | All dreams, newest first. |
| `GET` | `/api/dreams/:id` | A single dream. |
| `POST` | `/api/dreams` | `{ dream_text }` → interprets, saves, returns the record. |
| `DELETE` | `/api/dreams/:id` | Delete a dream. |
| `GET` | `/api/health` | Liveness check. |

## Swapping the AI provider

`utils/ai-gemini.js` exports the same `getDreamInterpretation(dreamText)`
function against Google's SDK. To use it, install `@google/generative-ai`, set
`GEMINI_API_KEY`, and change the import in `routes/dreams.js`.

Staying on `ai-openai.js` and just repointing `AI_URL` covers Groq, OpenRouter,
and anything else OpenAI-compatible without touching code.

## Deployment

Deployed on [Render](https://render.com) as a Web Service, straight from this
GitHub repo — Render rebuilds on every push to `main`.

| Setting | Value |
| --- | --- |
| Environment | Node |
| Build command | `npm install` |
| Start command | `npm start` |
| Health check path | `/api/health` |

### Environment variables

Set these in Render's **Environment** tab, not in a file. `.env` is gitignored
and never reaches the server, which is the whole point — the provider key lives
in the platform's secret store and is injected at runtime.

`AI_URL`, `AI_KEY`, `AI_MODEL`, and optionally `AI_MAX_TOKENS` /
`AI_REASONING_EFFORT`. The server refuses to boot if the first three are
missing, so a misconfigured deploy fails at startup and gets caught by the
health check, rather than returning errors to real users.

Do **not** set `PORT`. Render assigns one and passes it in; `server.js` reads
`process.env.PORT` and only falls back to 3001 locally. Hardcoding a port is
the most common reason a first deploy is marked unhealthy.

### Persisting the database

SQLite writes to a file, and Render's filesystem is ephemeral — without a disk,
every deploy and every restart silently wipes the dream journal.

Attach a Render **Disk**, mount it at `/data`, and set:

```
DATABASE_PATH=/data/dreams.db
```

`config/database.js` reads `DATABASE_PATH` and falls back to `./dreams.db`, so
this needs no code change. Note that a service with a disk attached cannot
scale beyond one instance — fine here, and a useful thing to run into, since
it is exactly the constraint that pushes real apps toward a managed database.

### Free tier

Free instances spin down after inactivity, so the first request after an idle
period waits for a cold start. The dream journal itself survives that if a disk
is attached; without one it does not.

## Notes

`dreams.db` is gitignored — it holds personal dream entries, and the table is
recreated automatically on first run.

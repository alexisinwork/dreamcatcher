# DreamCatcher

Record your dreams and get an AI interpretation of each one. Vanilla JS front
end, Express API, SQLite for storage. The API key stays on the server and is
never sent to the browser.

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
than failing on the first user request.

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

## Notes

`dreams.db` is gitignored — it holds personal dream entries, and the table is
recreated automatically on first run.

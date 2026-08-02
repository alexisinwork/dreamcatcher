# Theory — Provider Portability, Statelessness, and Shipping to Production

DreamCatcher is the deployment project in this repo. The AI call is the
simplest of the set — one prompt, one response — and everything interesting is
around it: swapping model vendors without touching routes, storing what the
model produced because the model itself remembers nothing, and the environment
differences that only appear once something is actually deployed. Code lives in
`utils/ai-openai.js`, `utils/ai-gemini.js`, `routes/dreams.js`, and
`config/database.js`.

---

## 1. The model is stateless; your database is not

This is the concept the app's architecture is built on, and it is the one most
often misunderstood.

**A language model has no memory.** Not "limited memory" — none. Each API call
is independent. The model sees exactly the messages in that request and nothing
else. When ChatGPT appears to remember your last message, that is the *client*
resending the transcript, not the model recalling anything.

So an app that wants continuity has to store it. DreamCatcher stores dreams and
their interpretations in Postgres:

```sql
CREATE TABLE IF NOT EXISTS dreams (
  id SERIAL PRIMARY KEY,
  dream_text TEXT NOT NULL,
  interpretation TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
)
```

Note what is stored: **the generated interpretation, not just the prompt.**
That is a deliberate and generally correct choice, for four reasons.

- **Cost.** Regenerating on every page view means paying per view.
- **Latency.** A database read is milliseconds; a model call is seconds.
- **Determinism.** Generation is non-deterministic. Regenerate and the user
  gets a *different* interpretation of the same dream, which reads as a bug.
- **Availability.** `routes/dreams.js` returns 503 when the AI is down — but
  only for *new* dreams. Everything already interpreted still loads.

The general rule: **treat generated content as expensive, non-reproducible
data, and persist it like any other user data.** Regenerate only when you
explicitly want a new result.

Notice too that this app sends no conversation history at all. Each
interpretation sees one dream. That keeps every request cheap and bounded — and
as `../PollyGlot/THEORY.md` explains, it also caps the blast radius of any
prompt injection, since nothing carries between requests.

---

## 2. Provider portability — two shapes for the same job

The repo ships two interchangeable implementations:

```js
// routes/dreams.js
import { getDreamInterpretation } from '../utils/ai-openai.js'; // or '../utils/ai-gemini.js'
```

Both files export the same function with the same signature. Swapping vendors
is one import line, because the route knows nothing about how the interpretation
is produced. This is plain dependency inversion, and it is the single highest-
value pattern in AI application code — model vendors are the fastest-moving
dependency you have.

### The shapes are genuinely different

| | OpenAI (`ai-openai.js`) | Gemini (`ai-gemini.js`) |
| --- | --- | --- |
| Client | `new OpenAI({ apiKey, baseURL })` | `new GoogleGenerativeAI(key)` |
| System prompt | A `{role: 'system'}` entry in `messages` | `systemInstruction` on the model object |
| Call | `chat.completions.create({ messages })` | `generativeModel.generateContent(text)` |
| Output | `choices[0].message.content` | `response.text()` |
| Token cap | `max_completion_tokens` | `maxOutputTokens` in generation config |

Same task, same underlying idea, incompatible surfaces. This is why the
abstraction has to live in *your* code: there is no universal SDK that makes
these identical.

### Two levels of portability

There are actually two distinct mechanisms here, and it is worth not confusing
them:

**Wire-level compatibility.** `ai-openai.js` accepts a `baseURL`:

```js
const openai = new OpenAI({ apiKey: process.env.AI_KEY, baseURL: process.env.AI_URL });
```

Many providers — Groq, OpenRouter, Together, local Ollama — implement OpenAI's
HTTP shape. For those, changing vendor is an environment variable and the
*same file* works. That is the `AI_URL`/`AI_KEY`/`AI_MODEL` triple used across
this repo.

**Code-level abstraction.** Gemini does *not* speak the OpenAI shape through
its native SDK, so portability there requires a second implementation behind
the same interface — exactly what `ai-gemini.js` is.

Use the first where you can and the second where you must. And know the limit
of the first: OpenAI-compatible endpoints implement the common subset. Anything
distinctive — a provider's reasoning controls, prompt caching, server-side tool
use — usually is not in it. Portability and depth pull against each other, and
that tension is a design decision rather than an oversight.

---

## 3. Reasoning models, again — and the parameter that renamed itself

`ai-openai.js` carries two comments that are among the most practically useful
in this repo.

**Token budget covers invisible work:**

```js
// Reasoning models spend this budget on hidden reasoning before writing any
// prose, so a tight ceiling comes back empty.
const maxTokens = Number(process.env.AI_MAX_TOKENS) || 2000;
```

Reasoning models generate internal reasoning tokens that are billed but never
returned. The ceiling covers both, so a budget sized for "about a paragraph"
can be consumed entirely by thinking, returning an empty string with no error.
`../PollyGlot/THEORY.md` documents the identical trap. The 2000 default here is
deliberately generous for a 2–3 paragraph answer.

**The parameter changed name:**

```js
// Not `max_tokens`: gpt-5 and the o-series reject it with a 400
// (unsupported_parameter). max_completion_tokens works for both families.
max_completion_tokens: maxTokens,
```

`max_tokens` predates hidden reasoning, when output tokens were the only kind.
`max_completion_tokens` names what it now actually bounds. Copy an older
tutorial into a reasoning model and you get a 400.

**Optional parameters must stay optional:**

```js
const effort = process.env.AI_REASONING_EFFORT;
...
...(effort ? { reasoning_effort: effort } : {}),
```

`reasoning_effort` is accepted by reasoning models and *rejected* by
`gpt-4o-mini`. Spreading it in conditionally is what keeps one file working
across both families. Any code that hardcodes a model-family-specific parameter
is code that breaks on upgrade.

**Empty output is an error, not an empty string:**

```js
if (!content) {
  throw new Error(`Model returned no text (finish_reason: ${...})`);
}
```

`finish_reason` tells you *why* generation stopped — natural end, token limit,
content filter, tool call. Surfacing it turns "the app showed a blank card"
into a diagnosable failure.

---

## 4. Failure isolation

`routes/dreams.js` separates two failure domains inside one request:

```js
try {
  interpretation = await getDreamInterpretation(validation.value);
} catch (aiError) {
  return res.status(503).json({ error: 'AI service temporarily unavailable.', type: 'ai_error' });
}
// ...then the database insert, with its own error handling
```

Three things worth copying:

- **The AI call has its own try/catch.** A model outage is not a database
  outage, and conflating them produces a generic 500 that helps nobody.
- **503, not 500.** "Try again later" — semantically correct for a transient
  upstream dependency, and it tells clients that retrying is reasonable.
- **A `type` field.** The front end can distinguish validation, AI, and server
  errors and respond appropriately, instead of string-matching messages.

Validation runs *before* the model call (`utils/validateText.js`). Rejecting
bad input early costs nothing; discovering it after paying for a generation
costs money. Validate first, always.

The same instinct appears in `config/database-init.js`, where a swallowed error
is explicitly rethrown:

> Rethrow: swallowing this left the table missing while init looked like it
> succeeded, so the real failure only surfaced later as "relation dreams does
> not exist" on the first insert.

A logged-and-ignored error at startup converts a clear boot failure into a
mysterious runtime one. Fail loudly at the point of failure.

---

## 5. Deployment realities

This is the project where "works locally" and "works deployed" diverge, and
`config/database.js` documents the sharpest example.

### The two-hostname problem

Render exposes Postgres under an internal hostname (resolves only inside
Render's network — faster, private) and an external one (resolves anywhere).
Deployed, you want internal. Locally, internal does not resolve at all and
fails with `ENOTFOUND`. Hence:

```js
const isProduction = process.env.NODE_ENV === 'production';
```

…selecting `DATABASE_URL` in production and `EXTERNAL_DATABASE_URL` in
development. The comment adds the security reasoning:

> Production deliberately ignores `EXTERNAL_DATABASE_URL`: if the external
> string ever leaks into the deployed environment, this keeps live traffic on
> the private network rather than silently routing it over the internet.

That is the pattern worth generalizing: when environments differ, make the
*safe* choice structurally impossible to override by accident, rather than
relying on the right variable being set.

### Connection pooling

`pg.Pool` rather than a single connection. Each Postgres connection is a
server-side process, and opening one per request is slow and exhausts limits
fast. A pool reuses a bounded set. `client.release()` in a `finally` block is
mandatory — a leaked connection is never returned, and the pool eventually
deadlocks with every request waiting forever.

### Configuration is environment, not code

Every deployment-varying value — database URL, API key, model name, token
budget, reasoning effort, port — is an environment variable. Nothing about the
running instance requires a code change, which is what makes the same commit
deployable to a laptop and to Render.

### The AI-specific deployment concerns

Beyond ordinary web-app deployment, model calls add:

- **Latency.** Seconds, not milliseconds. Platform request timeouts, load
  balancer timeouts, and free-tier limits all become relevant. Streaming (see
  `../AskGenie/THEORY.md`) is the standard mitigation.
- **Cost per request.** A deployed endpoint that proxies a paid API is a
  publicly reachable spending endpoint. AskGenie and PollyGlot both add rate
  limiting for this reason.
- **Upstream availability.** Your uptime is now bounded by your model
  provider's, which is exactly why the 503 path exists.
- **Cold starts.** Free tiers sleep. First request after idle pays container
  start *plus* model latency.

---

## 6. Related reading in this repo

- `../PollyGlot/THEORY.md` — reasoning tokens, prompt injection, and modality
  differences, in more depth.
- `../AskGenie/THEORY.md` — streaming, tool use, and prompt design.
- `../OllamaPracticeMistral/THEORY.md` — what "provider" actually means, and
  the full local vs. hosted vs. first-party comparison behind the `AI_URL`
  variable.

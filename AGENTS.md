# AGENTS.md

Dream journal with AI interpretations. The project used to practise deploying
AI apps -- it runs on Render. Express, SQLite locally and Postgres in
production.

Part of [ai_engineering](https://github.com/alexisinwork/ai_engineering).

## Setup

```bash
npm install
cp .env.example .env
npm run dev        # node --watch server.js
```

## Commands

| | |
| --- | --- |
| `npm run dev` | watch mode |
| `npm start` | what Render runs |

## Conventions

- **Two databases.** `sqlite3` locally, `pg` in production. Any schema change
  must be applied to both paths, and anything that works only in SQLite is a
  bug that surfaces on deploy.
- **Deployment is the point of this project.** Treat a change that breaks the
  Render build as a failure of the change, not of the platform.
- Work happens on the `staging` branch; `main` is what deploys.
- `helmet` is on -- keep it.

## Non-negotiables

- **Complexity and development time are not factors.** Never scope work down,
  pick a simpler approach, or skip a step because it is hard or would take
  longer. When there is a right way and a quick way, take the right way. Do not
  offer the quick way as an alternative, and do not cite effort, complexity or
  time as a reason for any decision.
- **Measure, do not guess.** Thresholds, chunk sizes, limits and model choices
  are derived from the data and the number is recorded. A guessed value that
  appears to work is the specific failure this codebase is built to prevent.
- **Evals call the real function.** Never test a copy of a code path. If a stage
  cannot be reached from Node because it reads `import.meta.env`, restructure it
  -- pass the client in as an argument -- rather than writing a second copy.
- **A prompt rule is a tendency; code is a guarantee.** Anything that must hold
  goes in code. Keep the prompt rule as well where it also shapes what the model
  *adds*, which code cannot do.
- **Failures must be visible.** Prefer a loud failure to a plausible one. An
  invented answer and a real one read identically, so silence is the dangerous
  outcome, not an error.
- **Document the failure, not just the fix.** READMEs and `THEORY.md` record
  what was tried, what it cost, and why it did not work. Do not delete that
  history when editing.

## Documentation

Every project here carries a `THEORY.md` explaining the concepts it implements,
cross-referenced with its siblings. When behaviour changes, update `THEORY.md`
and the README in the same commit as the code. Both are written to be read --
prose and tables, not bullet dumps.

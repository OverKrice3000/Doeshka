# Doeshka

A Telegram bot and Mini App. Requirements, algorithms and stages are in `PLAN.md`. After each stage, run the checks and stop. If a decision differs from the plan, explain why and update `PLAN.md`.

## Commands

- `npm run check` — linter, types, tests. Run it before finishing any work.
- `npm run build` — build.
- `npm run db:generate` — create a migration after a change in `packages/server/src/db/schema.ts`.

## Architecture

- `packages/core` — pure logic and Zod schemas. No database, network or clock: the current date is passed as an argument (enforced by ESLint).
- `packages/server` — Fastify, bot, database. A single process. `packages/web` — Mini App.
- The app lives under a subpath, `https://example.com/doeshka/`. nginx strips the prefix, so the server responds from the root, and the frontend uses only relative paths. Build API URLs from `document.baseURI`. Do not add path or hash routing: the hash is used by Telegram data. The only URL parameter is `?recipe=<id>`, which the bot button uses to open a recipe.
- The domain is shared with other apps: never store `initData` in `localStorage` or cookies, and prefix keys with `doeshka:`.
- All routes under `/api` are registered inside the plugin that checks `initData`, in `packages/server/src/http/server.ts`.

## Conventions

- The project is in English: documentation, comments, test names, logs, script output and commit messages.
- UI and bot texts are in Russian, with correct plural forms: «1 день», «2 дня», «5 дней». This includes API error messages, because the app shows them to the user.
- Calendar dates are `YYYY-MM-DD` strings, timestamps are in UTC.
- Migrations only add columns and tables, otherwise rolling back the image would not work. Do not edit existing migrations.
- Log grammY errors through `describeBotError`: the original objects may contain a URL with the token.
- npm install scripts are disabled in `.npmrc`. TypeScript stays at 6.0.x until `typescript-eslint` supports 7.x.

## Prohibited

- Do not add a separate Caddy, nginx or Traefik. Do not use ports 80 and 443; the app listens only on `127.0.0.1:${APP_PORT}`.
- A deploy does not change the proxy configuration and does not touch other projects' containers, networks and files. Global commands such as `docker system prune` are forbidden.
- The `deploy` user on the server is shared by all projects: a deploy does not change its `~/.ssh` and `~/.docker`.
- On the server Doeshka runs in the rootless Docker of the `deploy` user. Do not require the `docker` group or `sudo` for it: they give root access.
- Do not connect to the server yourself.
- Do not ask for tokens and keys in chat, and do not write them to code, logs or commits.

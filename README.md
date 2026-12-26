# Doeshka

A Telegram bot and Mini App that help you eat food before it goes bad. Doeshka keeps track of what you bought, reminds you about expiry dates and suggests what to cook from food that expires soon.

The interface is in Russian.

<p>
  <img src="docs/images/stock.jpg" width="200" alt="Stock grouped by urgency">
  <img src="docs/images/purchase.jpg" width="200" alt="A new purchase with the expiry date filled in">
  <img src="docs/images/recipes.jpg" width="200" alt="Recipes with suggestions that rescue food">
  <img src="docs/images/recipe.jpg" width="200" alt="A recipe: what is missing and what is in stock">
</p>

## Features

- **Stock.** Food is grouped by urgency: expired, eat today, soon, fine. If you mark something as eaten or thrown away by mistake, you can undo it.
- **Quick entry.** Doeshka remembers products: type the first letters and it fills in the category, place, unit and usual shelf life.
- **Safety margin.** The use-by date comes a little earlier than the one on the package and takes into account when the product was opened.
- **Daily digest.** The bot sends one message at the time you choose, and only if there is something to report. You can mark a product as eaten or thrown away right there, or snooze it until tomorrow.
- **Recipes.** See what you already have and what is missing. Missing ingredients can be copied as a list.
- **Suggestions.** Recipes are ranked by how much urgent food they use up and whether you have everything for them. Each one shows the reason.

A digest looks like this (translated):

> **Eat today**<br>
> • Chicken fillet — expires Dec 27
>
> **Soon**<br>
> • Sour cream 20% — by Dec 28, 2 days<br>
> • Mushrooms — by Dec 29, 3 days
>
> ✅ eaten · 🗑 thrown away · ⏰ remind tomorrow
>
> `✅ Chicken fillet` `🗑` `⏰`<br>
> `✅ Sour cream` `🗑` `⏰`<br>
> `✅ Mushrooms` `🗑` `⏰`<br>
> `🍳 What to cook`

| Bot command | What it does |
|---|---|
| `/today` | Shows everything urgent |
| `/cook` | Suggests what to cook |
| `/start` | Opens the app |

Doeshka is made for one person or a family: the stock is shared, and only Telegram IDs from an allowlist have access.

## How it works

A single Node.js process serves the API and the frontend, runs the bot and sends the digests. The data is stored in an SQLite file.

| Package | What is inside | Built with |
|---|---|---|
| [`packages/core`](packages/core) | Expiry dates, digest selection, recipe ranking, data schemas | TypeScript, Zod |
| [`packages/server`](packages/server) | API, bot, scheduler, database and migrations | Fastify, grammY, Drizzle, SQLite |
| [`packages/web`](packages/web) | Mini App | React, Vite |

- **Shared logic.** `core` does not use the database, the network or the clock: the current date is passed as an argument. This makes the calculations easy to test, and the app and the bot always agree.
- **Access.** The server checks the Telegram signature and the allowlist on every API request.
- **Reminders.** Sent digests are recorded in the database, so a restart does not cause a second one on the same day.
- **URL.** The app can live under a subpath of a domain, next to other sites.

Requirements, algorithms with examples and design decisions are described in [PLAN.md](PLAN.md).

## Development

You need Node.js 22.13 or newer (the image uses 24) and a separate test bot.

```bash
npm ci
```

```bash
cp .env.example .env
```

Fill in `.env`, then start the server and the frontend in two terminals:

```bash
npm run dev:server
```

```bash
npm run dev:web
```

Telegram opens Mini Apps only over HTTPS. To test inside Telegram, you need a tunnel to port 5173 with its URL in `APP_URL`. In a regular browser the app only asks you to open it in Telegram.

| Command | What it does |
|---|---|
| `npm run check` | Linter, types and tests |
| `npm run build` | Builds the server and the frontend |
| `npm run db:generate` | Creates a migration after a change in `packages/server/src/db/schema.ts` |

## Deployment

You need a server with Docker and nginx. It is [set up](deploy/SERVER_SETUP.md) once; after that, updates start with a button: **Actions → Deploy → Run workflow**.

The workflow runs the checks, builds an image and delivers it to the server. The [deploy.sh](deploy/deploy.sh) script backs up the database, starts the new version and waits for `/health`. If there is no answer within 60 seconds, it restores the previous image together with its settings, and the workflow fails. `/health` also checks the bot's connection to Telegram, so a deploy with a wrong token is rolled back too.

Logs, manual rollback and database recovery are described in [server operations](deploy/OPERATIONS.md).

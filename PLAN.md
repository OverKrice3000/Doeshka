# Doeshka: implementation plan

A Telegram bot and Mini App for personal use: what was bought, by what date it should be eaten and what to cook from it.

This file is a task for Claude Code. Complete the stages in order (section 10). After each stage, run the checks and stop so that the owner can review the result.

## 1. Goal

- Purchases are entered in the Mini App. While typing, it suggests products that were entered before.
- The bot sends reminders about approaching dates. A button in the message marks a product as eaten right away.
- The recipes tab shows which ingredients are in stock and which are not. A recipe card lists what is missing.
- The app suggests what to cook from food that expires soon.
- For safety, all calculations use a date slightly earlier than the one on the package.
- A deploy starts with a button in GitHub Actions, all credentials are stored in secrets.

**Not in the first version:** public registration, separate stock for different people, using up part of a package through the bot, barcodes, a shopping list, statistics.

## 2. Environment

**Known:**

- The server runs Ubuntu and is located in Germany.
- A site already uses port 443, port 80 redirects to HTTPS.
- Other apps live under subpaths of the same domain: `example.com/<app>`.

**The owner's answers (2026-12-26):**

1. The proxy is nginx, running on the host.
2. There is no separate subdomain, the app lives under the `/doeshka/` subpath. The real address is stored only in the `APP_URL` secret; files use `example.com` instead.
3. The domain certificate was issued by certbot and covers the subpaths. No new certificate or DNS record is needed.
4. Docker and Compose are installed, the architecture is `x86_64`, the image is built for `linux/amd64`. The owner chooses the port and sets it in the `APP_PORT` secret.

**Consequences:**

- Do not add a separate Caddy, nginx or Traefik to the project. Do not use ports 80 and 443.
- The app listens only on `127.0.0.1:${APP_PORT}`, the existing proxy exposes it.
- nginx strips the `/doeshka/` prefix, the app inside the container responds from the root. The frontend uses only relative paths (`base: './'` in Vite), so the image does not depend on the URL.
- The domain is shared with other apps, and so are `localStorage` and cookies. Do not store `initData` in them, and prefix keys with `doeshka:`.
- A deploy does not change the proxy configuration and does not touch other projects' containers, networks and files. Global commands such as `docker system prune` are forbidden.

## 3. Stack

| Part | Choice |
|---|---|
| Language | TypeScript, `strict` |
| Bot | grammY, long polling |
| API | Fastify, in the same process; it also serves the built frontend |
| Mini App | React + Vite |
| Database | SQLite (better-sqlite3) + Drizzle, WAL mode |
| Validation | Zod, schemas shared by the server and the frontend |
| Tests | Vitest |
| Runtime | Docker Compose, a single container |

Before installing, check the current stable versions and pin them in the lock file. TypeScript stays at 6.0.x until `typescript-eslint` supports 7.x.

Long polling does not need a webhook, but only one bot instance can run with the same token. Development needs a separate test bot.

## 4. Repository structure

```
.
├── .github/workflows/
│   ├── ci.yml              # checks on push and pull request
│   └── deploy.yml          # deploy with a button
├── deploy/
│   ├── compose.yml
│   ├── deploy.sh           # backup, update, check, rollback
│   ├── check-secrets.sh    # checks the secrets before a deploy
│   ├── SERVER_SETUP.md     # one-time server setup
│   └── OPERATIONS.md       # logs, manual rollback, database recovery
├── docs/images/            # screenshots for the README
├── packages/
│   ├── core/               # pure logic: dates, recipe ranking, Zod schemas
│   ├── server/             # Fastify, bot, scheduler, database, migrations
│   └── web/                # Mini App
├── Dockerfile
├── .env.example
├── CLAUDE.md               # commands, conventions, prohibitions from section 2
└── README.md
```

`packages/core` does not use the database, the network or the system clock. The current date is passed as an argument.

## 5. Data

Calendar dates are stored as `YYYY-MM-DD` strings, timestamps in UTC. "Today" is computed in the time zone from the settings, `Asia/Yerevan` by default.

**products** — product catalog
- `id`, `name`, `name_normalized` (unique), `category`
- `default_unit`, `default_place`
- `default_shelf_days` — usual shelf life
- `after_open_days` — shelf life after opening
- `buffer_days` — the product's own margin; if set, replaces the computed one
- `is_staple` — always at home (salt, oil)
- `use_count`, `last_used_at` — for sorting suggestions

**lots** — individual purchases
- `id`, `product_id`, `note` (brand, fat content), `quantity`, `unit`
- `place`: `fridge` / `freezer` / `pantry`
- `purchased_on`, `expires_on`, `opened_on`
- `status`: `active` / `eaten` / `discarded`, `closed_at`
- `snoozed_until`

**recipes** — `id`, `title`, `instructions`, `servings`, `cook_minutes`, `source_url`

**recipe_ingredients** — `id`, `recipe_id`, `product_id`, `quantity` (empty means "to taste"), `unit` (purchase units plus tablespoons and teaspoons), `is_optional`, `position`; a product appears in a recipe only once

**notifications** — `id`, `user_id`, `lot_id`, `kind`, `sent_at`; unique by (`user_id`, `lot_id`, `kind`)

**digests** — `id`, `user_id`, `date`, `is_daily`, `message_id`, `lot_ids`, `sent_at`; needed to render a message again after a button press and to avoid a second daily digest on the same day. `message_id` is empty if there was nothing to report that day or Telegram refused the delivery

**settings** — a single row: `timezone`, `digest_time` (`10:00` by default), `buffer_percent` (10), `buffer_min_days` (1), `buffer_max_days` (14)

Rules:

- `LIKE` and `lower()` in SQLite ignore case only for Latin letters. So the code prepares `name_normalized`: lower case, `ё` → `е`, extra spaces removed. Search uses this field.
- Two packages with different dates are two rows in `lots`.
- A recipe refers to a catalog product, there is no text comparison.
- A product used in purchases or recipes cannot be deleted. Closed purchases count too.
- A new product gets its place, unit and usual shelf life from the first purchase, even if it was created earlier from a recipe or the catalog. Later purchases do not change them, so that a one-off discount or the freezer does not spoil the defaults; they are edited in the catalog. If the usual shelf life is empty, the next purchase fills it in.

## 6. Algorithms

### 6.1. Effective expiry

```
term        = expires_on − purchased_on
buffer      = product.buffer_days ?? clamp(round(term × 10%), 1, 14)
by_label    = max(expires_on − buffer, purchased_on)
by_opening  = opened_on + after_open_days        // if both values are known

use_by      = min(by_label, by_opening)          // shown as «съесть до»
hard_expiry = min(expires_on, by_opening)        // actual expiry date
days_left   = use_by − today
```

`use_by` and `hard_expiry` are computed, not stored in the database. The percentage and limits come from the settings.

| Case | Expected result |
|---|---|
| Bought 2026-12-01, expires 2026-12-11 | margin 1, `use_by` 2026-12-10 |
| Bought 2026-12-01, expires 2027-01-10 | margin 4, `use_by` 2027-01-06 |
| Shelf life of 365 days | margin 14 |
| Expires 2026-12-11, opened 2026-12-03, 3 days after opening | `use_by` and `hard_expiry` 2026-12-06 |
| Bought and expires on the same day | `use_by` equals the purchase date |

States:

- `days_left > 3` — fine;
- `1…3` — soon;
- `≤ 0`, but `hard_expiry` has not passed — eat today;
- `today > hard_expiry` — expired. The app offers to throw the product away and does not count it in recipes.

### 6.2. Ingredient availability

- **In stock:** there is an active purchase of the product whose `hard_expiry` has not passed, or the product is marked `is_staple`.
- **Missing:** everything else.

In the first version the amount does not affect the status. The interface shows "needed" and "in stock" side by side, and the user decides. If only an expired product is in stock, this is shown next to the missing ingredient.

The «есть 4 из 5» (4 of 5 in stock) label counts required ingredients including `is_staple`, to match the recipe card. `coverage` in section 6.3 is computed without `is_staple`.

### 6.3. What to cook

```
urgency(product) = days_left ≤ 7 ? 1 / (1 + max(days_left, 0)) : 0
coverage         = in stock / needed   // required ingredients without is_staple
score            = sum of urgency × coverage²
```

- If a product has several purchases, the nearest `use_by` is used.
- Urgency is summed over all ingredients in stock, including optional ones, but without `is_staple`.
- If there are no required ingredients without `is_staple`, `coverage = 1`.
- Recipes with `score = 0` are not suggested.
- Ties go to the recipe with fewer missing ingredients, then to the one that cooks faster.

Test example. Recipe A: chicken (1 day), sour cream (2 days), 4 of 5 ingredients in stock → (0.5 + 0.333) × 0.64 ≈ 0.533. Recipe B: sour cream is the only urgent one, everything is in stock → 0.333. A ranks above B.

The three best recipes are shown. Each one shows the reason: «спасёт: курица, сметана; не хватает: рис» (rescues: chicken, sour cream; missing: rice). The names go after a colon in their original form: the app cannot decline arbitrary Russian words.

### 6.4. Suggestions while typing

First come products whose name starts with the typed text, then those where any word starts with it, then other matches. Within a group, sort by `use_count`, then by `last_used_at`. At most 8 options, including the last one, «Создать „…“» (create). It appears only if there is no such product yet. An empty field shows frequent products.

## 7. API and access

All requests go to `/api` and contain the header `Authorization: tma <initData>`.

`initData` validation:

1. Build `data_check_string`: all fields except `hash` (the `signature` field stays) as `key=value`, in alphabetical order, separated by line feeds.
2. `secret = HMAC_SHA256(key = "WebAppData", message = BOT_TOKEN)`.
3. Compare `hex(HMAC_SHA256(key = secret, message = data_check_string))` with `hash` using a constant-time function.
4. Reject if `auth_date` is older than 24 hours.
5. Reject if `user.id` is not in `ALLOWED_USER_IDS`.

Check the algorithm against the current documentation: https://core.telegram.org/bots/webapps

The bot checks the same allowlist for every message and button press. All users in the list share the same stock.

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Checks the database and the bot, without authorization or details |
| GET | `/api/products/suggest?q=` | Suggestions |
| GET, POST, PATCH, DELETE | `/api/products` | Catalog. The catalog screen needs GET |
| GET, POST, PATCH | `/api/lots` | Stock |
| POST | `/api/lots/:id/open` | Mark as opened |
| POST | `/api/lots/:id/close` | Eaten or thrown away |
| POST | `/api/lots/:id/restore` | Undo |
| GET, POST, PATCH, DELETE | `/api/recipes` | Recipes with ingredient availability. PATCH replaces the ingredient list as a whole |
| GET, PATCH | `/api/settings` | Settings |

There is no separate route for suggestions: `/api/recipes` already returns recipes with availability, and the Mini App and the bot both use the same ranking from `packages/core`. This way a suggestion never contradicts the list below it.

`open`, `close` and `restore` are idempotent: repeating one is not an error. If a purchase is already closed, a second `close` does not change its status: the first one wins. Opening is undone through `PATCH` with `openedOn: null`.

When an action contradicts the data (for example, deleting a product in use), the response is 409 with the code `conflict` and a text for the user.

## 8. Interface

### 8.1. Mini App

Bottom bar: **Запасы** (stock), **Рецепты** (recipes), **Настройки** (settings). A tab appears together with its stage: stock and settings in stage 2, recipes in stage 4.

- **Stock.** Groups: expired, eat today, soon, fine. A row shows the name, the place, the use-by date and the actual expiry date. Pressing a row opens a menu: eaten, thrown away, opened, edit; "eaten" also has its own button in the row. There are no swipes: they conflict with Telegram and system gestures. After an action, an undo button is visible for a few seconds.
- **Adding a purchase.** The first field is the name, with suggestions. Choosing a product fills in the category, place, unit and expiry date. The date is set directly or with the buttons +3 days, +week, +month. The use-by date is shown right below the field. There is a "save and add another" button.
- **Recipes.** At the top is the «Спасаем продукты» (rescuing food) block (section 6.3; hidden during a search), below it all recipes with the «есть 4 из 5» label and a search by title and products. Recipes with fewer missing ingredients come first.
- **Recipe card.** Ingredients are split into "in stock" and "missing". A button copies the missing ones as text. After pressing "cooked", the user can mark which products have run out; those are closed as eaten, and this can be undone. The fact of cooking itself is not stored.
- **Settings.** Reminder time, time zone, safety margin, product catalog.

Use the Telegram theme colors, the "Back" button and safe area insets. Check the light and dark themes and a width of 360 px. Empty lists, loading and network errors need their own states. Entered data is not lost on an error.

### 8.2. Bot

- `/start` — a greeting and a button that opens the Mini App. The menu button opens the app too.
- `/today` — a digest right now: everything urgent except snoozed products, even if already reminded about. Does not affect the daily digest.
- `/cook` — the three best recipes with the reason. A button with the title opens the recipe in the Mini App: a URL with the `?recipe=<id>` parameter, the hash is left to Telegram.

**The daily digest** is sent at `digest_time` if there is something to report:

| `kind` | Condition | How often |
|---|---|---|
| `soon` | `days_left` 2…3 | once |
| `tomorrow` | `days_left` = 1 | once |
| `due:<date>` | `days_left ≤ 0`, not expired yet | every day |
| `expired` | expired | once |

- All products go into one message. Each has its own row of buttons: `✅ <name>`, `🗑`, `⏰`. Below them is a common button «🍳 Что приготовить» (what to cook): suggestions come as a separate message, the digest stays in place. If the message has two packages of the same product, the buttons also show the date.
- A message has up to 10 products, the rest are available through the «Ещё N» (N more) button: it pages through the same message, and «← Назад» goes back.
- `✅` — eaten, `🗑` — thrown away, `⏰` — remind tomorrow.
- After a press the message is rendered again, and a handled product gets an «↩️ Вернуть» (undo) button.
- Pressing a button of an already handled product shows its current state.
- `callback_data` is at most 64 bytes: a short action code and an ID.
- `snoozed_until` hides a product from digests until the given date. On that day it is sent even if this `kind` was already sent; if there was no digest that day, it goes into the next one.
- When the date of a purchase is corrected, its rows in `notifications` are deleted: the new date needs a new reminder.

**The scheduler** checks once a minute whether the time has come and whether today's digest was sent. If the server was down at that time, the digest is sent on the same day after it starts. A row in `notifications` is added only after a successful delivery. A 429 response is handled by `retry_after`. A 403 response (as well as 400) is logged and does not prevent delivery to others; the next attempt for this user is on another day. After a network or Telegram failure the attempt is repeated in a minute.

If there is nothing to report at the set time, the day is considered closed: an urgent purchase added in the evening does not trigger a digest right after it is saved.

## 9. Deployment

### 9.1. Repository secrets

| Secret | Purpose |
|---|---|
| `SSH_HOST`, `SSH_PORT`, `SSH_USER` | Connection to the server |
| `SSH_PRIVATE_KEY` | A separate key used only for deploys |
| `SSH_KNOWN_HOSTS` | Server fingerprint; its check must not be disabled |
| `BOT_TOKEN` | Token from BotFather |
| `ALLOWED_USER_IDS` | Telegram IDs separated by commas |
| `APP_URL` | Full URL of the Mini App: `https://example.com/doeshka/` |
| `APP_PORT` | A free local port |
| `DEPLOY_PATH` | Directory on the server, for example `/opt/doeshka` |

### 9.2. `deploy.yml`

- Trigger: `workflow_dispatch` only. Deploys the selected branch, by default the main branch of the repository.
- `concurrency`: group `deploy-production`, `cancel-in-progress: false`.
- Permissions: `contents: read`, `packages: write`.

Steps:

1. Check that all secrets are set. If not, name the missing ones without printing any values.
2. Linter, type check, tests.
3. Build an image for the server architecture and push it to GHCR with the tag `${{ github.sha }}`.
4. Set up SSH.
5. Send `compose.yml`, `deploy.sh` and `.env` with `600` permissions to `$DEPLOY_PATH/incoming`. Only `deploy.sh` replaces the working files. Pass secrets through stdin or a file, not as command arguments.
6. Log in to GHCR on the server with `GITHUB_TOKEN` through `--password-stdin`. The login is kept in `incoming/.docker` and removed at the end: the `deploy` user is shared, do not touch its `~/.docker`.
7. Run `deploy.sh <sha>`.
8. Check `${APP_URL}health` from outside. The response body is checked too: the blog itself could return a 200.

### 9.3. `deploy.sh`

1. Remember the tag of the running image.
2. Pull the new image.
3. Back up the database with SQLite's own mechanism, not by copying the file. Keep the last 10.
4. Run `docker compose up -d`. Migrations are applied on startup.
5. Wait up to 60 seconds for `/health` on the local port.
6. On failure, print the last log lines, restore the previous tag together with the previous `.env` and `compose.yml`, and exit with an error. Otherwise a rollback would not fix an error in the secrets.
7. Remove old images of this app only, keeping the last two.

Migrations only add columns and tables. Removal is done later in a separate release, otherwise a rollback to the previous image would not work. A rollback does not restore the database from a backup automatically, the procedure is described in `deploy/OPERATIONS.md`.

### 9.4. Container

- Port: `127.0.0.1:${APP_PORT}:3000`.
- The database is in the `./data:/data` volume.
- The process has no root privileges on the server. In rootless Docker UID 0 inside the container corresponds to the `deploy` user outside, so `deploy.sh` sets UID 0; in regular Docker it sets the UID of the deploy user. This way permissions on `./data` need no separate setup. `restart: unless-stopped`, a healthcheck and a log size limit are also set.
- On `SIGTERM` the bot and the scheduler stop and the database is closed.

### 9.5. One-time server setup

Described in `deploy/SERVER_SETUP.md`. The owner runs the commands:

1. The `DEPLOY_PATH` directory and a separate key for the existing `deploy` user, shared by all projects. Do not touch its other keys. Do not add it to the `docker` group: that effectively gives root access. Use the rootless Docker of the `deploy` user instead.
2. A `location` block in the existing nginx configuration. Check it with `nginx -t` before reloading.
3. Create a bot in BotFather. The bot sets the menu button itself on startup through `setChatMenuButton`.
4. Fill in the secrets in GitHub.

The nginx block (use your own port):

```nginx
location = /doeshka {
    return 301 /doeshka/;
}

location ^~ /doeshka/ {
    proxy_pass http://127.0.0.1:APP_PORT/;   # the trailing slash strips the prefix
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

`/doeshka/` must not have `X-Frame-Options: DENY` or `SAMEORIGIN`, including one inherited from the `server` block: Telegram Web opens the Mini App in a frame.

## 10. Stages

### Stage 1. Skeleton and deployment

Monorepo, database with migrations, `/health`, `/start`, an empty Mini App with `initData` validation, both workflows, `SERVER_SETUP.md`.

**Done when:** a deploy with a button succeeds, the Mini App opens from the bot, an unknown Telegram ID is refused, a deliberately broken image is rolled back, other sites on the server work.

### Stage 2. Stock

Catalog, purchases, suggestions, expiry calculation, stock screen, undo.

**Done when:** typing «мол» the second time suggests «Молоко» (milk) and fills in the expiry date; the cases from section 6.1 are covered by tests.

### Stage 3. Reminders

Scheduler, digest, buttons, `/today`, settings screen.

**Done when:** a restart does not cause a second digest, "eaten" in the bot removes the product from the app, a double press is harmless.

### Stage 4. Recipes

Creating and editing, ingredient availability, missing ingredients, copying the list.

**Done when:** an expired product counts as missing, and one marked "always at home" is never listed as missing.

### Stage 5. Suggestions

Ranking by urgency, the «Спасаем продукты» block, `/cook`, the button in the digest.

**Done when:** the example from section 6.3 passes in tests, each suggestion shows its reason.

### Later

A shopping list, statistics on thrown away food, barcodes, importing recipes by link, using up part of a package.

## 11. Rules for Claude Code

- Before starting, ask the owner the questions from section 2. Do not guess the address, port or proxy type.
- Do not ask for tokens and keys in chat, and do not write them to code, logs or commits. The repository contains only `.env.example`.
- Do not connect to the server yourself. The owner does the setup, the workflow does the updates.
- Cover the expiry calculation and recipe ranking with tests from section 6 first.
- UI and bot texts are in Russian, with correct plural forms: «1 день», «2 дня», «5 дней». Everything else in the project is in English.
- If a decision differs from the plan, explain why and update this file.

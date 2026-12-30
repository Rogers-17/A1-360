# Deploy A1 360 to Hostinger Cloud Startup

A1 360 runs as **two Node.js web apps** from the same GitHub repository, plus one MySQL database:

| Part | Address (example) | What it is |
|---|---|---|
| Web | `app.<domain>` | Next.js pages. Passes `/api/*` on to the API. |
| API | `api.<domain>` | Express REST API, sign-in, cron jobs. |
| Database | hPanel → Databases | MySQL 8 |

Staff only ever open `app.<domain>`. The domain is still open: replace `<domain>` once the CEO confirms it.

Field names below follow hPanel's Node.js app screens. If a name differs in your hPanel, use the closest match.

## 1. Database (once)

1. hPanel → **Databases → MySQL Databases** → create a database (e.g. `a1360`) and a user with a long generated password.
2. Note the host, port, database name, user and password. Build `DATABASE_URL` from them:
   `mysql://USER:PASSWORD@HOST:3306/DBNAME`
   If the password has special characters, URL-encode them (`@` → `%40`, `#` → `%23`, `/` → `%2F`).

## 2. Secrets (once)

On your PC, make each secret with:

```
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

You need one for `BETTER_AUTH_SECRET` and one for `CRON_SECRET`. Keep them in hPanel only, never in the repo or in chat.

## 3. API app (`api.<domain>`)

hPanel → **Websites → Add website → Node.js app**, connect the GitHub repo, then:

- **Node version:** 22 (or the highest LTS offered)
- **Root directory:** the repo root
- **Install / build command:**
  `npm ci && npm run db:generate && npm run build -w @a1/api`
- **Start command:** `npm run start -w @a1/api`
- **Environment variables:**

| Name | Value |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | from step 1 |
| `APP_URL` | `https://app.<domain>` |
| `BETTER_AUTH_SECRET` | from step 2 |
| `CRON_SECRET` | from step 2 |
| `TRUST_PROXY` | `true` (so the audit log shows staff IPs, not the web app's) |
| `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD` | the first Admin (see step 5) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | the A-1 mailbox SMTP details, when ready |

Hostinger gives the app its port in `PORT`; the API uses it automatically.

## 4. Web app (`app.<domain>`)

Add a second Node.js app from the same repo:

- **Install / build command:** `npm ci && npm run db:generate && npm run build -w @a1/web`
- **Start command:** `npm run start -w @a1/web`
- **Environment variables:**

| Name | Value |
|---|---|
| `NODE_ENV` | `production` |
| `API_INTERNAL_URL` | `https://api.<domain>` |

`API_INTERNAL_URL` is read **at build time**. If you change it, rebuild the web app.

## 5. Tables, roles and the first Admin

Run once after the first API deploy, and again after every deploy that adds a migration. Use hPanel's terminal (or SSH) in the repo folder, with the API's environment variables set:

```
npm run db:deploy
npm run db:seed
```

- `db:deploy` creates or updates the tables. It never deletes data.
- `db:seed` adds the 51 permissions and 9 roles, and creates the first Admin from `ADMIN_EMAIL` / `ADMIN_PASSWORD` if that account doesn't exist yet. It is safe to run on every deploy.

The Admin must change the password at first sign-in. After that, **remove `ADMIN_PASSWORD` from hPanel**.

The CEO's real email goes only in hPanel, never in the repo.

## 6. Cron health check

hPanel → **Advanced → Cron Jobs** → add a job every 15 minutes:

```
curl -fsS -H "x-a1-cron-secret: YOUR_CRON_SECRET" https://api.<domain>/api/cron/health
```

It returns `{"ok":true,"db":"up",…}`. A wrong or missing secret gives 401, and a database problem gives 503. Later jobs (absence emails, nightly export) follow the same pattern.

## 7. Check the deploy

1. Open `https://app.<domain>`: you land on the sign-in page.
2. Sign in as the Admin, choose a new password, see the Home page and the Settings → Audit log.
3. Run the cron command above by hand; expect `"db":"up"`.

## Later: moving to a VPS

The same repo runs on a VPS: MySQL stays, `npm ci && npm run build`, then run both start commands under a process manager (for example pm2) behind nginx. Only the environment variables move.

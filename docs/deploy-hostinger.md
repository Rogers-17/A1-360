# Deploy A1 360 to Hostinger Cloud Startup (manual upload)

A1 360 is deployed **by hand**: you build a zip on your PC and upload it in hPanel. It is never deployed from GitHub, and you don't need admin rights for anything here. You use four things in hPanel: the Node.js app screen, MySQL databases, SSH (terminal) and cron jobs. File Manager or FTP is the fallback.

A1 360 runs as **one Node.js web app** on one address, plus one MySQL database. It works like SmartSchool, where the website and the API live in one folder on one domain:

| Part | Address | What it is |
|---|---|---|
| App | `https://360.a1lib.com` | One Node process. Express answers `/api/*` (REST API, sign-in, cron jobs, staff photos); every other path is a Next.js page. |
| Database | hPanel → Databases | MySQL 8 |

Staff only ever open `https://360.a1lib.com`, and the API is `https://360.a1lib.com/api/…`. No `api.a1lib.com` subdomain is needed. Later: the customer portal at `portal.a1lib.com`, and the corporate site stays at `a1lib.com`. Addresses come from environment variables, never from the code. Pointing the subdomain at the app (DNS) is done in hPanel by whoever holds that access, with approval.

Field names below follow hPanel's Node.js app screens. If a name differs in your hPanel, use the closest match.

## 0. Build the zip (on your PC, every deploy)

From the project folder:

```
npm run package
```

This writes `deploy/a1-360-<date>-<time>.zip` and prints how many files went in.

- Only these go into the zip: `package.json`, `package-lock.json`, `.npmrc`, `tsconfig.base.json`, `apps/` and `packages/`.
- These never go in: `.env*`, `AGENTS.md`, `CLAUDE.md`, `prompts/`, `node_modules`, builds and tests. The script stops if any of them slips into the list.
- Hostinger installs the packages and builds from the zip. `.npmrc` makes it install the build tools too, even when `NODE_ENV=production` is set.
- Before packaging, run `npm run typecheck`, `npm run lint` and `npm run test`, and package only when all three pass.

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

You need one each for `BETTER_AUTH_SECRET`, `CRON_SECRET` and `ATTENDANCE_QR_SECRET`. Keep them in hPanel only, never in the zip, the repo or a chat.

## 3. The app (`360.a1lib.com`), first time

hPanel → **Websites → Add website → Node.js app** → **Upload your files** → choose the zip from step 0. On **Review build settings**:

- **Framework preset:** Other
- **Node version:** 22.x · **Runtime:** Node.js
- **Root directory:** `./` (the top of the zip, where `package.json` is)
- **Build and output settings → Change:**
  - **Build command:** `build` (it runs `npm run build`: the API and the web app)
  - **Package manager:** npm
  - **Output directory:** leave empty
  - **Entry file:** `apps/api/dist/one-app.js`

There is no start command: Hostinger starts the app by running the entry file with Node, which is what `npm run start:app` does locally.

- **Environment variables:** add them on this screen if it offers them, or straight after the first deploy from the website's dashboard → **Environment variables**. Until they are set the app stops at start-up with a missing-settings message. Saving them redeploys the app, and they stay in place for later deploys.

| Name | Value |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | from step 1 |
| `APP_URL` | `https://360.a1lib.com` |
| `BETTER_AUTH_SECRET` | from step 2 |
| `CRON_SECRET` | from step 2 |
| `ATTENDANCE_QR_SECRET` | from step 2 (signs the door-screen codes and staff cards) |
| `TRUST_PROXY` | `true` (so the audit log shows staff IPs, not Hostinger's proxy) |
| `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD` | the first Admin (see step 5) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | the A-1 mailbox SMTP details, when ready |
| `UPLOADS_DIR` | an absolute folder **outside** the app folder, e.g. `/home/USER/a1360-uploads` (see below) |

Hostinger gives the app its port in `PORT`; the app uses it automatically. `API_INTERNAL_URL` isn't needed: the pages reach the API inside the same process.

**Staff photos (`UPLOADS_DIR`).** Profile photos are saved on the Hostinger disk and are only sent to signed-in staff. Each deploy replaces the app folder, so the photos must live elsewhere: create the folder once over SSH (`mkdir -p ~/a1360-uploads && chmod 700 ~/a1360-uploads`), then put its full path (`echo ~/a1360-uploads` shows it) in `UPLOADS_DIR`. Include that folder in your backups. Photos are resized with `sharp`; Hostinger's `npm install` fetches the Linux build of it automatically.

**Moving from the two-app setup.** If `api.a1lib.com` and `360.a1lib.com` were set up as two apps before: copy the API app's environment variables into the `360.a1lib.com` app, change its build and start commands as above, rebuild, change both cron jobs to the new address (step 6), and check step 7. Only then remove the old API app. Removing or repointing the `api.a1lib.com` subdomain is a DNS change: it needs approval and is done by whoever holds that access.

## 5. Tables, roles and the first Admin (SSH)

Run this after the first deploy, and again after every deploy that adds a migration (each feature's notes say when).

1. hPanel → **Advanced → SSH access**, connect, and `cd` into the **app's folder**. hPanel's Node.js app screen shows its path.
2. The hPanel environment variables usually don't reach an SSH session, so type them in for this session only. `read -rs` keeps them off the screen and out of the shell history:

```
read -rs DATABASE_URL && export DATABASE_URL
npm run db:deploy
```

3. For the first deploy only, also set the Admin details and seed:

```
read -r ADMIN_EMAIL && export ADMIN_EMAIL
read -r ADMIN_NAME && export ADMIN_NAME
read -rs ADMIN_PASSWORD && export ADMIN_PASSWORD
npm run db:seed
exit
```

- `db:deploy` creates or updates the tables. It never deletes data.
- `db:seed` adds the 51 permissions and 9 roles, plus the day-one settings (status lists, service types, draft policy values). It creates the first Admin from `ADMIN_EMAIL` / `ADMIN_PASSWORD` if that account doesn't exist yet. It never overwrites something already there, so it is safe to run on every deploy.

The first Admin is the CEO's account. The CEO holds every permission, so they can change company details, policy values (working days, start time, late rule) and numbering in Settings. The Admin must change the password at first sign-in. After that, **remove `ADMIN_PASSWORD` from hPanel**.

The CEO's real email goes only in hPanel and the SSH session, never in the repo or the zip.

## 6. Cron health check (once)

hPanel → **Advanced → Cron Jobs** → add a job every 15 minutes:

```
curl -fsS -H "x-a1-cron-secret: YOUR_CRON_SECRET" https://360.a1lib.com/api/cron/health
```

It returns `{"ok":true,"db":"up",…}`. A wrong or missing secret gives 401, and a database problem gives 503. Later jobs (nightly export) follow the same pattern.

**Absence email (P3).** Add a second job every 15 minutes:

```
curl -fsS -H "x-a1-cron-secret: YOUR_CRON_SECRET" https://360.a1lib.com/api/cron/attendance-absent
```

It sends nothing until a time is set in Settings → Policy → "Absence email" (off by default; turning it on needs the CEO's written approval, logged in the Decision Register). After that time on a working day it emails each supervisor the people in their team who have not checked in, and HR the whole list, once a day. A repeated call answers `{"sent":0,"reason":"already_sent"}`.

## 7. Check the deploy

1. Open `https://360.a1lib.com`: you land on the sign-in page.
2. Sign in as the Admin, choose a new password, and check you see the Home page and Settings → Audit log.
3. Open My profile, upload a photo, reload the page: the photo is still there (it is in `UPLOADS_DIR`).
4. Run the cron command above by hand. Expect `"db":"up"`.

## 8. Every later deploy

1. On your PC: run the checks, then `npm run package`.
2. hPanel → the app → upload the new zip → build and restart.
3. If the release adds a migration: SSH, `cd` into the app folder, `read -rs DATABASE_URL && export DATABASE_URL`, `npm run db:deploy` (and `npm run db:seed` if the feature's notes say so). Run it straight after the build, before staff use the new version.
   - **P3 release:** add `ATTENDANCE_QR_SECRET` to the app's environment first (step 2), then run `npm run db:deploy` and `npm run db:seed` (the seed adds the five new draft policy values, and the Staff ID numbering, which continues after the highest existing `A1-NNN` staff ID) and add the absence-email cron job from step 6. Set up each door tablet from HR → Check-in codes → Pairing link.
4. Repeat the checks in step 7.

The API and the pages are built and restarted together, so a page never calls an API that isn't there yet.

## If the zip upload can't build the project

Hostinger's zip flow may not handle npm workspaces (one zip holding both apps). If the build fails, use SSH instead:

1. Upload the zip to the app's folder with **File Manager** (or FTP) and unzip it there, replacing the old files.
2. Over SSH, in that folder: `npm ci`, then `npm run build`.
3. Restart the app from the Node.js app screen.

## Uploaded files (from P2 on)

Photos and documents that staff upload will be kept **outside** the app folders, because every new zip replaces the app's files. Their folder is set by an environment variable, and P2 gives the details.

## Later: moving to a VPS

The same code runs on a VPS: MySQL stays, `npm ci && npm run build`, then run `start:app` under a process manager (for example pm2) behind nginx. `start:api` and `start:web` still run the API and the pages as two processes if that is ever wanted (the web app then needs `API_INTERNAL_URL` at build time). Only the environment variables move.

# A1 360

Operations system for A-1 Technical Engineering Solutions Ltd: jobs, projects, finance, people and attendance in one place.

## Layout

```
apps/api       Express 5 + TypeScript REST API (/api/v1/*), sign-in (/api/auth/*), cron (/api/cron/*)
apps/web       Next.js 16 pages; passes /api/* to the API
packages/core  Prisma schema and client (MySQL 8), permissions, services, audit
docs/          Phase plan, permissions guide and the Hostinger deploy guide
.github/       CI: install, Prisma, typecheck, lint, tests (with MySQL) and builds; never deploys
```

## Run it locally

Needs Node 22 or newer and MySQL 8 (Workbench is fine).

1. In MySQL Workbench, create three empty databases: `a1360_dev`, `a1360_shadow` (Prisma uses it for migrations) and `a1360_test`. Create a user that can use all three.
2. Copy `.env.example` to `.env` in this folder and fill it in (database URLs, three secrets, first Admin).
3. Install and set up the database:
   ```
   npm install
   npm run db:migrate
   npm run db:seed
   ```
4. Start both apps: `npm run dev`. The web app runs at http://localhost:3360 and the API at http://localhost:4360.

### Testing check-in on a phone

Phone browsers only open the camera on an https page, so the in-page scanner needs https even on the office network:

1. Find this PC's address on the network (`ipconfig`, for example `192.168.1.20`).
2. In `.env`, set `APP_URL="https://192.168.1.20:3360"` while you test. Sign-in and the API only accept requests from `APP_URL`. Put it back to `http://localhost:3360` afterwards.
3. Run `npm run dev:https`. Next.js makes a self-signed certificate on first run.
4. On the phone (same Wi-Fi), open `https://192.168.1.20:3360`, accept the certificate warning, sign in and open Check in. Windows may ask to allow Node through the firewall.

With an https tunnel instead (for example open-tunnel or a Cloudflare Tunnel), there is no certificate warning. `DEV_ORIGIN` may be a wildcard such as `*.<gateway host>` when the tunnel name changes each run:

1. Point the tunnel at `http://localhost:3360` (the web app only; it passes `/api` on to the API).
2. In `.env`, set `APP_URL="https://<tunnel host>"` while you test.
3. Run `$env:DEV_ORIGIN="<tunnel host>"; npm run dev` in PowerShell, then open `https://<tunnel host>` on the phone.

The tunnel puts the dev server on the internet: run it only while testing, on a database with no real data, and stop it afterwards.

Production is already on https, so none of this is needed there.

## Checks

```
npm run typecheck
npm run lint
npm test
npm run build
npm run db:validate
```

`npm test` runs the database tests too when `TEST_DATABASE_URL` is set (in `.env` or the shell) to a database whose name ends in `_test`. They empty that database's tables, so never point it at `a1360_dev`. Run tests through `npm test` (it passes `--root .`, which Windows needs when VS Code opens the folder as `c:\...`).

GitHub Actions runs the same checks on every push and pull request (`.github/workflows/ci.yml`). It never deploys.

Permissions and record scopes: see [docs/authorization.md](docs/authorization.md).

Staff photos and staff documents are stored in `UPLOADS_DIR` (locally `apps/api/.uploads`, git-ignored).

Attendance: staff check in by scanning the door screen (`/door` on a paired tablet) or a printed code with their phone's camera. Door codes are signed with `ATTENDANCE_QR_SECRET`. To try it locally, add a screen in HR → Check-in codes, open its pairing link in another browser window, then open the code's link while signed in.

Deploying: see [docs/deploy-hostinger.md](docs/deploy-hostinger.md). Production runs as one app at `https://360.a1lib.com`, with the API under `/api` (`npm run build`, then `npm run start:app`).

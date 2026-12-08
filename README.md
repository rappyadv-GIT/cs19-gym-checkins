# IronPulse Gym – Membership & Check-in System (CS-19)

ELEC3 (Node.js) final project.

**Problem:** Local gyms track memberships on paper cards and can't tell who has expired or how busy the gym is.
**Users:** gym owner, front desk staff, members.

## Features

| Feature | Where |
|---|---|
| Member registration and plans (daily ₱100, monthly ₱1,200, annual ₱12,000) | Members page → **Register member** |
| Payment records and automatic expiry computation | Members → **Renew**, Payments page (owner) |
| Check-in by member ID or QR code (camera or USB scanner) | Check-in page |
| Expired-member alerts (entry denied) and "expiring soon" warnings | Check-in page, Dashboard |
| Peak-hour attendance chart (Chart.js) | Dashboard |
| Member card with QR code, printable, no login needed | `/card?code=GYM-0001` |
| Owner vs front-desk roles (PIN login) | All pages |

## Tech stack

Node.js · Express · SQLite (via `sql.js`, no native build needed) · Tailwind CSS · Chart.js · `qrcode` · `html5-qrcode` · Jest + Supertest

## Run it locally

```bash
npm install
cp .env.example .env        # optional: change PINs
npm run seed                # optional: demo members + 30 days of check-ins
npm start                   # http://localhost:3000
npm test                    # 48 tests
```

Default PINs: **owner `9999`**, **front desk `1234`**. Change them with `OWNER_PIN` and `STAFF_PIN`.

## Deploy on Hostinger (Node.js Web App)

You need a Hostinger plan that includes **Node.js Web Apps** (Business Web Hosting, Cloud, or a VPS).

1. Log in to **hPanel** → **Websites** → **Add website** → choose **Node.js Apps**.
2. Pick **Upload your website files** and upload this zip (`cs19-gym-checkin.zip`).
   It already excludes `node_modules`; Hostinger installs packages itself.
3. Check the build settings Hostinger detects (change them if they differ):
   - Framework: **Express** (or "Other")
   - Node.js version: **20.x** or **22.x**
   - Entry file: **`server.js`**
   - Install / build command: **`npm install`** (no build step needed, CSS is pre-built)
   - Start command: **`npm start`**
4. Open **Environment variables** and add:

   | Name | Example value | What it does |
   |---|---|---|
   | `OWNER_PIN` | `4821` | owner login (payments, revenue, delete) |
   | `STAFF_PIN` | `1357` | front desk login |
   | `APP_TZ` | `Asia/Manila` | time zone for "today", expiry and peak hours |
   | `SEED_DEMO` | `true` | fill an **empty** database with demo data (set to `false` for real use) |
   | `DB_PATH` | *(leave empty)* | defaults to `data/gym.sqlite` inside the app |

   Do **not** set `PORT`; Hostinger provides it.
5. Click **Deploy**. When it finishes, open your domain and log in with the owner PIN.
6. Turn on **SSL** for the domain (hPanel → Security → SSL). The QR camera scanner only works over HTTPS.

**Updating:** upload the new zip and redeploy. Before redeploying, download `data/gym.sqlite` with the File Manager as a backup, because a redeploy can replace the app folder. Upload it back to `data/` if your members disappear.

**Troubleshooting:** check the deployment **Logs** in hPanel. The app prints `Gym Check-in System running on port …` when it starts. `GET /api/health` returns `{"ok":true}`.

## Project structure

```
server.js                 entry file (reads .env, opens DB, starts Express)
src/app.js                Express app: middleware + routes
src/db.js                 SQLite schema, query helpers, transactions, save to file
src/utils/dates.js        date math (add days/months, diff, time zone)
src/services/membership.js  plans object, expiry + status rules
src/services/members.js   member queries
src/services/payments.js  record payment / renewal
src/middleware/           auth (PIN roles), validation, logger, error handler
src/routes/               REST API routes
public/                   HTML pages, built Tailwind CSS, Chart.js, QR scanner
scripts/seed.js           demo data
tests/                    Jest + Supertest
```

## How the dates work

- **Daily:** valid only on the day it starts.
- **Monthly:** start date to the day before the same date next month (Nov 24 → Dec 23). If next month is shorter, it ends on that month's last day (Jan 31 → Feb 28).
- **Annual:** 12 months the same way (Nov 24, 2026 → Nov 23, 2027).
- **Renewal while still active:** the new plan starts the day after the current expiry, so no paid days are lost. If already expired, it starts today.
- **Status:** `active`, `expiring` (3 days or fewer left), `expired`, or `none` (never paid). Only active and expiring members can check in.
- **Double scans:** a second check-in within 30 minutes is not counted twice.

## REST API

All routes except the public ones need the header `x-staff-pin: <PIN>`.

| Method | Route | Role | Description |
|---|---|---|---|
| GET | `/api/health` | public | health check |
| GET | `/api/plans` | public | list of plans |
| GET | `/api/card/:code` | public | member's own status |
| GET | `/api/card/:code/qr.png` | public | QR image |
| POST | `/api/auth/login` | public | `{ pin }` → `{ role }` |
| GET | `/api/members?q=&status=` | staff | list / search / filter |
| POST | `/api/members` | staff | register (+ optional first payment) |
| GET | `/api/members/:id` | staff | details, payments, check-ins |
| PUT | `/api/members/:id` | staff | edit info |
| DELETE | `/api/members/:id` | owner | delete with history |
| POST | `/api/members/:id/payments` | staff | renew `{ plan, amount?, method? }` |
| GET | `/api/payments?from=&to=` | owner | payment report with totals |
| POST | `/api/checkins` | staff | `{ code, method }` → 201 ok, 200 duplicate, 403 expired, 404 unknown |
| GET | `/api/checkins?date=` | staff | check-ins for a day |
| GET | `/api/stats/summary` | staff | counts (+ revenue for owner) |
| GET | `/api/stats/alerts` | staff | expired and expiring members |
| GET | `/api/stats/peak-hours?days=30` | staff | check-ins per hour |

## Concepts shown (rubric)

- **Date computations:** `src/utils/dates.js`, `computeExpiry`, `computeRenewalStart`, `getStatus`
- **Conditionals:** status rules, check-in allow/deny/duplicate, role checks
- **Objects:** `PLANS`, member/status objects, `reduce` into totals by plan
- **npm packages:** express, sql.js, qrcode, dotenv, jest, supertest, tailwindcss
- **REST API:** `src/routes/*`
- **Middleware:** `identify`, `requireRole`, `validateBody`, `requestLogger`, `securityHeaders`, `errorHandler`

## Changing the styles

Tailwind is compiled ahead of time into `public/css/app.css`. If you add new Tailwind classes, run `npm run build:css` and include the new file in your zip.

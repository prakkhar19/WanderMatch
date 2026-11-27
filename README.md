# WanderMatch

**Plan Solo. Explore Together. Discover Your Next Travel Buddy.**

WanderMatch is a full-stack travel planning and travel-partner discovery platform. People plan **solo trips**, organise **group trips** with shared itineraries and expenses, and use **Unknown Duo** — the signature feature — to be matched with one compatible stranger heading to the same place at the same time. Strangers can only talk after **both** accept.

> WanderMatch is a planning and discovery product. It does not book flights or hotels, process payments, or verify identities, and it cannot guarantee any traveller's identity, safety, behaviour or reliability.

## Features

| Area            | What is implemented                                                                                                                                                                                         |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accounts        | Registration (18+ enforced server-side), login/logout, email verification, forgot/reset/change password, rotating sessions, account deletion with a 30-day grace period                                     |
| Profile         | Multi-step onboarding, profile editing, photo upload, privacy controls, public profile preview, completion meter                                                                                            |
| Trips           | Create, view, edit, duplicate, save, cancel, delete; draft/open/full/in-progress/completed/cancelled; private or public                                                                                     |
| Group trips     | Explicit memberships, invite by email, accept/decline, remove, leave; owner/member roles enforced by the API                                                                                                |
| Explore         | 32 curated destinations with search and filters, destination pages, public trip discovery with server-side filters and pagination, saved trips and destinations                                             |
| **Unknown Duo** | Database-backed requests tied to a trip, weighted compatibility score with explanations, candidate ranking, automatic proposals, independent accept/reject, expiry, cooldown, duplicate prevention, unmatch |
| Chat            | Socket.IO real-time messaging persisted in MongoDB, unlocked only by mutual acceptance; typing, read receipts, presence, unread counts, pagination, message reporting                                       |
| Itinerary       | Day-by-day activities with categories, times, costs; reorder; edit-conflict detection; change history                                                                                                       |
| Expenses        | Equal / custom / percentage splits in integer minor units, per-currency balances, suggested settlements, settlement records, audit history                                                                  |
| Notifications   | Persistent in-app notifications, real-time delivery, unread counts, preferences                                                                                                                             |
| Safety          | Blocking, reporting (users, trips, matches, messages), safety centre, community guidelines, automatic suspension after repeated reports                                                                     |
| Admin           | Metrics from live data, user search and suspend/ban/restore, trip moderation, match inspection, report queue, analytics, audit log                                                                          |

## Tech stack

- **Frontend:** React 19, Vite 7, TypeScript, Tailwind CSS 4, React Router 7, TanStack Query 5, React Hook Form, Zod 4, Lucide, Socket.IO client
- **Backend:** Node.js, Express 5, TypeScript, MongoDB + Mongoose 8, Socket.IO, Zod, JWT in HTTP-only cookies, bcrypt (`bcryptjs`), Nodemailer, Swagger UI
- **Shared:** one workspace package with constants, Zod schemas, DTO types and money maths used by both sides
- **Testing:** Vitest, Supertest, React Testing Library, Playwright
- **Tooling:** npm workspaces, ESLint 9, Prettier

Deviations from the original brief, and why: `bcryptjs` (the bcrypt algorithm in pure JS — no native build step); the OpenAPI document is generated from the Zod schemas rather than hand-written; `express-mongo-sanitize` is replaced by a small built-in sanitiser because it is incompatible with Express 5.

## Prerequisites

- Node.js **20.11 or newer** (developed on Node 24) and npm 10+
- Nothing else for local development: if `MONGODB_URI` is empty, the API starts an **embedded MongoDB** (a ~70 MB binary is downloaded on first run) and keeps its data in `server/.data`
- For production: a MongoDB Atlas cluster, an SMTP account, and optionally Cloudinary

## Quick start

```bash
npm install
npm run setup     # creates server/.env and client/.env with freshly generated secrets
npm run seed      # optional: fictional demo data (the dev server must NOT be running)
npm run dev       # API on http://localhost:5000, app on http://localhost:5173
```

Open <http://localhost:5173>.

- API docs (Swagger UI): <http://localhost:5000/api/docs>
- **Development mailbox:** <http://localhost:5000/api/dev/outbox> — with no SMTP configured, emails are _not sent_; verification and reset links appear here instead (and in the server log). The UI says so explicitly.

### Seeded development accounts

Created by `npm run seed` only. **Never use these in production** (the seed refuses to run when `NODE_ENV=production`).

| Account    | Email                                                                          | Password      |
| ---------- | ------------------------------------------------------------------------------ | ------------- |
| Admin      | `admin@wandermatch.dev`                                                        | `Admin@12345` |
| Travellers | `aarav@` · `meera@` · `kabir@` · `zoya@` · `rohan@` · `ananya@wandermatch.dev` | `Travel@123`  |

- **aarav + meera** — an open Unknown Duo proposal. Log in as each (two browsers/profiles) and accept to watch chat unlock.
- **kabir + zoya** — a mutual match with chat history and a shared trip.
- **rohan** — owns the public Ladakh group trip (aarav is a member, kabir has a pending invitation) with itinerary and expenses.

`npm run seed -- --reset` wipes **all** application data in the configured database first.

## Environment variables

Server (`server/.env`, documented in `server/.env.example`; validated at startup — the server exits with a clear message if something is wrong):

| Variable                                                                              | Required       | Purpose                                                          |
| ------------------------------------------------------------------------------------- | -------------- | ---------------------------------------------------------------- |
| `NODE_ENV`, `PORT`                                                                    | no             | Defaults `development`, `5000`                                   |
| `MONGODB_URI`                                                                         | **production** | Atlas connection string. Empty in development = embedded MongoDB |
| `CLIENT_URL`                                                                          | yes            | Exact frontend origin (CORS, sockets, email links)               |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`                                             | **yes**        | ≥ 32 chars each; `npm run setup` generates them                  |
| `COOKIE_SECURE`, `COOKIE_SAMESITE`, `COOKIE_DOMAIN`, `TRUST_PROXY`                    | production     | Cookie and proxy settings (see `docs/deployment.md`)             |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM`                  | optional       | Real email delivery                                              |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`                | optional       | Durable profile-photo storage                                    |
| `MATCH_EXPIRY_HOURS`, `MATCH_COOLDOWN_DAYS`, `MATCH_MIN_SCORE`, `EXCHANGE_RATES_JSON` | optional       | Matching tunables                                                |
| `LOG_LEVEL`, `E2E_MODE`                                                               | optional       | Diagnostics; test helpers (refused in production)                |

Client (`client/.env`): `VITE_API_URL` — the API origin for production builds; leave empty in development (Vite proxies `/api`, `/uploads` and `/socket.io`).

No AI or maps keys exist because those optional features are not implemented.

## Commands

| Command                                                 | What it does                                                                                                                   |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `npm run dev`                                           | API + client with hot reload                                                                                                   |
| `npm run seed` / `npm run seed -- --reset`              | Development seed data                                                                                                          |
| `npm run lint` · `npm run format` · `npm run typecheck` | Static checks                                                                                                                  |
| `npm run test:server`                                   | Unit + integration tests (Vitest + Supertest, in-memory MongoDB replica set)                                                   |
| `npm run test:client`                                   | Component tests (Vitest + React Testing Library)                                                                               |
| `npm run test:e2e`                                      | Playwright; starts its own API (port 5050, throwaway DB) and client (port 5183). First time: `npx playwright install chromium` |
| `npm run build`                                         | Production builds: `server/dist/server.js` and `client/dist`                                                                   |
| `npm run start`                                         | Run the built API                                                                                                              |
| `npm run check`                                         | lint + typecheck + unit/integration tests + builds                                                                             |
| `npm run make-admin -w server -- you@example.com`       | Grant the admin role (the only way to do so)                                                                                   |
| `npm run job:expire -w server`                          | One-shot maintenance run for external schedulers                                                                               |

## Database

Collections, relationships, indexes and the retention policy are documented in `docs/database-schema.md`. Indexes are created automatically at startup. For Atlas, set `MONGODB_URI`; nothing else is needed.

## Test status

Results from the last full run on the development machine (macOS, Node 24):

| Suite                                                                                                                   | Result                  |
| ----------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Server unit tests — matching algorithm, split and balance maths                                                         | 51 passed               |
| Server integration tests — auth, trips, matching lifecycle, chat (REST + Socket.IO), itinerary, expenses, safety, admin | 102 passed              |
| Client component tests — auth forms and guard, trip form, expense form, match decision UI                               | 58 passed               |
| Playwright end-to-end — flows A–F (12 tests, real browser + real API)                                                   | 12 passed               |
| ESLint · Prettier · TypeScript                                                                                          | clean                   |
| Production builds (server bundle, client bundle)                                                                        | succeed                 |
| `npm audit --omit=dev`                                                                                                  | 0 known vulnerabilities |

What these do **not** cover is listed under Known limitations.

## Production build and deployment

```bash
npm run build
NODE_ENV=production node server/dist/server.js   # needs the production env vars
```

The simplest deployment is **one service**: the API also serves the built web app, so a single URL does everything (`render.yaml` is a ready Blueprint for Render + MongoDB Atlas). Step-by-step instructions, including the split Vercel + Render alternative, are in `docs/deployment.md`. **This project has not been deployed**; the single-service build was verified locally in production mode, but the hosting configuration itself is untested.

## Documentation

- `docs/architecture.md` — structure, decisions, API and socket contracts
- `docs/database-schema.md` — collections, indexes, retention
- `docs/matching-algorithm.md` — scoring, filtering, lifecycle, concurrency
- `docs/security.md` — what is implemented and what is not
- `docs/deployment.md` — production checklist
- `docs/implementation-checklist.md` — phase-by-phase status

## Troubleshooting

| Symptom                                                    | Fix                                                                                                           |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `Invalid environment configuration` at startup             | Run `npm run setup`, or fill in the variables it names in `server/.env`                                       |
| First start hangs for a while                              | The embedded MongoDB binary is downloading (once, ~70 MB)                                                     |
| `npm run seed` fails with a lock / "already running" error | Stop `npm run dev` first — the embedded database allows one process at a time. With Atlas this does not apply |
| "Your session security token is missing or invalid"        | Reload the page (the CSRF cookie was cleared)                                                                 |
| Never received the verification email                      | SMTP is not configured: open `/api/dev/outbox`                                                                |
| Port 5000 already in use (macOS AirPlay Receiver)          | Set `PORT=5001` in `server/.env` and `VITE_DEV_API_TARGET=http://localhost:5001` when starting the client     |
| Playwright cannot find a browser                           | `npx playwright install chromium`                                                                             |
| Destination photos show a coloured placeholder             | The image CDN is unreachable; the app falls back to generated artwork by design                               |

## Known limitations

- **Not production-ready as-is.** No independent security review or penetration test, no load testing, no real deployment, no monitoring/alerting. Terms and Privacy pages are plain-language drafts that need legal review. No regulatory compliance is claimed.
- **Single instance.** Rate limits, online presence and the dev mailbox are in-memory. Multiple API instances would need the Socket.IO Redis adapter and a shared limiter store.
- **Unverified integrations.** Real SMTP delivery and Cloudinary upload are implemented but were never exercised with real credentials. Without Cloudinary, photos are stored on the API's local disk.
- **Exchange rates** for cross-currency budget comparison are a static reference table (overridable by env), not a live feed. Expenses are never converted between currencies.
- **Tested in Chromium only**; Firefox, Safari and real mobile devices were not tested. Accessibility was built to WCAG 2.2 AA practices (semantic HTML, labels, focus states, reduced motion) but not audited with assistive technology.
- **Frontend test coverage is partial**: chat, admin, dashboard, notifications, explore and settings pages have no component tests (several are exercised by the Playwright flows).
- Destination photos are hot-linked from Unsplash (with an automatic fallback), not self-hosted.
- Email verification is the only identity signal; there is no ID verification or 2FA.

## Not implemented

AI itineraries, maps, push notifications, flight/hotel integrations, payment processing, identity verification, reviews/reputation, live currency conversion, social sharing, a mobile app, password-strength meter, data-export endpoint, and group chat for group trips (chat exists only between mutual Unknown Duo matches).

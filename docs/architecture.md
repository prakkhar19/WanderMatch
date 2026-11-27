# Architecture

WanderMatch is a **modular monolith**: one React single-page app, one Node.js API (REST + Socket.IO) and one MongoDB database. Nothing is split into services — the modules are separated by folder and by explicit imports instead.

```
Browser (React + Vite)
   │  HTTPS: REST /api/*  (cookies + X-CSRF-Token)
   │  WSS:   Socket.IO    (same cookies)
   ▼
Express 5 app ── middleware ── routes ── services ── Mongoose models ── MongoDB (Atlas)
                                   │
                                   └── Socket.IO hub (rooms: user:<id>, match:<id>)
```

## Repository layout

| Path                                | Purpose                                                                                                                                                                                            |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shared/`                           | TypeScript source shared by both sides: constants, **Zod schemas** (the API contract), DTO types, money maths and date helpers. Consumed directly as a workspace package — there is no build step. |
| `server/src/config`                 | Environment validation (`env.ts`), logger, DB connection + transaction helper, matching weights/matrix.                                                                                            |
| `server/src/middleware`             | `auth`, `csrf`, `validate` (+ input sanitiser), `rateLimit`, `error`.                                                                                                                              |
| `server/src/routes` + `controllers` | Thin HTTP layer: parse → call a service → wrap the result in the response envelope.                                                                                                                |
| `server/src/services`               | **All business logic.** `matching/score.ts` (pure scoring) and `matching/engine.ts` (requests, proposals, lifecycle) are the core.                                                                 |
| `server/src/sockets`                | Socket.IO server and a small `hub` that services use to emit events without depending on Socket.IO.                                                                                                |
| `server/src/jobs`                   | Scheduler, one-shot maintenance job, seed, `make-admin`.                                                                                                                                           |
| `client/src/components`             | Design-system primitives (`common`, `forms`) and layouts.                                                                                                                                          |
| `client/src/features/*`             | One folder per product area; each page is a lazily loaded route.                                                                                                                                   |
| `client/src/lib`                    | API client, query keys, socket provider, formatting.                                                                                                                                               |
| `e2e/`                              | Playwright suites.                                                                                                                                                                                 |

## Key decisions

1. **Shared Zod schemas are the contract.** The server validates every body/query with them, the client reuses them in forms, and the OpenAPI document (`/api/docs`) is generated from them. Handlers only ever read the _parsed_ value (`req.valid`), so unknown fields (e.g. `role`, `status`) are stripped before any code sees them.
2. **The backend is authoritative.** Permissions, match state transitions and every money calculation happen in services. Client-side guards and previews are UX only.
3. **Atomic state machines instead of in-memory locks.** Match decisions, seat-taking on trips and request reservation are single conditional MongoDB updates (compare-and-set, often update pipelines). Unique partial indexes are the last line of defence. See `matching-algorithm.md`.
4. **Transactions where available.** `withTransaction` uses a MongoDB transaction on replica sets/Atlas and degrades to ordered writes on a standalone server (the embedded dev database). Multi-document writes are ordered so a partial failure is recoverable.
5. **Cookie sessions, not localStorage.** Short-lived access JWT + rotating refresh token, both HTTP-only. See `security.md`.
6. **One way out for user data.** `toPublicUser()` is the only function that serialises a user for other people; it has three levels (`full`, `preview`, `limited`).
7. **Money is integer minor units + ISO currency code** everywhere (`shared/utils/money.ts`). Currencies are never summed together.
8. **Calendar dates are UTC midnights** and rendered in UTC; timestamps are stored in UTC and rendered in the user's timezone.
9. **Real-time is an enhancement, not a dependency.** Every socket action has a REST equivalent (chat falls back to `POST /api/chat/:id/messages`); the UI refetches on reconnect.
10. **Scheduling is database-driven.** The in-process interval only _triggers_ idempotent sweeps; correctness never depends on it (accept/reject re-check expiry themselves) and `npm run job:expire -w server` can be run by any external cron instead.

## Request lifecycle

`helmet → CORS → JSON parser → cookies → rate limit → sanitiser → CSRF → route → validate() → requireAuth/Verified/Admin → controller → service → { success, data, message, meta? }`

Errors are thrown as `AppError(status, code, message)` and rendered by one error handler as `{ success: false, message, code, errors? }`. Unexpected errors are logged with full detail and returned as a generic 500 — stack traces and database messages never reach the client.

## API contract summary

- Base path `/api`. Interactive docs: `/api/docs`; machine-readable: `/api/openapi.json`.
- Auth: cookies `wm_at` (access), `wm_rt` (refresh, path `/api/auth`), `wm_csrf`. Every non-GET request sends `X-CSRF-Token` from `GET /api/auth/csrf`.
- Lists: `?page=&limit=` → `meta: { page, limit, total, pages }` (limit ≤ 50).
- Ids are 24-hex ObjectIds; an invalid id is `400 INVALID_ID`.
- Resources the caller may not see return `404 RESOURCE_NOT_FOUND` (not 403) so private data cannot be probed.

### Socket.IO events

| Direction       | Event                                        | Payload                                        | Notes                                                     |
| --------------- | -------------------------------------------- | ---------------------------------------------- | --------------------------------------------------------- |
| client → server | `chat:join`                                  | `{ matchId }` → ack `{ ok }`                   | Authorised: participant, match readable, not blocked      |
| client → server | `chat:send`                                  | `{ matchId, content }` → ack `{ ok, message }` | Re-authorised on every message; 20 msgs / 30 s per socket |
| client → server | `chat:typing`                                | `{ matchId, typing }`                          | Relayed only if the socket joined the room                |
| client → server | `chat:read`                                  | `{ matchId }`                                  | Marks partner messages read                               |
| server → client | `chat:message`                               | `MessageDTO`                                   | To the match room                                         |
| server → client | `chat:read` / `chat:typing` / `chat:closed`  |                                                | `chat:closed` when a match ends                           |
| server → client | `notification:new`                           | `NotificationDTO`                              | To `user:<id>`                                            |
| server → client | `match:updated`, `chat:activity`, `presence` |                                                | Cache invalidation hints                                  |

The sender of a message is always the authenticated socket's user — ids in payloads are never trusted.

## Frontend

- React 19 + React Router 7 (`createBrowserRouter`, every page lazy-loaded) + TanStack Query for all server state.
- Tailwind CSS v4; design tokens live in `client/src/index.css` (`@theme`).
- `lib/api.ts`: fetch wrapper that attaches CSRF, retries once after a silent refresh on 401, and exposes typed helpers.
- Layouts: `PublicLayout`, `AppLayout` (sidebar on desktop, drawer + bottom tabs on mobile), `AdminLayout`.

## Known architectural limits

- Online presence and the dev email outbox are in-memory (single instance). Running several API instances needs the Socket.IO Redis adapter and shared presence.
- Destination search uses a normalised-substring index scan; fine for the curated dataset, not for millions of rows.
- Locally stored avatars (no Cloudinary) live on the API's disk.

# Implementation checklist

Legend: ✅ completed and tested · 🟡 completed, not (fully) verified · ⬜ not implemented · ⛔ blocked

## Phase 0 — Inspect and plan ✅

- ✅ Empty directory confirmed; Node 24 / npm 11; no local MongoDB → embedded MongoDB for dev/tests
- ✅ Decisions recorded in `docs/architecture.md`

**Risks identified up front and how they were handled**

| Risk                                                     | Mitigation                                                                                   |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Race conditions in the match lifecycle                   | Atomic compare-and-set updates + unique partial indexes; dedicated concurrency tests         |
| Chat being reachable before mutual consent               | One authorisation function used by REST and sockets on every call; tested on both transports |
| Float errors in money                                    | Integer minor units, largest-remainder rounding, exhaustive unit tests                       |
| Cross-site cookies on Vercel + Render                    | Documented same-site subdomain requirement; body-delivered CSRF token works either way       |
| External services unavailable (SMTP, images, Cloudinary) | Honest fallbacks: dev mailbox, generated image placeholders, local disk                      |
| Scope                                                    | Optional features (AI, maps, payments…) deliberately left out                                |

## Phase 1 — Foundation ✅

- ✅ npm workspaces: `client`, `server`, `shared`
- ✅ Env validation, structured logging (pino), central error handling, response envelope
- ✅ Shared Zod schemas, DTO types, constants
- ✅ Design tokens and reusable UI kit (buttons, fields, chips, cards, badges, tabs, modal, confirm dialog, toasts, skeletons, empty/error states, pagination, safe images)
- ✅ Both apps start; health endpoint

## Phase 2 — Authentication ✅

- ✅ Register (18+), login, logout, session persistence, refresh rotation with reuse detection
- ✅ CSRF protection, rate limits, HTTP-only cookies
- ✅ Email verification, forgot/reset/change password, dev mailbox fallback
- ✅ Onboarding wizard, profile edit, avatar upload (content-sniffed), privacy settings, public profile
- ✅ Account deletion request + anonymisation job
- ✅ Protected routes (client) and permissions (server) — 23 integration tests
- 🟡 Real SMTP delivery and Cloudinary upload: implemented, never run with real credentials

## Phase 3 — Trips and discovery ✅

- ✅ Trip CRUD, duplicate, cancel, status transitions, visibility
- ✅ Memberships: invite, accept/decline, remove, leave; atomic seat-taking
- ✅ Curated destinations, Explore with server-side filters, debounced search, pagination
- ✅ Saved trips and destinations; dashboard from real data — 12 integration tests

## Phase 4 — Unknown Duo ✅

- ✅ Requests tied to a trip; weighted compatibility engine; explanations
- ✅ Filtering (blocks, status, cooldown, eligibility, already matched), ranking, candidate previews
- ✅ Proposals, independent decisions, mutual acceptance, shared trip creation
- ✅ Rejection, cancellation, expiry (lazy + sweep), cooldown, re-matching, unmatch, complete
- ✅ Duplicate prevention and race handling — 32 unit + 31 integration tests

## Phase 5 — Chat and safety ✅

- ✅ Socket.IO with cookie auth and origin check; persistent messages; rooms; typing; read receipts; presence; unread counts; pagination; REST fallback
- ✅ Notifications (persistent + real-time), preferences, de-duplication
- ✅ Blocking, reporting, auto-suspension, safety and guideline pages
- ✅ Verified that mutual acceptance cannot be bypassed (REST and sockets) — 14 chat tests, 10 safety/admin tests

## Phase 6 — Itinerary and expenses ✅

- ✅ Itinerary CRUD, reorder, move between days, optimistic-concurrency conflicts, history
- ✅ Expenses: equal/custom/percentage, per-currency summaries, suggested transfers, settlements, audit trail
- ✅ Permissions on every endpoint — 19 unit + 12 integration tests

## Phase 7 — Admin and enhancements

- ✅ Admin overview, users, trips, matches, reports, analytics, audit log
- ⬜ AI itineraries, maps, payments, identity verification, push notifications, reviews, live FX, mobile app (out of MVP scope by design)

## Phase 8 — QA and deployment

- ✅ Lint, format, type-check clean
- ✅ 153 server tests, 58 client tests, 12 Playwright tests passing
- ✅ Production builds; built server boots, serves health, shuts down gracefully
- ✅ Responsive sweep (375 / 820 / 1360 px) of every route: no console errors, no 5xx, no horizontal overflow
- ✅ README and technical docs
- 🟡 Deployment config (`vercel.json`, `render.yaml`, CI workflow) written but never executed
- ⬜ Real deployment, cross-browser testing, accessibility audit, load testing, security review

## Blocked

- ⛔ Nothing is blocked. Items marked 🟡/⬜ need external accounts (Atlas, SMTP, Cloudinary, hosting) or work outside the MVP.

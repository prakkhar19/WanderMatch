# Security and privacy

This describes what is **implemented**. It is not a claim of compliance with any regulation, and the application has not had an independent security review or penetration test.

## Authentication and sessions

- Passwords: bcrypt (cost 12; `bcryptjs`), minimum 8 characters with a letter and a number. Hashes are `select: false` and never serialised. Login compares against a dummy hash for unknown emails so timing does not reveal which emails exist.
- Session = short-lived **access JWT** (15 min, cookie `wm_at`) + **refresh JWT** (30 days, cookie `wm_rt`, sent only to `/api/auth`). Both cookies are `HttpOnly`; `Secure`, `SameSite` and `Domain` come from `COOKIE_SECURE`, `COOKIE_SAMESITE`, `COOKIE_DOMAIN` (production refuses to start without `COOKIE_SECURE=true`). Tokens are never placed in `localStorage` or any JavaScript-readable storage.
- **Rotation with reuse detection.** Each refresh atomically swaps the stored hash of the refresh-token id. Presenting an already-rotated token outside a 20-second grace window (for two tabs refreshing at once) revokes the whole session.
- **Revocation is immediate.** Every request checks the session row and the user's status, so logout, password reset/change, suspension, ban and account deletion take effect on the next request — not when the access token expires. Open sockets are disconnected.
- Email verification and password reset use single-use random tokens stored only as SHA-256 hashes, with TTL expiry. Forgot-password answers identically for known and unknown emails.
- 18+ is enforced by the server-side schema from the date of birth.

## CSRF

Signed double-submit: an HTTP-only cookie holds a per-browser secret; `GET /api/auth/csrf` returns `nonce.HMAC(nonce|secret)`; the SPA keeps it in memory and sends it as `X-CSRF-Token` on every non-GET request. A cross-site page can read neither the cookie nor the response body, so cannot forge the header. Combined with `SameSite=Lax` cookies and a strict CORS origin.

## Authorisation

- All permissions are enforced in services on the server; route guards in the SPA are UX only.
- Identity always comes from the session — never from a body field, URL or socket payload.
- Trip-scoped features go through `getTripAccess / requireMember / requireOwner`; match-scoped ones through `participantMatch / assertChatAccess`.
- Resources the caller may not see return **404**, so private trips, matches and requests cannot be enumerated.
- Roles: `role` is not present in any client-writable schema. The only ways to grant admin are `npm run make-admin -w server -- <email>` and the development seed. Admins cannot moderate themselves or other admins from the dashboard; every admin action is written to `AuditLog`.
- Stranger-facing features (matching, chat, invitations, sockets) require a verified email.

## Input handling

- Every body and query is parsed by a Zod schema; handlers read only the parsed result (unknown keys stripped, types coerced, lengths bounded).
- NoSQL injection: payload keys beginning with `$` or containing `.` (and prototype-pollution keys) are rejected; the query parser is `simple` (no nested objects); route ids must be 24-hex ObjectIds; user-supplied search text is regex-escaped.
- JSON bodies are limited to 100 kB; socket frames to 16 kB.
- Uploads: profile photos only, ≤ 2 MB, type decided by **magic bytes** (JPEG/PNG/WebP), stored under a random name in Cloudinary (when configured) or on local disk; served with `X-Content-Type-Options: nosniff`. Image bytes never go into MongoDB.
- React escapes all rendered text; the app does not use `dangerouslySetInnerHTML`. Email HTML is escaped.

## Transport and headers

`helmet` defaults (CSP, HSTS, no-sniff, frame denial…), CORS restricted to `CLIENT_URL` with credentials, `x-powered-by` disabled. Socket.IO refuses handshakes whose `Origin` is not `CLIENT_URL`.

## Rate limiting

| Scope                                                             | Limit                                                   |
| ----------------------------------------------------------------- | ------------------------------------------------------- |
| Whole API                                                         | 300 requests / minute / IP                              |
| Login, register, token and password endpoints                     | 20 / 15 minutes                                         |
| Email-sending endpoints                                           | 8 / hour                                                |
| Reports, invitations, match requests, contact form, avatar upload | 40 / hour                                               |
| Chat (REST)                                                       | 40 messages / minute; (socket) 20 / 30 s per connection |

Limits are in-memory per instance (use a shared store such as Redis when running more than one instance). They are relaxed when `NODE_ENV=test` or `E2E_MODE=true`.

## Privacy by design

- Other people only ever receive `PublicUser` objects: no email, date of birth, settings or exact location. Age and city are shown only if the user allows it.
- Before mutual acceptance a match partner sees a first name and approved profile/trip fields only. Full names appear after both accept. Contact details are never revealed by the platform.
- Itineraries and expenses are visible to trip members only — never on public trip pages and never to unmatched strangers.
- Profile visibility (`PUBLIC` / `MEMBERS` / `MATCHES_ONLY`), "discoverable" switches, trip visibility and blocking are enforced server-side.
- Blocking is silent, ends active matches and hides profiles/trips in both directions. Reports never reveal the reporter to the reported person.
- No location tracking of any kind.
- Retention and anonymisation: see `database-schema.md` → Data retention.

## Trust and safety

Email verification, account status controls, blocking, reporting (users, trips, matches, messages), moderation queue with notes/assignment/resolution, trip hiding, suspension/ban/restore with audit log, and an automatic reversible suspension when three different travellers report the same account within 30 days. The product states clearly that it cannot verify or guarantee anyone's identity, safety, behaviour or reliability.

## Operational notes

- Secrets come only from environment variables, validated at startup; `.env` files are git-ignored. Logs redact cookies, authorisation headers, passwords and tokens.
- `/api/dev/*` (dev mailbox) is mounted only when `NODE_ENV !== production`; `/api/test/*` only with `E2E_MODE=true`, which the server refuses in production.

## Not implemented / needs review before real users

- Independent security review and penetration test; dependency and container scanning in CI.
- Identity (KYC) verification, 2-factor authentication, CAPTCHA / bot protection, device management UI.
- Distributed rate limiting; account lockout after repeated failures beyond the IP limiter.
- Message content scanning; image moderation; malware scanning of uploads.
- Field-level encryption at rest (rely on Atlas encryption at rest); data export (portability) endpoint.
- Legal review of Terms and Privacy Policy, and any regulatory assessment (e.g. DPDP Act, GDPR).

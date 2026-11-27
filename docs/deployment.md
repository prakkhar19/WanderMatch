# Deployment

There are two supported shapes. **Nothing here has been deployed by the authors of this repository** — the single-service build was verified locally in production mode (see "Verified locally" below), but the hosting steps themselves are a checklist to follow and test.

## Recommended: one service (simplest, works in every browser)

The API can serve the built web app itself. One URL serves everything, so session cookies are first-party and Socket.IO needs no cross-site setup. `render.yaml` describes exactly this.

1. **Database** — create a free MongoDB Atlas cluster (section 1 below) and copy its connection string.
2. **Host** — in Render: _New → Blueprint_, connect the GitHub repository, and when prompted set `MONGODB_URI`. Everything else is pre-filled: build `npm ci --include=dev && npm run build`, start `npm run start`, health check `/api/health`, generated JWT secrets, secure cookies. `CLIENT_URL` is taken from Render's public URL automatically.
3. **Email (needed for sign-ups to be useful)** — without it no verification email can be sent, so new accounts stay unverified and cannot use Unknown Duo or chat.
   - **Render free plan:** outbound SMTP ports (25, 465, 587) are blocked, so SMTP providers such as Gmail cannot be reached. Use Brevo's HTTPS API instead: create a Brevo account, verify a sender address, create an API key, then set `BREVO_API_KEY` and `EMAIL_FROM` (for example `WanderMatch <you@gmail.com>`, matching the verified sender).
   - **Paid plans:** either Brevo as above, or SMTP via `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM`.
4. Open the URL Render gives you, register, verify, then grant yourself admin from the Render shell: `npm run make-admin -w server -- you@example.com`.

Things to know about the free tier: the service sleeps after about 15 minutes without traffic and the next visit takes up to a minute to wake it; profile photos are stored on an ephemeral disk unless Cloudinary is configured; there is no demo data in production (the seed refuses to run there).

**Verified locally:** the production bundle was run with `NODE_ENV=production`, secure cookies and a strict Content-Security-Policy against a throwaway database, and exercised in a browser: landing page, fonts and images, registration, session cookie flags (`HttpOnly; Secure; SameSite=Lax`), dashboard, WebSocket connection, deep-link reload, long-lived asset caching, and 404s for `/api/dev/*` and `/api/test/*`.

## Alternative: frontend on Vercel + API on Render

Use this only with a custom domain (two subdomains of one registrable domain). Sections 2–4 describe it.

## 1. MongoDB Atlas

1. Create a cluster (a replica set — required for transactions) and a database user with read/write on one database.
2. Allow the API host's egress IPs in _Network Access_.
3. Copy the SRV connection string into `MONGODB_URI` (include the database name, e.g. `…mongodb.net/wandermatch`).
4. Indexes are created automatically at startup. Enable backups (see `database-schema.md`).

## 2. Domains and cookies (read this first)

Sessions use cookies, so the browser must treat the site and the API as the **same site**.

**Recommended:** one registrable domain with two subdomains, e.g. `app.example.com` (Vercel) and `api.example.com` (Render):

```
CLIENT_URL=https://app.example.com
COOKIE_DOMAIN=.example.com
COOKIE_SECURE=true
COOKIE_SAMESITE=lax
```

**Not recommended:** the default `*.vercel.app` + `*.onrender.com` hostnames are different sites. That requires `COOKIE_SAMESITE=none` (+ `COOKIE_SECURE=true`) and will break in browsers that block third-party cookies (Safari, Firefox strict mode, Chrome with third-party cookies disabled). Use it for a quick demo only.

## 3. API (Render web service)

| Setting           | Value                               |
| ----------------- | ----------------------------------- |
| Root directory    | repository root                     |
| Build command     | `npm ci && npm run build -w server` |
| Start command     | `npm run start -w server`           |
| Health check path | `/api/health`                       |
| Node              | 20 or newer                         |

Environment variables (see `server/.env.example` for all of them):

```
NODE_ENV=production
MONGODB_URI=…
CLIENT_URL=https://app.example.com
JWT_ACCESS_SECRET=<48+ random bytes>
JWT_REFRESH_SECRET=<different 48+ random bytes>
COOKIE_SECURE=true
COOKIE_SAMESITE=lax
COOKIE_DOMAIN=.example.com
TRUST_PROXY=1
SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASSWORD / EMAIL_FROM   # required for real email
CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET  # required for durable profile photos
```

`render.yaml` in the repository root describes the same service as a Blueprint.

Notes:

- The server refuses to start in production without `MONGODB_URI`, with `COOKIE_SECURE=false`, with identical JWT secrets, or with `E2E_MODE=true`.
- `TRUST_PROXY=1` makes rate limiting and logs use the real client IP behind Render's proxy.
- Without SMTP no emails are sent (the API says so honestly); without Cloudinary, photos are written to the instance's ephemeral disk and will disappear on redeploy.
- The API handles `SIGTERM` gracefully: stops the scheduler, closes sockets and HTTP, disconnects MongoDB.
- **Scheduled work.** The in-process scheduler runs the expiry sweep every minute while the instance is awake. On hosts that sleep idle instances, also run `npm run job:expire -w server` from a cron job (Render Cron Job, GitHub Actions schedule…) every few minutes. Correctness does not depend on it — expired proposals are refused on access regardless.
- **Scaling beyond one instance** needs the Socket.IO Redis adapter, sticky sessions and a shared rate-limit store. Not implemented.

## 4. Frontend (Vercel)

| Setting          | Value                                  |
| ---------------- | -------------------------------------- |
| Root directory   | `client`                               |
| Install command  | `cd .. && npm ci`                      |
| Build command    | `npm run build`                        |
| Output directory | `dist`                                 |
| Environment      | `VITE_API_URL=https://api.example.com` |

`client/vercel.json` provides the SPA fallback (all non-asset paths → `index.html`), long-lived caching for hashed assets and basic security headers.

## 5. First run

1. Open the site, register, verify your email.
2. Grant yourself admin from a shell with the production env loaded: `npm run make-admin -w server -- you@example.com`.
3. **Never run `npm run seed` against production** — it refuses when `NODE_ENV=production`, and its accounts have public passwords.

## 6. Verify after deploying

- `GET https://api.example.com/api/health` → `200`, `"database":"connected"`.
- Register → verification email arrives → verify → log out → log in.
- In DevTools: `wm_at` / `wm_rt` cookies are `HttpOnly; Secure; SameSite=Lax; Domain=.example.com`.
- Two accounts create compatible Unknown Duo requests → both get a proposal → chat is locked until both accept → messages arrive live (WebSocket connected in the Network tab).
- Reload a deep link such as `/trips` (SPA fallback works).
- `/api/dev/outbox` and `/api/test/*` return 404.

## 7. CI

`.github/workflows/ci.yml` runs lint, type-check, server tests, client tests, both production builds and the Playwright suite on pushes and pull requests. It is provided as a file only; it has not been run on GitHub.

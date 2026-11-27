import { Router } from 'express';
import { z } from 'zod';
import { Match, User } from '../models';
import { clearOutbox, getOutbox } from '../services/email.service';
import { runExpirySweep } from '../services/matching/engine';
import { handler, notFound, ok } from '../utils/http';

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/**
 * /api/dev — development mailbox. Mounted only when NODE_ENV is not production.
 * Shows emails that were NOT sent because SMTP is not configured.
 */
export const devRoutes = Router();
devRoutes.get('/outbox.json', (_req, res) => ok(res, getOutbox()));
devRoutes.get('/outbox', (_req, res) => {
  const items = getOutbox()
    .map(
      (m) =>
        `<article><h2>${escape(m.subject)}</h2><p class="meta">To ${escape(m.to)} · ${escape(m.sentAt)}</p><pre>${escape(m.text)}</pre>${m.links.map((l) => `<p><a href="${escape(l)}">${escape(l)}</a></p>`).join('')}</article>`,
    )
    .join('');
  res
    .type('html')
    .send(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>WanderMatch dev mailbox</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font-family:system-ui,sans-serif;max-width:720px;margin:40px auto;padding:0 16px;color:#0f172a;background:#faf8f4}article{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:16px 20px;margin:16px 0}h2{font-size:16px;margin:0 0 4px}.meta{color:#64748b;font-size:13px;margin:0 0 8px}pre{white-space:pre-wrap;font:inherit;color:#334155}a{color:#0f766e;word-break:break-all}</style></head><body><h1>Development mailbox</h1><p>SMTP is not configured, so these emails were <strong>not sent</strong>. They are held in memory and cleared when the server restarts.</p>${items || '<p>No emails yet.</p>'}</body></html>`,
    );
});

/**
 * /api/test — helpers for the Playwright suite. Mounted only when E2E_MODE=true
 * (which the env validation refuses in production).
 */
export const testRoutes = Router();
testRoutes.get('/outbox', (_req, res) => ok(res, getOutbox()));
testRoutes.post('/outbox/clear', (_req, res) => {
  clearOutbox();
  ok(res, null);
});
testRoutes.post(
  '/expire-match/:matchId',
  handler(async (req, res) => {
    const id = z
      .string()
      .regex(/^[a-f0-9]{24}$/i)
      .parse(req.params.matchId);
    const updated = await Match.updateOne(
      { _id: id },
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
      { timestamps: false },
    );
    if (!updated.matchedCount) throw notFound('Match');
    ok(res, { backdated: true });
  }),
);
testRoutes.post(
  '/run-sweep',
  handler(async (_req, res) => ok(res, await runExpirySweep())),
);
testRoutes.post(
  '/make-admin',
  handler(async (req, res) => {
    const email = z
      .string()
      .email()
      .parse((req.body as { email?: unknown })?.email);
    const result = await User.updateOne(
      { email: email.toLowerCase() },
      { $set: { role: 'ADMIN', emailVerified: true } },
    );
    if (!result.matchedCount) throw notFound('User');
    ok(res, null);
  }),
);

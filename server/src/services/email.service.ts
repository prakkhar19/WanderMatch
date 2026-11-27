import nodemailer, { type Transporter } from 'nodemailer';
import { brevoConfigured, emailConfigured, env, isProd, smtpConfigured } from '../config/env';
import { logger } from '../config/logger';

export interface OutboxEmail {
  id: number;
  to: string;
  subject: string;
  text: string;
  links: string[];
  sentAt: string;
}

/**
 * Development fallback: when SMTP is not configured (and we are not in
 * production) emails are NOT sent. They are kept in this in-memory outbox,
 * logged, and viewable at GET /api/dev/outbox so flows such as email
 * verification remain usable locally. Nothing here ever claims delivery.
 */
const outbox: OutboxEmail[] = [];
let counter = 0;
let transporter: Transporter | null = null;

export type EmailDelivery = 'smtp' | 'dev-outbox' | 'not-configured';
/** 'smtp' means "really delivered by a mail provider" (SMTP or the HTTPS API). */
export const emailDeliveryMode = (): EmailDelivery =>
  emailConfigured ? 'smtp' : isProd ? 'not-configured' : 'dev-outbox';
export const getOutbox = () => [...outbox].reverse();
export const clearOutbox = () => {
  outbox.length = 0;
};

function getTransporter(): Transporter {
  transporter ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD },
    // Fail fast if the host blocks SMTP, instead of hanging a sign-up for minutes.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  return transporter;
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function layout(heading: string, paragraphs: string[], cta?: { label: string; url: string }) {
  const body = paragraphs
    .map((p) => `<p style="margin:0 0 14px;line-height:1.6;color:#334155">${escapeHtml(p)}</p>`)
    .join('');
  const button = cta
    ? `<p style="margin:24px 0"><a href="${escapeHtml(cta.url)}" style="background:#0f766e;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:600">${escapeHtml(cta.label)}</a></p><p style="font-size:12px;color:#64748b;word-break:break-all">Or paste this link into your browser: ${escapeHtml(cta.url)}</p>`
    : '';
  return `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px"><p style="font-weight:700;color:#0f766e;margin:0 0 20px">WanderMatch</p><h1 style="font-size:20px;color:#0f172a;margin:0 0 16px">${escapeHtml(heading)}</h1>${body}${button}<p style="font-size:12px;color:#94a3b8;margin-top:32px">You are receiving this because of activity on your WanderMatch account.</p></div>`;
}

/** Splits `Name <address>` (or a bare address) into the parts mail APIs expect. */
export function parseSender(from: string): { name: string; email: string } {
  const match = /^\s*(.*?)\s*<([^<>\s]+@[^<>\s]+)>\s*$/.exec(from);
  if (match) return { name: match[1]!.replace(/^"|"$/g, '') || 'WanderMatch', email: match[2]! };
  return { name: 'WanderMatch', email: from.trim() };
}

/** Sends through Brevo's transactional API (HTTPS, port 443) — works where SMTP ports are blocked. */
async function sendViaBrevo(to: string, subject: string, text: string, html: string): Promise<void> {
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': env.BREVO_API_KEY!, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: parseSender(env.EMAIL_FROM),
      to: [{ email: to }],
      subject,
      htmlContent: html,
      textContent: text,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 300);
    throw new Error(`Email provider rejected the message (${res.status}): ${detail}`);
  }
}

/** Returns how the message was handled. Throws only when real SMTP delivery fails. */
export async function sendEmail(input: {
  to: string;
  subject: string;
  heading: string;
  paragraphs: string[];
  cta?: { label: string; url: string };
}): Promise<EmailDelivery> {
  const text = [...input.paragraphs, input.cta ? `${input.cta.label}: ${input.cta.url}` : '']
    .filter(Boolean)
    .join('\n\n');
  if (brevoConfigured) {
    await sendViaBrevo(input.to, input.subject, text, layout(input.heading, input.paragraphs, input.cta));
    return 'smtp';
  }
  if (smtpConfigured) {
    await getTransporter().sendMail({
      from: env.EMAIL_FROM,
      to: input.to,
      subject: input.subject,
      text,
      html: layout(input.heading, input.paragraphs, input.cta),
    });
    return 'smtp';
  }
  if (isProd) {
    logger.error({ to: input.to, subject: input.subject }, 'Email NOT sent: SMTP is not configured');
    return 'not-configured';
  }
  outbox.push({
    id: ++counter,
    to: input.to,
    subject: input.subject,
    text,
    links: input.cta ? [input.cta.url] : [],
    sentAt: new Date().toISOString(),
  });
  if (outbox.length > 200) outbox.shift();
  logger.info(
    { to: input.to, subject: input.subject, link: input.cta?.url },
    'Email captured in dev outbox (SMTP not configured) — see /api/dev/outbox',
  );
  return 'dev-outbox';
}

/** Fire-and-forget variant for non-critical notification emails. */
export function sendEmailSafe(input: Parameters<typeof sendEmail>[0]) {
  sendEmail(input).catch((err) => logger.error({ err, subject: input.subject }, 'Failed to send email'));
}

export const clientUrl = (path: string) => `${env.CLIENT_URL.replace(/\/$/, '')}${path}`;

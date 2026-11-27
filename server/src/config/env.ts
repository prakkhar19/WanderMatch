import 'dotenv/config';
import { z } from 'zod';

const bool = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');
const optional = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : undefined));

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    /** Leave empty in development/test to use the embedded MongoDB (never in production). */
    MONGODB_URI: optional,
    CLIENT_URL: z.string().url().default('http://localhost:5173'),
    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
    COOKIE_DOMAIN: optional,
    COOKIE_SECURE: bool,
    COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
    SMTP_HOST: optional,
    SMTP_PORT: z.coerce.number().int().default(587),
    SMTP_USER: optional,
    SMTP_PASSWORD: optional,
    EMAIL_FROM: z.string().default('WanderMatch <no-reply@wandermatch.local>'),
    /** Brevo transactional email over HTTPS — for hosts that block outbound SMTP ports (e.g. Render free). Takes priority over SMTP. */
    BREVO_API_KEY: optional,
    CLOUDINARY_CLOUD_NAME: optional,
    CLOUDINARY_API_KEY: optional,
    CLOUDINARY_API_SECRET: optional,
    /** Optional JSON map of "units of currency per 1 INR", e.g. {"USD":0.012}. Overrides the built-in static table. */
    EXCHANGE_RATES_JSON: optional,
    MATCH_EXPIRY_HOURS: z.coerce.number().min(1).max(720).default(72),
    MATCH_COOLDOWN_DAYS: z.coerce.number().min(0).max(365).default(30),
    MATCH_MIN_SCORE: z.coerce.number().min(0).max(100).default(45),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
    /** Enables /api/test/* helpers used only by the Playwright suite. Refused in production. */
    E2E_MODE: bool,
  })
  .superRefine((v, ctx) => {
    if (v.NODE_ENV === 'production') {
      if (!v.MONGODB_URI)
        ctx.addIssue({ code: 'custom', message: 'MONGODB_URI is required in production', path: ['MONGODB_URI'] });
      if (!v.COOKIE_SECURE)
        ctx.addIssue({ code: 'custom', message: 'COOKIE_SECURE must be true in production', path: ['COOKIE_SECURE'] });
      if (v.E2E_MODE)
        ctx.addIssue({ code: 'custom', message: 'E2E_MODE cannot be enabled in production', path: ['E2E_MODE'] });
      if (v.JWT_ACCESS_SECRET === v.JWT_REFRESH_SECRET)
        ctx.addIssue({ code: 'custom', message: 'JWT secrets must differ', path: ['JWT_REFRESH_SECRET'] });
    }
    if (v.COOKIE_SAMESITE === 'none' && !v.COOKIE_SECURE)
      ctx.addIssue({
        code: 'custom',
        message: 'COOKIE_SAMESITE=none requires COOKIE_SECURE=true',
        path: ['COOKIE_SAMESITE'],
      });
  });

// A blank line such as `SMTP_HOST=` in .env means "not set", so defaults and optionals apply.
const raw: Record<string, string | undefined> = Object.fromEntries(
  Object.entries(process.env).filter(([, value]) => value !== ''),
);
// On Render the public URL is provided automatically; use it when CLIENT_URL is not set explicitly
// (single-service deployments, where this server also serves the web app).
raw.CLIENT_URL ??= raw.RENDER_EXTERNAL_URL;
const parsed = schema.safeParse(raw);
if (!parsed.success) {
  const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.') || 'env'}: ${i.message}`);
  console.error(
    `\nInvalid environment configuration:\n${lines.join('\n')}\n\nCopy server/.env.example to server/.env (or run "npm run setup") and fill in the values.\n`,
  );
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
export const smtpConfigured = Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASSWORD);
export const brevoConfigured = Boolean(env.BREVO_API_KEY);
/** True when some real delivery channel exists. */
export const emailConfigured = smtpConfigured || brevoConfigured;
export const cloudinaryConfigured = Boolean(
  env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET,
);

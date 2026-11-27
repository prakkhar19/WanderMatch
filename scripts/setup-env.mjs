#!/usr/bin/env node
// Creates server/.env and client/.env from the examples with freshly generated secrets.
// Existing files are never overwritten.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const secret = () => crypto.randomBytes(48).toString('base64url');

function create(dir, transform = (s) => s) {
  const target = path.join(root, dir, '.env');
  if (fs.existsSync(target)) return console.log(`✓ ${dir}/.env already exists — left untouched`);
  fs.writeFileSync(target, transform(fs.readFileSync(path.join(root, dir, '.env.example'), 'utf8')), { mode: 0o600 });
  console.log(`✓ created ${dir}/.env`);
}

create('server', (s) =>
  s
    .replace(/^JWT_ACCESS_SECRET=$/m, `JWT_ACCESS_SECRET=${secret()}`)
    .replace(/^JWT_REFRESH_SECRET=$/m, `JWT_REFRESH_SECRET=${secret()}`),
);
create('client');
console.log('\nNext: npm run seed (optional demo data), then npm run dev');

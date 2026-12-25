// Generates a strong JWT_SECRET (32 random bytes, hex) and writes it into a .env file
// only when JWT_SECRET is missing or blank. Existing secrets are never overwritten.
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'node:url';

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envPath = path.join(backendDir, '.env');

if (!fs.existsSync(envPath)) {
  console.error('No Backend/.env found. Copy env.example to .env first.');
  process.exit(1);
}

let text = fs.readFileSync(envPath, 'utf8');
const match = text.match(/^\s*JWT_SECRET\s*=(.*)$/m);

if (match && match[1].trim().length >= 16) {
  console.log('JWT_SECRET is already set. Nothing changed.');
  process.exit(0);
}

const secret = crypto.randomBytes(32).toString('hex');
if (match) {
  text = text.replace(/^\s*JWT_SECRET\s*=.*$/m, `JWT_SECRET=${secret}`);
} else {
  text = `${text}${text.endsWith('\n') ? '' : '\n'}JWT_SECRET=${secret}\n`;
}
fs.writeFileSync(envPath, text);
console.log('JWT_SECRET generated and written to Backend/.env (value not displayed).');

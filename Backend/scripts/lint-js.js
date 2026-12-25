import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const roots = [
  path.join(backendDir, 'server.js'),
  path.join(backendDir, 'api'),
  path.join(backendDir, 'server'),
  path.resolve(backendDir, '../Frontend/src'),
];
const files = [];

function walk(entry) {
  if (!fs.existsSync(entry)) return;
  const stat = fs.statSync(entry);
  if (stat.isDirectory()) {
    for (const item of fs.readdirSync(entry)) {
      walk(path.join(entry, item));
    }
  } else if (/\.(js|jsx|mjs)$/.test(entry)) {
    files.push(entry);
  }
}

for (const root of roots) {
  walk(root);
}

let failed = false;
for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  const loader = file.endsWith('.jsx') ? 'jsx' : 'js';
  try {
    await esbuild.transform(source, { loader, format: 'esm' });
  } catch (err) {
    failed = true;
    console.error(`Syntax error in ${file}:`, err.message);
  }
}

if (failed) {
  process.exit(1);
}
console.log(`Verified ${files.length} JavaScript/JSX modules cleanly.`);

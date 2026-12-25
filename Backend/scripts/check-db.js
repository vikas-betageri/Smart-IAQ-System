// Diagnoses the configured MONGODB_URI (e.g. MongoDB Atlas) and prints every collection
// with its document count, so you can tell at a glance whether the cluster is reachable,
// whether it is paused, which databases exist and whether data was stored.
// Usage (from Backend/): npm run db:check
import path from 'path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(backendDir, '.env'), quiet: true });

const uri = (process.env.MONGODB_URI || '').trim();
if (!uri) {
  console.error('MONGODB_URI is not set in Backend/.env');
  process.exit(1);
}

const { inspectDatabase } = await import('../server/db.js');

try {
  const result = await inspectDatabase(uri, { serverSelectionTimeoutMS: Number(process.env.DB_CHECK_TIMEOUT_MS || 8000) });
  console.log(`MongoDB reachable. Default database name for the app: ${result.dbNameHint}`);
  if (result.hello) {
    console.log(`Cluster OK: setName=${result.hello.setName || '-'} writablePrimary=${result.hello.isWritablePrimary} localTime=${result.hello.localTime}`);
  }
  console.log('Topology nodes:', result.nodes.length ? '\n  ' + result.nodes.join('\n  ') : 'n/a');
  if (result.collections.length === 0) {
    console.log('No user databases found.');
  }
  for (const db of result.collections) {
    console.log(`\nDatabase "${db.database}" (${db.collections.length} collections):`);
    for (const c of db.collections) {
      console.log(`  ${c.name.padEnd(24)} ${c.count}`);
    }
  }
  process.exit(0);
} catch (err) {
  console.error('Could not reach MongoDB:');
  console.error(String(err.message || err).split(' | ').join('\n  '));
  process.exit(2);
}

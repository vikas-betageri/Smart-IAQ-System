// Vercel serverless entry point. Wraps the existing Express app (API routes + the built
// React SPA in ../Frontend/dist) so the whole project deploys as a single Vercel project.
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import compression from 'compression';
import { connectDatabase, getDatabaseName, getDbEngine } from '../server/db.js';
import { ensureAdminMonitorAndReadings, ensureProductCatalog, removeDemoData } from '../server/seed.js';
import { ensureAdminAccount } from '../server/admin.js';
import { createApiRouter } from '../server/routes/api.js';
import { initVapidKeys } from '../server/push.js';
import { expirePendingOrders } from '../server/orders.js';

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const frontendDir = path.resolve(backendDir, '../Frontend');
const backendDistDir = path.join(backendDir, 'dist');
const frontendDistDir = path.join(frontendDir, 'dist');
const distDir = fs.existsSync(path.join(backendDistDir, 'index.html')) ? backendDistDir : frontendDistDir;

// Local development only; on Vercel the given variables are used instead.
dotenv.config({ path: path.join(backendDir, '.env'), quiet: true });

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(compression());
  app.use(express.json({
    limit: '256kb',
    verify: (req, res, buffer) => {
      req.rawBody = Buffer.from(buffer);
    },
  }));

  // Production security headers compatible with AI Studio preview iframe (never set X-Frame-Options)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    next();
  });

  app.use('/api/v1', createApiRouter());

  // 404 for unknown API routes without exposing stack traces
  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'not_found', message: 'API endpoint not found.' });
  });

  // Built React SPA (static assets + client-side routes fall back to index.html)
  const hasDist = fs.existsSync(path.join(distDir, 'index.html'));
  if (hasDist) {
    app.use(
      express.static(distDir, {
        maxAge: '1y',
        immutable: true,
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (
            base === 'index.html' ||
            base === 'version.json' ||
            base === 'sw.js' ||
            base === 'sw-push.js' ||
            base === 'registerSW.js' ||
            base === 'manifest.webmanifest'
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get('*', (req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    app.get('/', (req, res) => {
      res.status(503).json({
        error: 'frontend_not_built',
        message: 'Frontend build output (Frontend/dist) was not found. Run the frontend build.',
      });
    });
  }

  // Centralized error handler without leaking stack traces
  app.use((err, req, res, _next) => {
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
      return res.status(400).json({ error: 'invalid_json', message: 'Malformed JSON request body.' });
    }
    console.error('Unhandled server error:', err?.message || err);
    res.status(500).json({ error: 'server_error', message: 'An unexpected error occurred.' });
  });

  return app;
}

let appPromise = null;

async function initApp() {
  await connectDatabase();
  await Promise.all([
    removeDemoData(),
    ensureProductCatalog(),
    expirePendingOrders(),
    ensureAdminAccount(),
  ]);
  await ensureAdminMonitorAndReadings();
  initVapidKeys();
  console.log(`Smart IAQ API ready (db: ${getDbEngine()}${getDatabaseName() ? `, database: ${getDatabaseName()}` : ''})`);
  return createApp();
}

// Vercel invokes this handler for every request routed to the function.
export default async function handler(req, res) {
  try {
    if (!appPromise) appPromise = initApp();
    const app = await appPromise;
    return app(req, res);
  } catch (err) {
    // Reset so the next request retries initialization after a transient cold-start failure.
    appPromise = null;
    console.error('Serverless init error:', err?.message || err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'server_error', message: 'Database initialization failed.' }));
    }
  }
}

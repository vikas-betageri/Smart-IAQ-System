import express from 'express';
import compression from 'compression';
import fs from 'fs';
import { createRequire } from 'node:module';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import dotenv from 'dotenv';
import { connectDatabase } from './server/db.js';
import { ensureAdminMonitorAndReadings, ensureProductCatalog, removeDemoData } from './server/seed.js';
import { ensureAdminAccount } from './server/admin.js';
import { createApiRouter } from './server/routes/api.js';
import { initVapidKeys } from './server/push.js';
import { expirePendingOrders } from './server/orders.js';

const backendDir = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(backendDir, '../Frontend');
const frontendRequire = createRequire(path.join(frontendDir, 'package.json'));

dotenv.config({ path: path.join(backendDir, '.env') });

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  await connectDatabase();
  await removeDemoData();
  await ensureProductCatalog();
  await expirePendingOrders();
  await ensureAdminAccount();
  await ensureAdminMonitorAndReadings();
  initVapidKeys();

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

  if (!isProduction) {
    const viteEntry = frontendRequire.resolve('vite');
    const { createServer: createViteServer } = await import(pathToFileURL(viteEntry).href);
    const vite = await createViteServer({
      root: frontendDir,
      configFile: path.join(frontendDir, 'vite.config.ts'),
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(frontendDir, 'dist');
    if (!fs.existsSync(path.join(distDir, 'index.html'))) {
      throw new Error(`Frontend build output not found at ${distDir}. Run \`npm run build\` first.`);
    }
    app.use(
      express.static(distDir, {
        maxAge: '1y',
        immutable: true,
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (
            base === 'index.html' ||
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
  }

  // Centralized error handler without leaking stack traces
  app.use((err, req, res, _next) => {
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
      return res.status(400).json({ error: 'invalid_json', message: 'Malformed JSON request body.' });
    }
    console.error('Unhandled server error:', err?.message || err);
    res.status(500).json({ error: 'server_error', message: 'An unexpected error occurred.' });
  });

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Smart IAQ server listening on http://0.0.0.0:${PORT}`);
  });
  const orderCleanupTimer = setInterval(() => {
    expirePendingOrders().catch((err) => console.error('Pending order cleanup error:', err.message));
  }, 60 * 1000);
  orderCleanupTimer.unref();

  const shutdown = (signal) => {
    console.log(`Received ${signal}, closing Smart IAQ server gracefully...`);
    clearInterval(orderCleanupTimer);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});

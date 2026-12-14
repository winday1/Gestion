import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import publicAndAuthRoutes from './src/server/routes/publicAndAuth.ts';
import coreRoutes from './src/server/routes/coreRoutes.ts';
import operationsRoutes from './src/server/routes/operationsRoutes.ts';
import workspaceRoutes from './src/server/routes/workspaceRoutes.ts';
import { getFirebasePublicConfig } from './src/server/push.ts';

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '8mb' }));

  const configuredOrigins = new Set<string>(['https://mygestion-orpin.vercel.app']);
  for (const envUrl of [process.env.APP_URL, process.env.PUBLIC_VERCEL_URL]) {
    if (envUrl) {
      try {
        configuredOrigins.add(new URL(envUrl).origin);
      } catch {
        // ignore invalid URL
      }
    }
  }

  app.use('/api', (req, res, next) => {
    const reqOrigin = req.get('origin');
    const isAllowed =
      Boolean(reqOrigin) &&
      (configuredOrigins.has(reqOrigin!) || /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(reqOrigin!));
    if (isAllowed && reqOrigin) {
      res.setHeader('Access-Control-Allow-Origin', reqOrigin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Serve exact installed Firebase compat scripts locally for Service Worker reliability
  app.get('/vendor/firebase-app-compat.js', (_req, res) => {
    const file = path.resolve(process.cwd(), 'node_modules/firebase/firebase-app-compat.js');
    if (fs.existsSync(file)) {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.sendFile(file);
      return;
    }
    res.status(404).end();
  });

  app.get('/vendor/firebase-messaging-sw.js', (_req, res) => {
    const file = path.resolve(process.cwd(), 'node_modules/firebase/firebase-messaging-sw.js');
    if (fs.existsSync(file)) {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.sendFile(file);
      return;
    }
    res.status(404).end();
  });

  // Dynamic Firebase Cloud Messaging Service Worker configured from environment variables
  app.get('/firebase-messaging-sw.js', (_req, res) => {
    const cfg = getFirebasePublicConfig();
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Service-Worker-Allowed', '/');

    if (!cfg) {
      res.send(`self.addEventListener('install', () => self.skipWaiting()); self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));`);
      return;
    }

    const clientConfig = {
      apiKey: cfg.apiKey,
      authDomain: cfg.authDomain,
      projectId: cfg.projectId,
      storageBucket: cfg.storageBucket,
      messagingSenderId: cfg.messagingSenderId,
      appId: cfg.appId,
    };

    res.send(`
importScripts('/vendor/firebase-app-compat.js');
importScripts('/vendor/firebase-messaging-sw.js');

firebase.initializeApp(${JSON.stringify(clientConfig)});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const title = (payload.notification && payload.notification.title) || (payload.data && payload.data.title) || 'MY GESTION by iDEVENIR';
  const body = (payload.notification && payload.notification.body) || (payload.data && payload.data.body) || 'Nouvelle notification institutionnelle.';
  const linkModule = (payload.data && payload.data.linkModule) || 'dashboard';

  self.registration.showNotification(title, {
    body,
    tag: 'mygestion-' + (payload.data && payload.data.notificationId ? payload.data.notificationId : Date.now()),
    data: { linkModule },
  });
});

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow('/');
    })
  );
});
`);
  });

  // Mount API routes
  app.use('/api', publicAndAuthRoutes);
  app.use('/api', coreRoutes);
  app.use('/api', operationsRoutes);
  app.use('/api', workspaceRoutes);

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Point de terminaison API introuvable.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MY GESTION by iDEVENIR server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup error:', err);
  process.exit(1);
});

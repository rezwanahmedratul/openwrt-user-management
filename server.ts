import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import { createApiRouter } from './src/server/api';
import { clearSessionCookie } from './src/server/auth';
import { createDatabase, type DbClient } from './src/server/db';
import { getFirebaseProjectId } from './src/server/firebase-verify';

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();

  let activeDb: DbClient | null = null;
  let apiRouter: express.Router | null = null;
  let dbInitError: string | null = null;
  let connectPromise: Promise<void> | null = null;

  const tryConnectDb = async () => {
    if (apiRouter) return;
    if (connectPromise) {
      await connectPromise;
      return;
    }
    connectPromise = (async () => {
      try {
        activeDb = await createDatabase();
        apiRouter = createApiRouter(activeDb);
        dbInitError = null;
      } catch (err) {
        dbInitError =
          err instanceof Error
            ? err.message
            : 'PostgreSQL database is not connected. Set DATABASE_URL and run supabase/migrations/0001_initial_schema.sql.';
      } finally {
        connectPromise = null;
      }
    })();
    await connectPromise;
  };

  await tryConnectDb();
  if (dbInitError) {
    console.warn(`PostgreSQL startup notice: ${dbInitError}`);
  }

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.use('/api', async (req, res, next) => {
    if (!apiRouter && process.env.DATABASE_URL?.trim()) {
      await tryConnectDb();
    }

    if (apiRouter) {
      apiRouter(req, res, next);
      return;
    }

    const message =
      dbInitError ??
      'PostgreSQL database is not connected. Set DATABASE_URL and run supabase/migrations/0001_initial_schema.sql.';

    if (req.method === 'GET' && req.path === '/auth/config') {
      res.json({
        firebaseConfigured: true,
        projectId: getFirebaseProjectId(),
        databaseConfigured: false,
        databaseError: message,
      });
      return;
    }

    if (req.method === 'GET' && req.path === '/auth/session-status') {
      res.json({
        authenticated: false,
        account: null,
        draftState: null,
        firebaseConfigured: true,
        projectId: getFirebaseProjectId(),
        databaseConfigured: false,
        databaseError: message,
      });
      return;
    }

    if (req.method === 'POST' && req.path === '/auth/logout') {
      clearSessionCookie(res);
      res.json({ ok: true });
      return;
    }

    res.status(503).json({ error: message });
  });

  if (!isProduction) {
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript; charset=utf-8').send(`
const sheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}
const cspNonce =
  typeof document !== 'undefined'
    ? document.querySelector('meta[property=csp-nonce]')?.nonce
    : undefined;
let lastInsertedStyle;

export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (cspNonce) style.setAttribute('nonce', cspNonce);
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}

export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}

export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}

export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}

export class ErrorOverlay extends HTMLElement {}
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OpenWrt Access Manager listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

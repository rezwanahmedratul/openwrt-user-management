import cookieParser from 'cookie-parser';
import express from 'express';
import { createApiRouter } from './api';
import { clearSessionCookie } from './auth';
import { getSharedDatabase } from './db';
import { getFirebaseProjectId } from './firebase-verify';

export interface CreatedApiApp {
  app: express.Express;
  ensureApiRouter: () => Promise<express.Router | null>;
  getDbInitError: () => string | null;
}

export function createApiApp(): CreatedApiApp {
  const app = express();

  let apiRouter: express.Router | null = null;
  let dbInitError: string | null = null;
  let connectPromise: Promise<express.Router | null> | null = null;

  const ensureApiRouter = async (): Promise<express.Router | null> => {
    if (apiRouter) return apiRouter;
    if (connectPromise) {
      return connectPromise;
    }

    connectPromise = (async () => {
      try {
        const db = await getSharedDatabase();
        apiRouter = createApiRouter(db);
        dbInitError = null;
        return apiRouter;
      } catch (err) {
        dbInitError =
          err instanceof Error
            ? err.message
            : 'PostgreSQL database is not connected. Set DATABASE_URL and run supabase/migrations/0001_initial_schema.sql.';
        return null;
      } finally {
        connectPromise = null;
      }
    })();

    return connectPromise;
  };

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.use('/api', async (req, res, next) => {
    const router = apiRouter ?? (await ensureApiRouter());
    if (router) {
      router(req, res, next);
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

  return {
    app,
    ensureApiRouter,
    getDbInitError: () => dbInitError,
  };
}

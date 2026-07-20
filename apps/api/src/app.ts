import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import session from '@fastify/session';
import MongoStore from 'connect-mongo';
import { ZodError } from 'zod';
import { env } from './config/env.js';
import { getDb, getMongoClient } from './db/mongo.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerViewerRoutes } from './routes/viewer.js';
import { registerAdminRoutes } from './routes/admin.js';
import { registerMediaRoutes } from './routes/media.js';

export async function buildApp() {
  const app = Fastify({ logger: true });
  await app.register(cookie);
  await app.register(cors, { origin: env.FRONTEND_ORIGIN, credentials: true });
  await app.register(rateLimit, { global: false });
  await app.register(multipart, { limits: { fileSize: 100 * 1024 * 1024, files: 1 } });
  await app.register(session, {
    secret: env.SESSION_SECRET,
    cookieName: 'capitolo30.sid',
    cookie: { secure: env.NODE_ENV === 'production', httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 24 * 30 },
    store: MongoStore.create({ clientPromise: Promise.resolve(getMongoClient()), dbName: env.MONGODB_DB_NAME }) as never,
    saveUninitialized: false
  });
  app.setErrorHandler((error, _request, reply) => {
    const status = error instanceof ZodError ? 400 : (error as { statusCode?: number }).statusCode ?? 500;
    const code = status === 429
      ? 'RATE_LIMIT_EXCEEDED'
      : error instanceof ZodError
        ? 'VALIDATION_ERROR'
        : (error as Error).message || 'INTERNAL_ERROR';
    if (status >= 500) app.log.error(error);
    reply.code(status).send({ code });
  });
  app.get('/api/v1/health', async () => {
    await getDb().command({ ping: 1 });
    return { status: 'ok' };
  });
  await app.register(async (api) => { await registerAuthRoutes(api); }, { prefix: '/api/v1' });
  await app.register(async (api) => { await registerViewerRoutes(api); }, { prefix: '/api/v1' });
  await app.register(async (api) => { await registerMediaRoutes(api); }, { prefix: '/api/v1' });
  await app.register(async (api) => { await registerAdminRoutes(api); }, { prefix: '/api/v1' });
  return app;
}

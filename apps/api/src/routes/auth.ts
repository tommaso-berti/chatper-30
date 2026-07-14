import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { getDb } from '../db/mongo.js';
import type { DbUser } from '../db/models.js';
import { auth0LogoutUrl, completeAuth0Login, createAuth0Login } from '../services/auth.js';

const sessionResponse = (user: { id: string; email: string; name: string; role: 'owner' } | undefined) => ({ authMode: env.AUTH_MODE, user: user ?? null });

async function upsertOwner(input: { auth0UserId?: string; email: string; name: string }) {
  const users = getDb().collection<DbUser>('users');
  const now = new Date();
  const existing = await users.findOne({ email: input.email });
  if (existing) {
    await users.updateOne({ _id: existing._id }, { $set: { ...input, name: input.name, updatedAt: now } });
    return { ...existing, ...input, updatedAt: now };
  }
  const user: DbUser = { _id: randomUUID(), ...input, role: 'owner', createdAt: now, updatedAt: now };
  await users.insertOne(user);
  return user;
}

export async function registerAuthRoutes(app: FastifyInstance) {
  app.get('/auth/session', async (request) => sessionResponse(request.session.user));

  app.get('/auth/login', async (request, reply) => {
    if (env.AUTH_MODE === 'demo') {
      const user = await upsertOwner({ email: env.DEMO_OWNER_EMAIL.toLowerCase(), name: env.DEMO_OWNER_NAME });
      request.session.user = { id: user._id, email: user.email, name: user.name, role: 'owner' };
      await request.session.save();
      return reply.redirect(`${env.FRONTEND_ORIGIN}/admin`);
    }
    const login = createAuth0Login();
    request.session.auth0Login = { state: login.state, nonce: login.nonce, createdAt: Date.now() };
    await request.session.save();
    return reply.redirect(login.url);
  });

  app.get('/auth/callback', async (request, reply) => {
    const query = request.query as { code?: string; state?: string };
    const pending = request.session.auth0Login;
    request.session.auth0Login = undefined;
    if (!pending || !query.code || query.state !== pending.state || Date.now() - pending.createdAt > 10 * 60 * 1000) return reply.redirect(`${env.FRONTEND_ORIGIN}/admin?authError=access_denied`);
    try {
      const profile = await completeAuth0Login(query.code, pending.nonce);
      const user = await upsertOwner(profile);
      request.session.user = { id: user._id, email: user.email, name: user.name, role: 'owner' };
      await request.session.save();
      return reply.redirect(`${env.FRONTEND_ORIGIN}/admin`);
    } catch {
      return reply.redirect(`${env.FRONTEND_ORIGIN}/admin?authError=access_denied`);
    }
  });

  app.post('/auth/logout', async (request) => {
    await request.session.destroy();
    return { logoutUrl: env.AUTH_MODE === 'auth0' ? auth0LogoutUrl() : null };
  });
}

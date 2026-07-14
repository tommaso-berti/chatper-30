import '@fastify/session';

declare module 'fastify' {
  interface Session {
    user?: { id: string; email: string; name: string; role: 'owner' };
    auth0Login?: { state: string; nonce: string; createdAt: number };
    viewerStoryIds?: string[];
  }
}

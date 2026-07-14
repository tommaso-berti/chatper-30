import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { playbackStorySchema, unlockRequestSchema } from '@capitolo30/shared';
import { getDb } from '../db/mongo.js';
import type { DbPublication, DbStory } from '../db/models.js';

export async function registerViewerRoutes(app: FastifyInstance) {
  app.post('/viewer/unlock', { config: { rateLimit: { max: 5, timeWindow: '15 minutes' } } }, async (request, reply) => {
    const input = unlockRequestSchema.safeParse(request.body);
    if (!input.success) return reply.code(400).send({ code: 'INVALID_UNLOCK_REQUEST' });
    const story = await getDb().collection<DbStory>('stories').findOne({ slug: input.data.storySlug });
    if (!story || !(await bcrypt.compare(input.data.pin, story.pinHash))) return reply.code(401).send({ code: 'INVALID_PIN' });
    request.session.viewerStoryIds = [...new Set([...(request.session.viewerStoryIds ?? []), story._id])];
    await request.session.save();
    return { unlocked: true, storySlug: story.slug };
  });

  app.get('/viewer/session', async (request) => ({ unlockedStoryIds: request.session.viewerStoryIds ?? [] }));
  app.post('/viewer/lock', async (request) => { request.session.viewerStoryIds = []; await request.session.save(); return { unlocked: false }; });

  app.get('/stories/:slug/playback', async (request, reply) => {
    const { slug } = request.params as { slug: string };
    const story = await getDb().collection<DbStory>('stories').findOne({ slug });
    if (!story || !request.session.viewerStoryIds?.includes(story._id)) return reply.code(401).send({ code: 'VIEWER_ACCESS_REQUIRED' });
    const publication = await getDb().collection<DbPublication>('story_publications').findOne({ storyId: story._id }, { sort: { version: -1 } });
    if (!publication) return reply.code(404).send({ code: 'STORY_NOT_PUBLISHED' });
    return playbackStorySchema.parse(publication.playback);
  });
}

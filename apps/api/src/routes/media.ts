import type { FastifyInstance } from 'fastify';
import { createReadStream } from 'node:fs';
import { access } from 'node:fs/promises';
import type { DbMedia, DbPublication } from '../db/models.js';
import { getDb } from '../db/mongo.js';

export async function registerMediaRoutes(app: FastifyInstance) {
  app.get('/media/:id/:variant', async (request, reply) => {
    const { id, variant } = request.params as { id: string; variant: 'thumbnail' | 'medium' | 'large' };
    if (!['thumbnail', 'medium', 'large'].includes(variant)) return reply.code(404).send({ code: 'MEDIA_VARIANT_NOT_FOUND' });
    const media = await getDb().collection<DbMedia>('media_assets').findOne({ _id: id });
    if (!media) return reply.code(404).send({ code: 'MEDIA_NOT_FOUND' });
    const allowedForViewer = request.session.viewerStoryIds?.includes(media.storyId)
      && await getDb().collection<DbPublication>('story_publications').countDocuments({ storyId: media.storyId, mediaIds: media._id }) > 0;
    if (request.session.user?.role !== 'owner' && !allowedForViewer) return reply.code(401).send({ code: 'MEDIA_ACCESS_REQUIRED' });
    const file = media.variants[variant];
    try { await access(file); } catch { return reply.code(404).send({ code: 'MEDIA_FILE_NOT_FOUND' }); }
    reply.header('Cache-Control', 'private, max-age=86400').type('image/webp');
    return reply.send(createReadStream(file));
  });
}

import type { FastifyInstance } from 'fastify';
import { createReadStream } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import type { DbMedia, DbPublication } from '../db/models.js';
import { getDb } from '../db/mongo.js';

async function authorizeMedia(request: { session: { user?: { role?: string }; viewerStoryIds?: string[] } }, media: DbMedia) {
  if (request.session.user?.role === 'owner') return true;
  return Boolean(request.session.viewerStoryIds?.includes(media.storyId)
    && await getDb().collection<DbPublication>('story_publications').countDocuments({ storyId: media.storyId, mediaIds: media._id }) > 0);
}

export async function registerMediaRoutes(app: FastifyInstance) {
  app.get('/media/:id/:variant', async (request, reply) => {
    const { id, variant } = request.params as { id: string; variant: 'thumbnail' | 'medium' | 'large' | 'file' };
    if (variant === 'file') {
      const media = await getDb().collection<DbMedia>('media_assets').findOne({ _id: id });
      if (!media) return reply.code(404).send({ code: 'MEDIA_NOT_FOUND' });
      if (!(await authorizeMedia(request, media))) return reply.code(401).send({ code: 'MEDIA_ACCESS_REQUIRED' });
      try { await access(media.originalPath); } catch { return reply.code(404).send({ code: 'MEDIA_FILE_NOT_FOUND' }); }
      const fileStat = await stat(media.originalPath);
      const range = request.headers.range;
      reply.header('Accept-Ranges', 'bytes').header('Cache-Control', 'private, max-age=86400').type(media.mimeType);
      if (range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (!match) return reply.code(416).header('Content-Range', `bytes */${fileStat.size}`).send({ code: 'INVALID_RANGE' });
        const start = match[1] ? Number(match[1]) : 0;
        const end = match[2] ? Number(match[2]) : fileStat.size - 1;
        if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= fileStat.size) {
          return reply.code(416).header('Content-Range', `bytes */${fileStat.size}`).send({ code: 'INVALID_RANGE' });
        }
        const safeEnd = Math.min(end, fileStat.size - 1);
        reply.code(206).header('Content-Range', `bytes ${start}-${safeEnd}/${fileStat.size}`).header('Content-Length', String(safeEnd - start + 1));
        return reply.send(createReadStream(media.originalPath, { start, end: safeEnd }));
      }
      reply.header('Content-Length', String(fileStat.size));
      return reply.send(createReadStream(media.originalPath));
    }

    if (!['thumbnail', 'medium', 'large'].includes(variant)) return reply.code(404).send({ code: 'MEDIA_VARIANT_NOT_FOUND' });
    const media = await getDb().collection<DbMedia>('media_assets').findOne({ _id: id });
    if (!media) return reply.code(404).send({ code: 'MEDIA_NOT_FOUND' });
    if (!(await authorizeMedia(request, media))) return reply.code(401).send({ code: 'MEDIA_ACCESS_REQUIRED' });
    const file = media.variants?.[variant];
    if (!file) return reply.code(404).send({ code: 'MEDIA_VARIANT_NOT_FOUND' });
    try { await access(file); } catch { return reply.code(404).send({ code: 'MEDIA_FILE_NOT_FOUND' }); }
    reply.header('Cache-Control', 'private, max-age=86400').type('image/webp');
    return reply.send(createReadStream(file));
  });
}

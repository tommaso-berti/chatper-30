import type { FastifyInstance, FastifyRequest } from 'fastify';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { createChapterSchema, createSceneSchema, reorderSchema, updateChapterSchema, updateSceneSchema } from '@capitolo30/shared';
import { getDb } from '../db/mongo.js';
import type { DbChapter, DbMedia, DbPublication, DbScene, DbStory } from '../db/models.js';
import { toChapter, toMedia, toScene, toStory } from '../services/serializers.js';
import { createImageVariants } from '../services/media.js';

function requireOwner(request: FastifyRequest) {
  if (request.session.user?.role !== 'owner') { const error = new Error('ADMIN_ACCESS_REQUIRED'); (error as any).statusCode = 401; throw error; }
}
const now = () => new Date();

async function findStory(id: string) {
  const story = await getDb().collection<DbStory>('stories').findOne({ _id: id });
  if (!story) { const error = new Error('STORY_NOT_FOUND'); (error as any).statusCode = 404; throw error; }
  return story;
}

async function editorPayload(story: DbStory) {
  const [chapters, scenes, media] = await Promise.all([
    getDb().collection<DbChapter>('chapters').find({ storyId: story._id }).sort({ order: 1 }).toArray(),
    getDb().collection<DbScene>('scenes').aggregate<DbScene>([{ $lookup: { from: 'chapters', localField: 'chapterId', foreignField: '_id', as: 'chapter' } }, { $match: { 'chapter.storyId': story._id } }, { $sort: { order: 1 } }]).toArray(),
    getDb().collection<DbMedia>('media_assets').find({ storyId: story._id }).sort({ createdAt: -1 }).toArray()
  ]);
  return { story: toStory(story), chapters: chapters.map(toChapter), scenes: scenes.map(toScene), media: media.map(toMedia) };
}

export async function registerAdminRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (request) => requireOwner(request));

  app.get('/admin/stories', async () => ({ stories: (await getDb().collection<DbStory>('stories').find().sort({ updatedAt: -1 }).toArray()).map(toStory) }));
  app.get('/admin/stories/:id', async (request) => editorPayload(await findStory((request.params as { id: string }).id)));
  app.patch('/admin/stories/:id', async (request) => {
    const id = (request.params as { id: string }).id;
    const body = request.body as Partial<Pick<DbStory, 'title' | 'subtitle' | 'defaultSceneDurationMs'>>;
    await getDb().collection<DbStory>('stories').updateOne({ _id: id }, { $set: { ...body, updatedAt: now() } });
    return toStory(await findStory(id));
  });
  app.put('/admin/stories/:id/pin', async (request, reply) => {
    const pin = (request.body as { pin?: string }).pin;
    if (!pin || !/^\d{6,12}$/.test(pin)) return reply.code(400).send({ code: 'INVALID_PIN' });
    const id = (request.params as { id: string }).id;
    await getDb().collection<DbStory>('stories').updateOne({ _id: id }, { $set: { pinHash: await bcrypt.hash(pin, 12), updatedAt: now() } });
    return { updated: true };
  });

  app.post('/admin/stories/:id/chapters', async (request) => {
    const story = await findStory((request.params as { id: string }).id);
    const input = createChapterSchema.parse(request.body);
    const order = await getDb().collection<DbChapter>('chapters').countDocuments({ storyId: story._id });
    const chapter: DbChapter = { _id: randomUUID(), storyId: story._id, ...input, order, createdAt: now(), updatedAt: now() };
    await getDb().collection<DbChapter>('chapters').insertOne(chapter);
    return toChapter(chapter);
  });
  app.patch('/admin/chapters/:id', async (request) => {
    const id = (request.params as { id: string }).id;
    const input = updateChapterSchema.parse(request.body);
    await getDb().collection<DbChapter>('chapters').updateOne({ _id: id }, { $set: { ...input, updatedAt: now() } });
    const chapter = await getDb().collection<DbChapter>('chapters').findOne({ _id: id });
    if (!chapter) throw new Error('CHAPTER_NOT_FOUND');
    return toChapter(chapter);
  });
  app.post('/admin/stories/:id/chapters/reorder', async (request) => {
    const story = await findStory((request.params as { id: string }).id);
    const { ids } = reorderSchema.parse(request.body);
    const current = await getDb().collection<DbChapter>('chapters').find({ storyId: story._id }).toArray();
    if (current.length !== ids.length || !ids.every((id) => current.some((chapter) => chapter._id === id))) throw new Error('INVALID_CHAPTER_ORDER');
    await getDb().collection<DbChapter>('chapters').bulkWrite(ids.map((_id, order) => ({ updateOne: { filter: { _id }, update: { $set: { order, updatedAt: now() } } } })));
    return { reordered: true };
  });

  app.post('/admin/stories/:id/scenes', async (request) => {
    const story = await findStory((request.params as { id: string }).id);
    const input = createSceneSchema.parse(request.body);
    const chapter = await getDb().collection<DbChapter>('chapters').findOne({ _id: input.chapterId, storyId: story._id });
    if (!chapter) throw new Error('CHAPTER_NOT_FOUND');
    const scene: DbScene = { _id: randomUUID(), chapterId: chapter._id, order: await getDb().collection<DbScene>('scenes').countDocuments({ chapterId: chapter._id }), layout: input.layout, blocks: [], durationMs: input.durationMs ?? story.defaultSceneDurationMs, isHidden: false, createdAt: now(), updatedAt: now() };
    await getDb().collection<DbScene>('scenes').insertOne(scene);
    return toScene(scene);
  });
  app.patch('/admin/scenes/:id', async (request) => {
    const id = (request.params as { id: string }).id;
    const input = updateSceneSchema.parse(request.body);
    await getDb().collection<DbScene>('scenes').updateOne({ _id: id }, { $set: { ...input, updatedAt: now() } });
    const scene = await getDb().collection<DbScene>('scenes').findOne({ _id: id });
    if (!scene) throw new Error('SCENE_NOT_FOUND');
    return toScene(scene);
  });
  app.post('/admin/scenes/:id/duplicate', async (request) => {
    const source = await getDb().collection<DbScene>('scenes').findOne({ _id: (request.params as { id: string }).id });
    if (!source) throw new Error('SCENE_NOT_FOUND');
    const scene: DbScene = { ...source, _id: randomUUID(), order: await getDb().collection<DbScene>('scenes').countDocuments({ chapterId: source.chapterId }), createdAt: now(), updatedAt: now() };
    await getDb().collection<DbScene>('scenes').insertOne(scene);
    return toScene(scene);
  });
  app.post('/admin/chapters/:id/scenes/reorder', async (request) => {
    const chapterId = (request.params as { id: string }).id;
    const { ids } = reorderSchema.parse(request.body);
    const current = await getDb().collection<DbScene>('scenes').find({ chapterId }).toArray();
    if (current.length !== ids.length || !ids.every((id) => current.some((scene) => scene._id === id))) throw new Error('INVALID_SCENE_ORDER');
    await getDb().collection<DbScene>('scenes').bulkWrite(ids.map((_id, order) => ({ updateOne: { filter: { _id }, update: { $set: { order, updatedAt: now() } } } })));
    return { reordered: true };
  });

  app.post('/admin/media', async (request, reply) => {
    const part = await request.file();
    if (!part) return reply.code(400).send({ code: 'MEDIA_REQUIRED' });
    const storyId = (part.fields.storyId as { value?: unknown } | undefined)?.value as string | undefined;
    if (!storyId) return reply.code(400).send({ code: 'STORY_REQUIRED' });
    await findStory(storyId);
    const buffer = await part.toBuffer();
    const generated = await createImageVariants(buffer, part.mimetype, part.filename);
    const media: DbMedia = { _id: generated.id, storyId, originalFilename: generated.originalFilename, mimeType: part.mimetype, width: generated.width, height: generated.height, originalPath: generated.originalPath, variants: generated.variants, createdAt: now() };
    await getDb().collection<DbMedia>('media_assets').insertOne(media);
    return toMedia(media);
  });

  app.post('/admin/stories/:id/publish', async (request) => {
    const story = await findStory((request.params as { id: string }).id);
    const [chapters, scenes] = await Promise.all([
      getDb().collection<DbChapter>('chapters').find({ storyId: story._id }).sort({ order: 1 }).toArray(),
      getDb().collection<DbScene>('scenes').aggregate<DbScene>([{ $lookup: { from: 'chapters', localField: 'chapterId', foreignField: '_id', as: 'chapter' } }, { $match: { 'chapter.storyId': story._id } }, { $sort: { order: 1 } }]).toArray()
    ]);
    const visible = scenes.filter((scene) => !scene.isHidden).map(toScene);
    const mediaIds = visible.flatMap((scene) => scene.blocks.filter((block) => block.type === 'image').map((block) => block.mediaId));
    const previous = await getDb().collection<DbPublication>('story_publications').findOne({ storyId: story._id }, { sort: { version: -1 } });
    const publication: DbPublication = { _id: randomUUID(), storyId: story._id, version: (previous?.version ?? 0) + 1, mediaIds: [...new Set(mediaIds)], createdAt: now(), playback: { version: (previous?.version ?? 0) + 1, story: { slug: story.slug, title: story.title, subtitle: story.subtitle, defaultSceneDurationMs: story.defaultSceneDurationMs }, chapters: chapters.map(toChapter), scenes: visible } };
    await getDb().collection<DbPublication>('story_publications').insertOne(publication);
    await getDb().collection<DbStory>('stories').updateOne({ _id: story._id }, { $set: { status: 'published', publishedAt: now(), updatedAt: now() } });
    return { version: publication.version, publishedAt: publication.createdAt.toISOString() };
  });
}

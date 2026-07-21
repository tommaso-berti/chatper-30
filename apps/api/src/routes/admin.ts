import type { FastifyInstance, FastifyRequest } from 'fastify';
import { createHash, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import {
  createChapterSchema,
  createSceneSchema,
  createSectionSchema,
  DEFAULT_COLLAGE_FORMAT,
  moveMediaSchema,
  playbackStorySchema,
  reorderSchema,
  updateChapterSchema,
  updatePinSchema,
  updateSceneSchema,
  updateSectionSchema,
  updateStorySchema,
  validatePublication,
  type PlaybackStory,
  type PublishIssue
} from '@capitolo30/shared';
import { getDb } from '../db/mongo.js';
import type { DbChapter, DbMedia, DbPublication, DbScene, DbSection, DbStory } from '../db/models.js';
import { toChapter, toMedia, toScene, toSection, toStory } from '../services/serializers.js';
import { createImageVariants, isVideoMime, removeMediaFiles, storeVideoAsset } from '../services/media.js';

const now = () => new Date();
const failure = (code: string, statusCode: number) => Object.assign(new Error(code), { statusCode });
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
/** Hash del contenuto: ignora version/publishedAt e normalizza lo snapshot (es. sections assenti → []). */
const contentDigest = (playback: PlaybackStory) => {
  const normalized = playbackStorySchema.parse(playback);
  return digest({ ...normalized, version: 0, publishedAt: null });
};

function requireOwner(request: FastifyRequest) {
  if (request.session.user?.role !== 'owner') throw failure('ADMIN_ACCESS_REQUIRED', 401);
}

async function findStory(id: string) {
  const story = await getDb().collection<DbStory>('stories').findOne({ _id: id });
  if (!story) throw failure('STORY_NOT_FOUND', 404);
  return story;
}

async function findSection(id: string) {
  const section = await getDb().collection<DbSection>('sections').findOne({ _id: id });
  if (!section) throw failure('SECTION_NOT_FOUND', 404);
  return section;
}

async function findChapter(id: string) {
  const chapter = await getDb().collection<DbChapter>('chapters').findOne({ _id: id });
  if (!chapter) throw failure('CHAPTER_NOT_FOUND', 404);
  return chapter;
}

async function findScene(id: string) {
  const scene = await getDb().collection<DbScene>('scenes').findOne({ _id: id });
  if (!scene) throw failure('SCENE_NOT_FOUND', 404);
  return scene;
}

async function touchStory(storyId: string) {
  await getDb().collection<DbStory>('stories').updateOne({ _id: storyId }, { $set: { status: 'draft', updatedAt: now() } });
}

async function normalizeChapterOrder(storyId: string) {
  const chapters = await getDb().collection<DbChapter>('chapters').find({ storyId }).sort({ order: 1 }).toArray();
  if (chapters.length) await getDb().collection<DbChapter>('chapters').bulkWrite(chapters.map((chapter, order) => ({ updateOne: { filter: { _id: chapter._id }, update: { $set: { order, updatedAt: now() } } } })));
}

async function normalizeSectionOrder(storyId: string) {
  const sections = await getDb().collection<DbSection>('sections').find({ storyId }).sort({ order: 1 }).toArray();
  if (sections.length) await getDb().collection<DbSection>('sections').bulkWrite(sections.map((section, order) => ({ updateOne: { filter: { _id: section._id }, update: { $set: { order, updatedAt: now() } } } })));
}

/** Move chapter blocks so reading order follows the given section id list. */
async function reorderChapterBlocksForSections(storyId: string, sectionIds: string[]) {
  const chapters = await getDb().collection<DbChapter>('chapters').find({ storyId }).sort({ order: 1 }).toArray();
  if (!chapters.length) return;
  type Slot = { kind: 'chapter'; chapter: DbChapter } | { kind: 'section'; sectionId: string; chapters: DbChapter[] };
  const slots: Slot[] = [];
  const placed = new Set<string>();
  for (const chapter of chapters) {
    if (!chapter.sectionId) {
      slots.push({ kind: 'chapter', chapter });
      continue;
    }
    if (placed.has(chapter.sectionId)) continue;
    placed.add(chapter.sectionId);
    slots.push({
      kind: 'section',
      sectionId: chapter.sectionId,
      chapters: chapters.filter((item) => item.sectionId === chapter.sectionId)
    });
  }
  const usedOrder = sectionIds.filter((id) => placed.has(id));
  if (usedOrder.length < 2) return;
  let cursor = 0;
  const reordered = slots.map((slot) => {
    if (slot.kind === 'chapter') return slot;
    const sectionId = usedOrder[cursor++] ?? slot.sectionId;
    return {
      kind: 'section' as const,
      sectionId,
      chapters: chapters.filter((item) => item.sectionId === sectionId)
    };
  });
  const flat = reordered.flatMap((slot) => slot.kind === 'chapter' ? [slot.chapter] : slot.chapters);
  await getDb().collection<DbChapter>('chapters').bulkWrite(flat.map((chapter, order) => ({
    updateOne: { filter: { _id: chapter._id }, update: { $set: { order, updatedAt: now() } } }
  })));
}

async function normalizeSceneOrder(chapterId: string) {
  const scenes = await getDb().collection<DbScene>('scenes').find({ chapterId }).sort({ order: 1 }).toArray();
  if (scenes.length) await getDb().collection<DbScene>('scenes').bulkWrite(scenes.map((scene, order) => ({ updateOne: { filter: { _id: scene._id }, update: { $set: { order, updatedAt: now() } } } })));
}

async function assertSectionInStory(sectionId: string | null | undefined, storyId: string) {
  if (sectionId == null) return null;
  const section = await getDb().collection<DbSection>('sections').findOne({ _id: sectionId, storyId });
  if (!section) throw failure('SECTION_NOT_FOUND', 404);
  return section;
}

/**
 * One-shot draft migration: travel:{year,place} → sections + sectionId.
 * Never deletes chapters that have scenes; never touches scenes or media.
 */
async function backfillTravelToSections(storyId: string) {
  const chapters = await getDb().collection<DbChapter>('chapters').find({ storyId }).sort({ order: 1 }).toArray();
  const withTravel = chapters.filter((chapter) => chapter.travel != null);
  if (!withTravel.length) {
    // Still ensure sectionId is set for chapters that lack it.
    const missingSectionId = chapters.filter((chapter) => chapter.sectionId === undefined);
    if (missingSectionId.length) {
      await getDb().collection<DbChapter>('chapters').bulkWrite(
        missingSectionId.map((chapter) => ({
          updateOne: { filter: { _id: chapter._id }, update: { $set: { sectionId: null }, $unset: { travel: '' } } }
        }))
      );
    }
    return;
  }

  const existingSections = await getDb().collection<DbSection>('sections').find({ storyId }).sort({ order: 1 }).toArray();
  const sectionByTitle = new Map(existingSections.map((section) => [section.title, section]));
  let nextSectionOrder = existingSections.length;
  const chapterIds = chapters.map((chapter) => chapter._id);
  const sceneCounts = chapterIds.length
    ? await getDb().collection<DbScene>('scenes').aggregate<{ _id: string; count: number }>([
      { $match: { chapterId: { $in: chapterIds } } },
      { $group: { _id: '$chapterId', count: { $sum: 1 } } }
    ]).toArray()
    : [];
  const scenesByChapter = new Map(sceneCounts.map((row) => [row._id, row.count]));

  const years = [...new Set(withTravel.map((chapter) => chapter.travel!.year))];
  years.sort((a, b) => {
    const aOrder = withTravel.find((chapter) => chapter.travel!.year === a)?.order ?? 0;
    const bOrder = withTravel.find((chapter) => chapter.travel!.year === b)?.order ?? 0;
    return aOrder - bOrder;
  });

  for (const year of years) {
    const title = String(year);
    if (sectionByTitle.has(title)) continue;
    const yearChapters = withTravel.filter((chapter) => chapter.travel!.year === year);
    const opener = yearChapters.find((chapter) => chapter.travel?.place == null);
    const section: DbSection = {
      _id: randomUUID(),
      storyId,
      title,
      subtitle: opener && (scenesByChapter.get(opener._id) ?? 0) === 0 ? (opener.subtitle ?? '') : '',
      order: nextSectionOrder++,
      createdAt: now(),
      updatedAt: now()
    };
    await getDb().collection<DbSection>('sections').insertOne(section);
    sectionByTitle.set(title, section);
  }

  const emptyOpenersToDelete: string[] = [];
  for (const chapter of chapters) {
    if (chapter.travel == null) {
      if (chapter.sectionId === undefined) {
        await getDb().collection<DbChapter>('chapters').updateOne(
          { _id: chapter._id },
          { $set: { sectionId: null }, $unset: { travel: '' } }
        );
      } else if (chapter.travel !== undefined) {
        await getDb().collection<DbChapter>('chapters').updateOne({ _id: chapter._id }, { $unset: { travel: '' } });
      }
      continue;
    }

    const yearTitle = String(chapter.travel.year);
    const section = sectionByTitle.get(yearTitle)!;
    const sceneCount = scenesByChapter.get(chapter._id) ?? 0;
    const isEmptyOpener = chapter.travel.place == null && sceneCount === 0;

    if (isEmptyOpener) {
      emptyOpenersToDelete.push(chapter._id);
      continue;
    }

    const nextTitle = chapter.travel.place && (chapter.title === yearTitle || chapter.title === String(chapter.travel.year))
      ? chapter.travel.place
      : chapter.title;

    await getDb().collection<DbChapter>('chapters').updateOne(
      { _id: chapter._id },
      {
        $set: {
          sectionId: section._id,
          title: nextTitle,
          updatedAt: now()
        },
        $unset: { travel: '' }
      }
    );
  }

  if (emptyOpenersToDelete.length) {
    await getDb().collection<DbChapter>('chapters').deleteMany({ _id: { $in: emptyOpenersToDelete } });
    await normalizeChapterOrder(storyId);
  }

  await touchStory(storyId);
}

async function composePublication(story: DbStory) {
  const [allSections, allChapters, allScenes, media] = await Promise.all([
    getDb().collection<DbSection>('sections').find({ storyId: story._id }).sort({ order: 1 }).toArray(),
    getDb().collection<DbChapter>('chapters').find({ storyId: story._id }).sort({ order: 1 }).toArray(),
    getDb().collection<DbScene>('scenes').aggregate<DbScene>([{ $lookup: { from: 'chapters', localField: 'chapterId', foreignField: '_id', as: 'chapter' } }, { $match: { 'chapter.storyId': story._id } }, { $sort: { order: 1 } }]).toArray(),
    getDb().collection<DbMedia>('media_assets').find({ storyId: story._id, deletedAt: null }).toArray()
  ]);
  const visibleScenes = allScenes.filter((scene) => !scene.isHidden).map(toScene);
  const sections = allSections.map(toSection);
  const chapters = allChapters.map(toChapter);
  const issues: PublishIssue[] = validatePublication(visibleScenes, chapters.length);
  const coverMediaId = story.coverImage?.mediaId;
  const mediaIds = [...new Set([
    ...(coverMediaId ? [coverMediaId] : []),
    ...visibleScenes.flatMap((scene) => scene.blocks.flatMap((block) => block.type === 'image' || block.type === 'video' ? [block.mediaId] : []))
  ])];
  const availableMedia = new Set(media.map((asset) => asset._id));
  if (coverMediaId && !availableMedia.has(coverMediaId)) {
    issues.push({ code: 'INVALID_COVER_MEDIA', message: 'La foto di apertura del regalo non è disponibile per questa storia.' });
  }
  for (const scene of visibleScenes) for (const block of scene.blocks) {
    if ((block.type === 'image' || block.type === 'video') && !availableMedia.has(block.mediaId)) {
      issues.push({ sceneId: scene.id, code: 'INVALID_MEDIA', message: block.type === 'video' ? 'Questa scena contiene un video non disponibile per questa storia.' : 'Questa scena contiene una foto non disponibile per questa storia.' });
    }
  }
  const playback = playbackStorySchema.parse({
    version: 1,
    story: {
      slug: story.slug,
      title: story.title,
      subtitle: story.subtitle,
      dedication: story.dedication ?? '',
      coverImage: story.coverImage ?? null,
      defaultSceneDurationMs: story.defaultSceneDurationMs
    },
    publishedAt: story.publishedAt?.toISOString() ?? null,
    sections,
    chapters,
    scenes: visibleScenes
  });
  return { playback, issues, mediaIds, contentHash: contentDigest(playback) };
}

async function backfillMediaSceneIds(scenes: DbScene[], media: DbMedia[]) {
  const byId = new Map(media.map((asset) => [asset._id, asset]));
  const updates: Array<{ mediaId: string; sceneId: string }> = [];
  for (const scene of scenes) {
    for (const block of scene.blocks) {
      if (block.type !== 'image' && block.type !== 'video') continue;
      const asset = byId.get(block.mediaId);
      if (!asset || asset.sceneId) continue;
      asset.sceneId = scene._id;
      updates.push({ mediaId: asset._id, sceneId: scene._id });
    }
  }
  if (!updates.length) return media;
  await getDb().collection<DbMedia>('media_assets').bulkWrite(
    updates.map(({ mediaId, sceneId }) => ({ updateOne: { filter: { _id: mediaId, $or: [{ sceneId: null }, { sceneId: { $exists: false } }] }, update: { $set: { sceneId } } } }))
  );
  return media;
}

async function editorPayload(story: DbStory) {
  await backfillTravelToSections(story._id);
  const [sections, chapters, scenes, media, latest] = await Promise.all([
    getDb().collection<DbSection>('sections').find({ storyId: story._id }).sort({ order: 1 }).toArray(),
    getDb().collection<DbChapter>('chapters').find({ storyId: story._id }).sort({ order: 1 }).toArray(),
    getDb().collection<DbScene>('scenes').aggregate<DbScene>([{ $lookup: { from: 'chapters', localField: 'chapterId', foreignField: '_id', as: 'chapter' } }, { $match: { 'chapter.storyId': story._id } }, { $sort: { order: 1 } }]).toArray(),
    getDb().collection<DbMedia>('media_assets').find({ storyId: story._id, deletedAt: null }).sort({ createdAt: -1 }).toArray(),
    getDb().collection<DbPublication>('story_publications').findOne({ storyId: story._id }, { sort: { version: -1 } })
  ]);
  const scopedMedia = await backfillMediaSceneIds(scenes, media);
  const draft = await composePublication(story);
  const previousHash = latest ? contentDigest(latest.playback as PlaybackStory) : null;
  return {
    story: toStory(story),
    sections: sections.map(toSection),
    chapters: chapters.map(toChapter),
    scenes: scenes.map(toScene),
    media: scopedMedia.map(toMedia),
    publication: latest ? { version: latest.version, publishedAt: latest.createdAt.toISOString() } : null,
    hasUnpublishedChanges: !latest || previousHash !== draft.contentHash,
    issues: draft.issues
  };
}

export async function registerAdminRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (request) => requireOwner(request));

  app.get('/admin/stories', async () => ({ stories: (await getDb().collection<DbStory>('stories').find().sort({ updatedAt: -1 }).toArray()).map(toStory) }));
  app.get('/admin/stories/:id', async (request) => editorPayload(await findStory((request.params as { id: string }).id)));
  app.patch('/admin/stories/:id', async (request) => {
    const id = (request.params as { id: string }).id;
    await findStory(id);
    const input = updateStorySchema.parse(request.body);
    if (input.coverImage) {
      const coverMedia = await getDb().collection<DbMedia>('media_assets').findOne({ _id: input.coverImage.mediaId, storyId: id, deletedAt: null });
      if (!coverMedia || (coverMedia.kind ?? (coverMedia.mimeType.startsWith('video/') ? 'video' : 'image')) !== 'image') {
        throw failure('INVALID_COVER_MEDIA', 400);
      }
    }
    await getDb().collection<DbStory>('stories').updateOne({ _id: id }, { $set: { ...input, status: 'draft', updatedAt: now() } });
    return toStory(await findStory(id));
  });
  app.put('/admin/stories/:id/pin', async (request) => {
    const id = (request.params as { id: string }).id;
    const pin = updatePinSchema.parse(request.body).pin;
    await findStory(id);
    await getDb().collection<DbStory>('stories').updateOne({ _id: id }, { $set: { pinHash: await bcrypt.hash(pin, 12), updatedAt: now() } });
    return { updated: true };
  });

  app.post('/admin/stories/:id/sections', async (request) => {
    const story = await findStory((request.params as { id: string }).id);
    const input = createSectionSchema.parse(request.body);
    const order = await getDb().collection<DbSection>('sections').countDocuments({ storyId: story._id });
    const section: DbSection = { _id: randomUUID(), storyId: story._id, title: input.title, subtitle: input.subtitle, order, createdAt: now(), updatedAt: now() };
    await getDb().collection<DbSection>('sections').insertOne(section);
    await touchStory(story._id);
    return toSection(section);
  });
  app.patch('/admin/sections/:id', async (request) => {
    const section = await findSection((request.params as { id: string }).id);
    const input = updateSectionSchema.parse(request.body);
    await getDb().collection<DbSection>('sections').updateOne({ _id: section._id }, { $set: { ...input, updatedAt: now() } });
    await touchStory(section.storyId);
    return toSection(await findSection(section._id));
  });
  app.delete('/admin/sections/:id', async (request) => {
    const section = await findSection((request.params as { id: string }).id);
    await getDb().collection<DbChapter>('chapters').updateMany(
      { storyId: section.storyId, sectionId: section._id },
      { $set: { sectionId: null, updatedAt: now() } }
    );
    await getDb().collection<DbSection>('sections').deleteOne({ _id: section._id });
    await normalizeSectionOrder(section.storyId);
    await touchStory(section.storyId);
    return { deleted: true };
  });
  app.post('/admin/stories/:id/sections/reorder', async (request) => {
    const story = await findStory((request.params as { id: string }).id);
    const { ids } = reorderSchema.parse(request.body);
    const current = await getDb().collection<DbSection>('sections').find({ storyId: story._id }).toArray();
    if (current.length !== ids.length || !ids.every((id) => current.some((section) => section._id === id))) throw failure('INVALID_SECTION_ORDER', 400);
    await getDb().collection<DbSection>('sections').bulkWrite(ids.map((_id, order) => ({ updateOne: { filter: { _id }, update: { $set: { order, updatedAt: now() } } } })));
    await reorderChapterBlocksForSections(story._id, ids);
    await touchStory(story._id);
    return { reordered: true };
  });

  app.post('/admin/stories/:id/chapters', async (request) => {
    const story = await findStory((request.params as { id: string }).id);
    const input = createChapterSchema.parse(request.body);
    await assertSectionInStory(input.sectionId, story._id);
    const existing = await getDb().collection<DbChapter>('chapters').find({ storyId: story._id }).sort({ order: 1 }).toArray();
    let order = existing.length;
    if (input.sectionId) {
      const sectionChapters = existing.filter((chapter) => chapter.sectionId === input.sectionId);
      if (sectionChapters.length) {
        order = Math.max(...sectionChapters.map((chapter) => chapter.order)) + 1;
        await getDb().collection<DbChapter>('chapters').updateMany(
          { storyId: story._id, order: { $gte: order } },
          { $inc: { order: 1 }, $set: { updatedAt: now() } }
        );
      }
    }
    const chapter: DbChapter = {
      _id: randomUUID(),
      storyId: story._id,
      title: input.title,
      subtitle: input.subtitle,
      sectionId: input.sectionId,
      order,
      createdAt: now(),
      updatedAt: now()
    };
    await getDb().collection<DbChapter>('chapters').insertOne(chapter);
    await touchStory(story._id);
    return toChapter(chapter);
  });
  app.patch('/admin/chapters/:id', async (request) => {
    const chapter = await findChapter((request.params as { id: string }).id);
    const input = updateChapterSchema.parse(request.body);
    if (input.sectionId !== undefined) await assertSectionInStory(input.sectionId, chapter.storyId);
    await getDb().collection<DbChapter>('chapters').updateOne({ _id: chapter._id }, { $set: { ...input, updatedAt: now() } });
    await touchStory(chapter.storyId);
    return toChapter((await findChapter(chapter._id)));
  });
  app.delete('/admin/chapters/:id', async (request) => {
    const chapter = await findChapter((request.params as { id: string }).id);
    const deletedSceneCount = await getDb().collection<DbScene>('scenes').countDocuments({ chapterId: chapter._id });
    await getDb().collection<DbChapter>('chapters').deleteOne({ _id: chapter._id });
    await getDb().collection<DbScene>('scenes').deleteMany({ chapterId: chapter._id });
    await normalizeChapterOrder(chapter.storyId);
    await touchStory(chapter.storyId);
    return { deleted: true, deletedSceneCount };
  });
  app.post('/admin/stories/:id/chapters/reorder', async (request) => {
    const story = await findStory((request.params as { id: string }).id);
    const { ids } = reorderSchema.parse(request.body);
    const current = await getDb().collection<DbChapter>('chapters').find({ storyId: story._id }).toArray();
    if (current.length !== ids.length || !ids.every((id) => current.some((chapter) => chapter._id === id))) throw failure('INVALID_CHAPTER_ORDER', 400);
    await getDb().collection<DbChapter>('chapters').bulkWrite(ids.map((_id, order) => ({ updateOne: { filter: { _id }, update: { $set: { order, updatedAt: now() } } } })));
    await touchStory(story._id);
    return { reordered: true };
  });

  app.post('/admin/stories/:id/scenes', async (request) => {
    const story = await findStory((request.params as { id: string }).id);
    const input = createSceneSchema.parse(request.body);
    const chapter = await getDb().collection<DbChapter>('chapters').findOne({ _id: input.chapterId, storyId: story._id });
    if (!chapter) throw failure('CHAPTER_NOT_FOUND', 404);
    const scene: DbScene = {
      _id: randomUUID(),
      chapterId: chapter._id,
      order: await getDb().collection<DbScene>('scenes').countDocuments({ chapterId: chapter._id }),
      layout: input.layout,
      collageFormat: input.collageFormat ?? (input.layout === 'photo-collage' ? DEFAULT_COLLAGE_FORMAT : undefined),
      blocks: [],
      durationMs: input.durationMs ?? story.defaultSceneDurationMs,
      isHidden: false,
      createdAt: now(),
      updatedAt: now()
    };
    await getDb().collection<DbScene>('scenes').insertOne(scene);
    await touchStory(story._id);
    return toScene(scene);
  });
  app.patch('/admin/scenes/:id', async (request) => {
    const scene = await findScene((request.params as { id: string }).id);
    const chapter = await findChapter(scene.chapterId);
    const input = updateSceneSchema.parse(request.body);
    await getDb().collection<DbScene>('scenes').updateOne({ _id: scene._id }, { $set: { ...input, updatedAt: now() } });
    await touchStory(chapter.storyId);
    return toScene(await findScene(scene._id));
  });
  app.delete('/admin/scenes/:id', async (request) => {
    const scene = await findScene((request.params as { id: string }).id);
    const chapter = await findChapter(scene.chapterId);
    await getDb().collection<DbScene>('scenes').deleteOne({ _id: scene._id });
    await normalizeSceneOrder(scene.chapterId);
    await touchStory(chapter.storyId);
    return { deleted: true };
  });
  app.post('/admin/scenes/:id/duplicate', async (request) => {
    const source = await findScene((request.params as { id: string }).id);
    const chapter = await findChapter(source.chapterId);
    await getDb().collection<DbScene>('scenes').updateMany({ chapterId: source.chapterId, order: { $gt: source.order } }, { $inc: { order: 1 } });
    const scene: DbScene = { ...source, _id: randomUUID(), order: source.order + 1, createdAt: now(), updatedAt: now() };
    await getDb().collection<DbScene>('scenes').insertOne(scene);
    await touchStory(chapter.storyId);
    return toScene(scene);
  });
  app.post('/admin/chapters/:id/scenes/reorder', async (request) => {
    const chapter = await findChapter((request.params as { id: string }).id);
    const { ids } = reorderSchema.parse(request.body);
    const current = await getDb().collection<DbScene>('scenes').find({ chapterId: chapter._id }).toArray();
    if (current.length !== ids.length || !ids.every((id) => current.some((scene) => scene._id === id))) throw failure('INVALID_SCENE_ORDER', 400);
    await getDb().collection<DbScene>('scenes').bulkWrite(ids.map((_id, order) => ({ updateOne: { filter: { _id }, update: { $set: { order, updatedAt: now() } } } })));
    await touchStory(chapter.storyId);
    return { reordered: true };
  });

  app.post('/admin/media', async (request, reply) => {
    const part = await request.file();
    if (!part) return reply.code(400).send({ code: 'MEDIA_REQUIRED' });
    const storyId = (part.fields.storyId as { value?: unknown } | undefined)?.value as string | undefined;
    const sceneId = (part.fields.sceneId as { value?: unknown } | undefined)?.value as string | undefined;
    if (!storyId) return reply.code(400).send({ code: 'STORY_REQUIRED' });
    await findStory(storyId);
    if (sceneId) {
      const scene = await findScene(sceneId);
      const chapter = await findChapter(scene.chapterId);
      if (chapter.storyId !== storyId) throw failure('SCENE_STORY_MISMATCH', 400);
    }
    const buffer = await part.toBuffer();
    const generated = isVideoMime(part.mimetype)
      ? await storeVideoAsset(buffer, part.mimetype, part.filename)
      : await createImageVariants(buffer, part.mimetype, part.filename);
    if (!sceneId && generated.kind === 'video') return reply.code(400).send({ code: 'STORY_COVER_IMAGE_REQUIRED' });
    const media: DbMedia = {
      _id: generated.id,
      storyId,
      sceneId: sceneId ?? null,
      kind: generated.kind,
      originalFilename: generated.originalFilename,
      mimeType: part.mimetype,
      width: generated.width,
      height: generated.height,
      originalPath: generated.originalPath,
      variants: generated.variants,
      createdAt: now(),
      deletedAt: null
    };
    await getDb().collection<DbMedia>('media_assets').insertOne(media);
    return toMedia(media);
  });
  app.post('/admin/media/move', async (request, reply) => {
    const input = moveMediaSchema.parse(request.body);
    const targetScene = await findScene(input.targetSceneId);
    const targetChapter = await findChapter(targetScene.chapterId);
    const story = await findStory(targetChapter.storyId);
    const mediaIds = [...new Set(input.mediaIds)];
    const assets = await getDb().collection<DbMedia>('media_assets').find({ _id: { $in: mediaIds } }).toArray();
    if (assets.length !== mediaIds.length) return reply.code(404).send({ code: 'MEDIA_NOT_FOUND' });
    if (assets.some((asset) => asset.deletedAt)) return reply.code(400).send({ code: 'MEDIA_DELETED' });
    if (assets.some((asset) => asset.storyId !== story._id)) return reply.code(400).send({ code: 'MEDIA_STORY_MISMATCH' });
    const coverId = story.coverImage?.mediaId;
    if (coverId && mediaIds.includes(coverId)) return reply.code(400).send({ code: 'STORY_COVER_NOT_MOVABLE' });
    if (assets.some((asset) => asset.sceneId == null)) return reply.code(400).send({ code: 'MEDIA_SCENE_REQUIRED' });

    const chapters = await getDb().collection<DbChapter>('chapters').find({ storyId: story._id }, { projection: { _id: 1 } }).toArray();
    const chapterIds = chapters.map((chapter) => chapter._id);
    if (chapterIds.length) {
      await getDb().collection<DbScene>('scenes').updateMany(
        { chapterId: { $in: chapterIds } },
        { $pull: { blocks: { mediaId: { $in: mediaIds } } } }
      );
    }
    await getDb().collection<DbMedia>('media_assets').updateMany(
      { _id: { $in: mediaIds }, storyId: story._id },
      { $set: { sceneId: targetScene._id } }
    );
    await touchStory(story._id);
    const moved = await getDb().collection<DbMedia>('media_assets').find({ _id: { $in: mediaIds } }).toArray();
    return { moved: mediaIds, targetSceneId: targetScene._id, media: moved.map(toMedia) };
  });
  app.delete('/admin/media/:id', async (request) => {
    const media = await getDb().collection<DbMedia>('media_assets').findOne({ _id: (request.params as { id: string }).id });
    if (!media) throw failure('MEDIA_NOT_FOUND', 404);
    const [publication, chapters, story] = await Promise.all([
      getDb().collection<DbPublication>('story_publications').findOne({ storyId: media.storyId, mediaIds: media._id }),
      getDb().collection<DbChapter>('chapters').find({ storyId: media.storyId }, { projection: { _id: 1 } }).toArray(),
      getDb().collection<DbStory>('stories').findOne({ _id: media.storyId })
    ]);
    const chapterIds = chapters.map((chapter) => chapter._id);
    const removedFromScenes = chapterIds.length
      ? (await getDb().collection<DbScene>('scenes').updateMany({ chapterId: { $in: chapterIds } }, { $pull: { blocks: { mediaId: media._id } } })).modifiedCount
      : 0;
    if (story?.coverImage?.mediaId === media._id) {
      await getDb().collection<DbStory>('stories').updateOne({ _id: media.storyId }, { $set: { coverImage: null } });
    }
    await touchStory(media.storyId);
    if (publication) {
      await getDb().collection<DbMedia>('media_assets').updateOne({ _id: media._id }, { $set: { deletedAt: now() } });
      return { deleted: true, preservedForPublication: true, removedFromScenes };
    }
    await getDb().collection<DbMedia>('media_assets').deleteOne({ _id: media._id });
    await removeMediaFiles(media);
    return { deleted: true, preservedForPublication: false, removedFromScenes };
  });

  app.get('/admin/stories/:id/preview', async (request) => {
    const story = await findStory((request.params as { id: string }).id);
    await backfillTravelToSections(story._id);
    const draft = await composePublication(story);
    return { playback: draft.playback, issues: draft.issues };
  });
  app.post('/admin/stories/:id/publish', async (request, reply) => {
    const story = await findStory((request.params as { id: string }).id);
    await backfillTravelToSections(story._id);
    const draft = await composePublication(story);
    if (draft.issues.length) return reply.code(422).send({ code: 'PUBLISH_VALIDATION_FAILED', issues: draft.issues });
    const previous = await getDb().collection<DbPublication>('story_publications').findOne({ storyId: story._id }, { sort: { version: -1 } });
    if (previous && contentDigest(previous.playback as PlaybackStory) === draft.contentHash) return { version: previous.version, publishedAt: previous.createdAt.toISOString(), unchanged: true };
    const version = (previous?.version ?? 0) + 1;
    const createdAt = now();
    const publication: DbPublication = {
      _id: randomUUID(),
      storyId: story._id,
      version,
      mediaIds: draft.mediaIds,
      contentHash: draft.contentHash,
      createdAt,
      playback: { ...draft.playback, version, publishedAt: createdAt.toISOString() }
    };
    await getDb().collection<DbPublication>('story_publications').insertOne(publication);
    await getDb().collection<DbStory>('stories').updateOne({ _id: story._id }, { $set: { status: 'published', publishedAt: createdAt } });
    return { version, publishedAt: createdAt.toISOString(), unchanged: false };
  });
}

import type { DbChapter, DbMedia, DbScene, DbStory } from '../db/models.js';

export const toStory = (value: DbStory) => ({
  id: value._id, slug: value.slug, title: value.title, subtitle: value.subtitle, dedication: value.dedication ?? '', status: value.status,
  defaultSceneDurationMs: value.defaultSceneDurationMs, createdAt: value.createdAt.toISOString(),
  updatedAt: value.updatedAt.toISOString(), publishedAt: value.publishedAt?.toISOString() ?? null
});
export const toChapter = (value: DbChapter) => ({
  id: value._id, storyId: value.storyId, title: value.title, subtitle: value.subtitle, order: value.order,
  createdAt: value.createdAt.toISOString(), updatedAt: value.updatedAt.toISOString()
});
export const toScene = (value: DbScene) => ({
  id: value._id, chapterId: value.chapterId, order: value.order, layout: value.layout, blocks: value.blocks,
  durationMs: value.durationMs, isHidden: value.isHidden, createdAt: value.createdAt.toISOString(), updatedAt: value.updatedAt.toISOString()
});
export const toMedia = (value: DbMedia) => ({
  id: value._id, sceneId: value.sceneId ?? null, originalFilename: value.originalFilename, mimeType: value.mimeType,
  width: value.width, height: value.height, createdAt: value.createdAt.toISOString()
});

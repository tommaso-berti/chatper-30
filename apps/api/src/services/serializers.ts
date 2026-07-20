import { DEFAULT_COLLAGE_FORMAT } from '@capitolo30/shared';
import type { DbChapter, DbMedia, DbScene, DbSection, DbStory } from '../db/models.js';

export const toStory = (value: DbStory) => ({
  id: value._id, slug: value.slug, title: value.title, subtitle: value.subtitle, dedication: value.dedication ?? '',
  coverImage: value.coverImage ?? null, status: value.status,
  defaultSceneDurationMs: value.defaultSceneDurationMs, createdAt: value.createdAt.toISOString(),
  updatedAt: value.updatedAt.toISOString(), publishedAt: value.publishedAt?.toISOString() ?? null
});
export const toSection = (value: DbSection) => ({
  id: value._id,
  storyId: value.storyId,
  title: value.title,
  subtitle: value.subtitle ?? '',
  order: value.order,
  createdAt: value.createdAt.toISOString(),
  updatedAt: value.updatedAt.toISOString()
});
export const toChapter = (value: DbChapter) => ({
  id: value._id,
  storyId: value.storyId,
  title: value.title,
  subtitle: value.subtitle,
  sectionId: value.sectionId ?? null,
  order: value.order,
  createdAt: value.createdAt.toISOString(),
  updatedAt: value.updatedAt.toISOString()
});
export const toScene = (value: DbScene) => ({
  id: value._id, chapterId: value.chapterId, order: value.order, layout: value.layout,
  collageFormat: value.collageFormat ?? DEFAULT_COLLAGE_FORMAT, blocks: value.blocks,
  durationMs: value.durationMs, isHidden: value.isHidden, createdAt: value.createdAt.toISOString(), updatedAt: value.updatedAt.toISOString()
});
export const toMedia = (value: DbMedia) => ({
  id: value._id,
  sceneId: value.sceneId ?? null,
  kind: value.kind ?? (value.mimeType.startsWith('video/') ? 'video' as const : 'image' as const),
  originalFilename: value.originalFilename,
  mimeType: value.mimeType,
  width: value.width,
  height: value.height,
  createdAt: value.createdAt.toISOString()
});

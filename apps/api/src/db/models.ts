import type { CollageFormat, ContentBlock, MediaKind, PlaybackStory, SceneLayout, StoryCoverImage } from '@capitolo30/shared';

export type DbStory = {
  _id: string;
  slug: string;
  title: string;
  subtitle: string;
  dedication: string;
  coverImage?: StoryCoverImage | null;
  status: 'draft' | 'published';
  defaultSceneDurationMs: number;
  pinHash: string;
  createdAt: Date;
  updatedAt: Date;
  publishedAt: Date | null;
};
/** Legacy travel field kept only for draft backfill reads; cleared after migration. */
export type DbLegacyTravel = { year: number; place?: string | null };
export type DbSection = {
  _id: string;
  storyId: string;
  title: string;
  subtitle: string;
  order: number;
  createdAt: Date;
  updatedAt: Date;
};
export type DbChapter = {
  _id: string;
  storyId: string;
  title: string;
  subtitle: string;
  sectionId?: string | null;
  /** @deprecated Cleared by travel→sections backfill. */
  travel?: DbLegacyTravel | null;
  order: number;
  createdAt: Date;
  updatedAt: Date;
};
export type DbScene = {
  _id: string;
  chapterId: string;
  order: number;
  layout: SceneLayout;
  collageFormat?: CollageFormat;
  blocks: ContentBlock[];
  durationMs: number;
  isHidden: boolean;
  createdAt: Date;
  updatedAt: Date;
};
export type DbMedia = {
  _id: string;
  storyId: string;
  sceneId: string | null;
  kind?: MediaKind;
  originalFilename: string;
  mimeType: string;
  width: number;
  height: number;
  originalPath: string;
  variants?: Record<'thumbnail' | 'medium' | 'large', string>;
  createdAt: Date;
  deletedAt: Date | null;
};
export type DbPublication = {
  _id: string;
  storyId: string;
  version: number;
  playback: PlaybackStory;
  mediaIds: string[];
  contentHash: string;
  createdAt: Date;
};
export type DbUser = { _id: string; auth0UserId?: string; email: string; name: string; role: 'owner'; createdAt: Date; updatedAt: Date };

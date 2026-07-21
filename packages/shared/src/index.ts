import { z } from 'zod';

export const storyStatusSchema = z.enum(['draft', 'published']);
export const sceneLayoutSchema = z.enum(['cover', 'fullscreen-image', 'fullscreen-video', 'image-caption', 'split-images', 'split-videos', 'photo-collage', 'text-letter']);
export const collageFormatSchema = z.enum(['2x2', '2x3', '3x2', '3x3', '4x2', '5x5']);
export const mediaVariantSchema = z.enum(['thumbnail', 'medium', 'large']);
export const mediaKindSchema = z.enum(['image', 'video']);
export const MAX_SCENE_BLOCKS = 28;
export const COLLAGE_MAX_TEXT_BLOCKS = 3;
export const MIN_SCENE_DURATION_MS = 3000;
export const MAX_SCENE_DURATION_MS = 300000;
export const DEFAULT_COLLAGE_FORMAT = '3x3' as const satisfies z.infer<typeof collageFormatSchema>;
export const COLLAGE_FORMAT_OPTIONS = [
  { value: '2x2', label: '2×2 · fino a 4 foto', columns: 2, rows: 2 },
  { value: '2x3', label: '2×3 · fino a 6 foto', columns: 2, rows: 3 },
  { value: '3x2', label: '3×2 · fino a 6 foto', columns: 3, rows: 2 },
  { value: '3x3', label: '3×3 · fino a 9 foto', columns: 3, rows: 3 },
  { value: '4x2', label: '4×2 · fino a 8 foto', columns: 4, rows: 2 },
  { value: '5x5', label: '5×5 · fino a 25 foto', columns: 5, rows: 5 }
] as const;

export const imageBlockSchema = z.object({
  id: z.string(),
  type: z.literal('image'),
  mediaId: z.string(),
  alt: z.string().max(240).default(''),
  focalPoint: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).default({ x: 0.5, y: 0.5 })
});
export const videoBlockSchema = z.object({
  id: z.string(),
  type: z.literal('video'),
  mediaId: z.string(),
  alt: z.string().max(240).default('')
});
export const textBlockSchema = z.object({
  id: z.string(),
  type: z.literal('text'),
  title: z.string().max(120).optional(),
  body: z.string().max(2400),
  placement: z.enum(['top-left', 'top-right', 'bottom-left', 'bottom-right', 'center']).default('bottom-left')
});
export const contentBlockSchema = z.discriminatedUnion('type', [imageBlockSchema, videoBlockSchema, textBlockSchema]);

export const sceneSchema = z.object({
  id: z.string(),
  chapterId: z.string(),
  order: z.number().int().nonnegative(),
  layout: sceneLayoutSchema,
  collageFormat: collageFormatSchema.default(DEFAULT_COLLAGE_FORMAT),
  blocks: z.array(contentBlockSchema).max(MAX_SCENE_BLOCKS),
  durationMs: z.number().int().min(MIN_SCENE_DURATION_MS).max(MAX_SCENE_DURATION_MS).default(10000),
  isHidden: z.boolean().default(false),
  createdAt: z.string(),
  updatedAt: z.string()
});
export const sectionSchema = z.object({
  id: z.string(),
  storyId: z.string(),
  title: z.string().min(1).max(100),
  subtitle: z.string().max(400).default(''),
  order: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string()
});
export const chapterSchema = z.object({
  id: z.string(),
  storyId: z.string(),
  title: z.string().min(1).max(100),
  subtitle: z.string().max(400).default(''),
  sectionId: z.string().nullable().default(null),
  order: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string()
});
export const storyCoverImageSchema = z.object({
  mediaId: z.string().min(1),
  alt: z.string().max(240).default(''),
  focalPoint: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).default({ x: 0.5, y: 0.5 })
});
export const storySchema = z.object({
  id: z.string(),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1).max(100),
  subtitle: z.string().max(240).default(''),
  dedication: z.string().max(600).default(''),
  coverImage: storyCoverImageSchema.nullable().default(null),
  status: storyStatusSchema,
  defaultSceneDurationMs: z.number().int().min(MIN_SCENE_DURATION_MS).max(MAX_SCENE_DURATION_MS).default(10000),
  createdAt: z.string(),
  updatedAt: z.string(),
  publishedAt: z.string().nullable()
});
export const mediaAssetSchema = z.object({
  id: z.string(),
  sceneId: z.string().nullable(),
  kind: mediaKindSchema.default('image'),
  originalFilename: z.string(),
  mimeType: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  createdAt: z.string()
});

export const playbackStorySchema = z.object({
  version: z.number().int().positive(),
  story: storySchema.pick({ slug: true, title: true, subtitle: true, dedication: true, coverImage: true, defaultSceneDurationMs: true }),
  publishedAt: z.string().nullable().optional(),
  sections: z.array(sectionSchema.pick({ id: true, title: true, subtitle: true, order: true })).default([]),
  chapters: z.array(chapterSchema.pick({ id: true, title: true, subtitle: true, sectionId: true, order: true })),
  scenes: z.array(sceneSchema.pick({ id: true, chapterId: true, order: true, layout: true, collageFormat: true, blocks: true, durationMs: true }))
});

export const unlockRequestSchema = z.object({ storySlug: z.string().regex(/^[a-z0-9-]+$/), pin: z.string().regex(/^\d{6,12}$/) });
export const createSectionSchema = z.object({
  title: z.string().min(1).max(100),
  subtitle: z.string().max(400).default('')
});
export const updateSectionSchema = createSectionSchema.partial();
export const createChapterSchema = z.object({
  title: z.string().min(1).max(100),
  subtitle: z.string().max(400).default(''),
  sectionId: z.string().nullable().default(null)
});
export const updateChapterSchema = createChapterSchema.partial();
export const updateStorySchema = z.object({
  title: z.string().min(1).max(100).optional(),
  subtitle: z.string().max(240).optional(),
  dedication: z.string().max(600).optional(),
  coverImage: storyCoverImageSchema.nullable().optional(),
  defaultSceneDurationMs: z.number().int().min(MIN_SCENE_DURATION_MS).max(MAX_SCENE_DURATION_MS).optional()
}).strict();
export const updatePinSchema = z.object({ pin: z.string().regex(/^\d{6,12}$/) }).strict();
export const createSceneSchema = z.object({
  chapterId: z.string(),
  layout: sceneLayoutSchema,
  collageFormat: collageFormatSchema.optional(),
  durationMs: z.number().int().min(MIN_SCENE_DURATION_MS).max(MAX_SCENE_DURATION_MS).optional()
});
export const updateSceneSchema = z.object({
  layout: sceneLayoutSchema.optional(),
  collageFormat: collageFormatSchema.optional(),
  blocks: z.array(contentBlockSchema).max(MAX_SCENE_BLOCKS).optional(),
  durationMs: z.number().int().min(MIN_SCENE_DURATION_MS).max(MAX_SCENE_DURATION_MS).optional(),
  isHidden: z.boolean().optional()
});
export const reorderSchema = z.object({ ids: z.array(z.string()).min(1) });
export const moveMediaSchema = z.object({
  mediaIds: z.array(z.string()).min(1),
  targetSceneId: z.string()
});

export const publishIssueSchema = z.object({ sceneId: z.string().optional(), code: z.string(), message: z.string() });
export type PublishIssue = z.infer<typeof publishIssueSchema>;
export type Story = z.infer<typeof storySchema>;
export type StoryCoverImage = z.infer<typeof storyCoverImageSchema>;
export type Section = z.infer<typeof sectionSchema>;
export type Chapter = z.infer<typeof chapterSchema>;
export type Scene = z.infer<typeof sceneSchema>;
export type SceneLayout = z.infer<typeof sceneLayoutSchema>;
export type CollageFormat = z.infer<typeof collageFormatSchema>;
export type ContentBlock = z.infer<typeof contentBlockSchema>;
export type MediaAsset = z.infer<typeof mediaAssetSchema>;
export type MediaKind = z.infer<typeof mediaKindSchema>;
export type PlaybackStory = z.infer<typeof playbackStorySchema>;

type DraftScene = Pick<Scene, 'id' | 'layout' | 'blocks' | 'isHidden'> & { collageFormat?: CollageFormat };

export function collageGrid(format: CollageFormat = DEFAULT_COLLAGE_FORMAT) {
  const option = COLLAGE_FORMAT_OPTIONS.find((item) => item.value === format) ?? COLLAGE_FORMAT_OPTIONS[3];
  return { columns: option.columns, rows: option.rows };
}

export function collageSlotCount(format: CollageFormat = DEFAULT_COLLAGE_FORMAT) {
  const { columns, rows } = collageGrid(format);
  return columns * rows;
}

export function resolveCollageFormat(format?: CollageFormat | null): CollageFormat {
  return format ?? DEFAULT_COLLAGE_FORMAT;
}

export function maxBlocksForLayout(layout: SceneLayout, collageFormat?: CollageFormat): number {
  if (layout === 'photo-collage') {
    return Math.min(MAX_SCENE_BLOCKS, collageSlotCount(resolveCollageFormat(collageFormat)) + COLLAGE_MAX_TEXT_BLOCKS);
  }
  return 4;
}

function countLabel(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function sceneInventory(images: number, videos: number, texts: number) {
  const parts: string[] = [];
  if (images > 0) parts.push(countLabel(images, 'foto', 'foto'));
  if (videos > 0) parts.push(countLabel(videos, 'video', 'video'));
  if (texts > 0) parts.push(countLabel(texts, 'testo', 'testi'));
  return parts.length ? parts.join(', ') : 'nessun contenuto';
}

function exactMediaMessage(kind: 'foto' | 'video', expected: number, images: number, videos: number, texts: number) {
  const current = kind === 'foto' ? images : videos;
  const otherKind = kind === 'foto' ? 'video' : 'foto';
  const otherCount = kind === 'foto' ? videos : images;
  const now = sceneInventory(images, videos, texts);
  if (otherCount > 0) {
    return `Rimuovi ${countLabel(otherCount, otherKind, otherKind)}: questo layout accetta solo ${countLabel(expected, kind, kind)} (ora: ${now}).`;
  }
  if (current < expected) {
    const missing = expected - current;
    return current === 0
      ? `Aggiungi ${countLabel(expected, kind, kind)} (ora: ${now}).`
      : `Aggiungi ancora ${countLabel(missing, kind, kind)}: ne servono esattamente ${expected} (ora: ${now}).`;
  }
  return `Rimuovi ${countLabel(current - expected, kind, kind)} in più: ne serve${expected === 1 ? '' : 'ono'} esattamente ${expected} (ora: ${now}).`;
}

export function validateSceneForPublication(scene: DraftScene): PublishIssue[] {
  if (scene.isHidden) return [];
  const images = scene.blocks.filter((block) => block.type === 'image').length;
  const videos = scene.blocks.filter((block) => block.type === 'video').length;
  const texts = scene.blocks.filter((block) => block.type === 'text').length;
  const now = sceneInventory(images, videos, texts);
  const issue = (message: string): PublishIssue => ({ sceneId: scene.id, code: 'INVALID_SCENE_LAYOUT', message });
  if (scene.layout === 'cover' || scene.layout === 'fullscreen-image') {
    return images === 1 && videos === 0 ? [] : [issue(exactMediaMessage('foto', 1, images, videos, texts))];
  }
  if (scene.layout === 'fullscreen-video') {
    return videos === 1 && images === 0 ? [] : [issue(exactMediaMessage('video', 1, images, videos, texts))];
  }
  if (scene.layout === 'image-caption') {
    if (images === 1 && texts >= 1 && videos === 0) return [];
    if (videos > 0) return [issue(`Rimuovi i video: questo layout richiede 1 foto e almeno 1 testo (ora: ${now}).`)];
    if (images === 0) return [issue(`Aggiungi 1 foto e almeno 1 testo (ora: ${now}).`)];
    if (images !== 1) return [issue(`Serve esattamente 1 foto con almeno 1 testo (ora: ${now}).`)];
    return [issue(`Aggiungi almeno 1 testo oltre alla foto (ora: ${now}).`)];
  }
  if (scene.layout === 'split-images') {
    return images === 2 && videos === 0 ? [] : [issue(exactMediaMessage('foto', 2, images, videos, texts))];
  }
  if (scene.layout === 'split-videos') {
    return videos === 2 && images === 0 ? [] : [issue(exactMediaMessage('video', 2, images, videos, texts))];
  }
  if (scene.layout === 'photo-collage') {
    const format = resolveCollageFormat(scene.collageFormat);
    const slots = collageSlotCount(format);
    if (images >= 1 && images <= slots && texts <= COLLAGE_MAX_TEXT_BLOCKS && videos === 0) return [];
    if (videos > 0) return [issue(`Rimuovi i video: il collage ${format} accetta da 1 a ${slots} foto (ora: ${now}).`)];
    if (images === 0) return [issue(`Aggiungi almeno 1 foto al collage ${format} (ora: ${now}).`)];
    if (images > slots) return [issue(`Rimuovi ${countLabel(images - slots, 'foto', 'foto')}: il collage ${format} ne ammette al massimo ${slots} (ora: ${now}).`)];
    return [issue(`Il collage ammette al massimo ${COLLAGE_MAX_TEXT_BLOCKS} testi (ora: ${now}).`)];
  }
  if (images === 0 && videos === 0 && texts >= 1) return [];
  if (images > 0 || videos > 0) return [issue(`Rimuovi foto e video: la lettera accetta solo testo (ora: ${now}).`)];
  return [issue(`Aggiungi almeno 1 testo (ora: ${now}).`)];
}

export function validatePublication(scenes: DraftScene[], chapterCount = 0): PublishIssue[] {
  const visible = scenes.filter((scene) => !scene.isHidden);
  if (!visible.length && chapterCount <= 0) return [{ code: 'NO_VISIBLE_SCENES', message: 'Aggiungi almeno un capitolo o una scena visibile prima di pubblicare.' }];
  return visible.flatMap(validateSceneForPublication);
}

import { z } from 'zod';

export const storyStatusSchema = z.enum(['draft', 'published']);
export const sceneLayoutSchema = z.enum(['cover', 'fullscreen-image', 'image-caption', 'split-images', 'photo-collage', 'text-letter']);
export const mediaVariantSchema = z.enum(['thumbnail', 'medium', 'large']);
export const MAX_SCENE_BLOCKS = 9;

export const imageBlockSchema = z.object({
  id: z.string(),
  type: z.literal('image'),
  mediaId: z.string(),
  alt: z.string().max(240).default(''),
  focalPoint: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).default({ x: 0.5, y: 0.5 })
});
export const textBlockSchema = z.object({
  id: z.string(),
  type: z.literal('text'),
  title: z.string().max(120).optional(),
  body: z.string().max(2400),
  placement: z.enum(['top-left', 'top-right', 'bottom-left', 'bottom-right', 'center']).default('bottom-left')
});
export const contentBlockSchema = z.discriminatedUnion('type', [imageBlockSchema, textBlockSchema]);

export const sceneSchema = z.object({
  id: z.string(),
  chapterId: z.string(),
  order: z.number().int().nonnegative(),
  layout: sceneLayoutSchema,
  blocks: z.array(contentBlockSchema).max(MAX_SCENE_BLOCKS),
  durationMs: z.number().int().min(3000).max(60000).default(10000),
  isHidden: z.boolean().default(false),
  createdAt: z.string(),
  updatedAt: z.string()
});
export const chapterSchema = z.object({
  id: z.string(),
  storyId: z.string(),
  title: z.string().min(1).max(100),
  subtitle: z.string().max(180).default(''),
  order: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string()
});
export const storySchema = z.object({
  id: z.string(),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1).max(100),
  subtitle: z.string().max(240).default(''),
  dedication: z.string().max(600).default(''),
  status: storyStatusSchema,
  defaultSceneDurationMs: z.number().int().min(3000).max(60000).default(10000),
  createdAt: z.string(),
  updatedAt: z.string(),
  publishedAt: z.string().nullable()
});
export const mediaAssetSchema = z.object({
  id: z.string(),
  sceneId: z.string().nullable(),
  originalFilename: z.string(),
  mimeType: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  createdAt: z.string()
});

export const playbackStorySchema = z.object({
  version: z.number().int().positive(),
  story: storySchema.pick({ slug: true, title: true, subtitle: true, dedication: true, defaultSceneDurationMs: true }),
  publishedAt: z.string().nullable().optional(),
  chapters: z.array(chapterSchema.pick({ id: true, title: true, subtitle: true, order: true })),
  scenes: z.array(sceneSchema.pick({ id: true, chapterId: true, order: true, layout: true, blocks: true, durationMs: true }))
});

export const unlockRequestSchema = z.object({ storySlug: z.string().regex(/^[a-z0-9-]+$/), pin: z.string().regex(/^\d{6,12}$/) });
export const createChapterSchema = z.object({ title: z.string().min(1).max(100), subtitle: z.string().max(180).default('') });
export const updateChapterSchema = createChapterSchema.partial();
export const updateStorySchema = z.object({
  title: z.string().min(1).max(100).optional(),
  subtitle: z.string().max(240).optional(),
  dedication: z.string().max(600).optional(),
  defaultSceneDurationMs: z.number().int().min(3000).max(60000).optional()
}).strict();
export const updatePinSchema = z.object({ pin: z.string().regex(/^\d{6,12}$/) }).strict();
export const createSceneSchema = z.object({ chapterId: z.string(), layout: sceneLayoutSchema, durationMs: z.number().int().min(3000).max(60000).optional() });
export const updateSceneSchema = z.object({ layout: sceneLayoutSchema.optional(), blocks: z.array(contentBlockSchema).max(MAX_SCENE_BLOCKS).optional(), durationMs: z.number().int().min(3000).max(60000).optional(), isHidden: z.boolean().optional() });
export const reorderSchema = z.object({ ids: z.array(z.string()).min(1) });

export const publishIssueSchema = z.object({ sceneId: z.string().optional(), code: z.string(), message: z.string() });
export type PublishIssue = z.infer<typeof publishIssueSchema>;

type DraftScene = Pick<Scene, 'id' | 'layout' | 'blocks' | 'isHidden'>;

export function maxBlocksForLayout(layout: SceneLayout): number {
  return layout === 'photo-collage' ? 9 : 4;
}

export function validateSceneForPublication(scene: DraftScene): PublishIssue[] {
  if (scene.isHidden) return [];
  const images = scene.blocks.filter((block) => block.type === 'image').length;
  const texts = scene.blocks.filter((block) => block.type === 'text').length;
  const issue = (message: string): PublishIssue => ({ sceneId: scene.id, code: 'INVALID_SCENE_LAYOUT', message });
  if (scene.layout === 'cover' || scene.layout === 'fullscreen-image') return images === 1 ? [] : [issue('richiede esattamente una foto')];
  if (scene.layout === 'image-caption') return images === 1 && texts >= 1 ? [] : [issue('richiede una foto e almeno un testo')];
  if (scene.layout === 'split-images') return images === 2 ? [] : [issue('richiede esattamente due foto')];
  if (scene.layout === 'photo-collage') return images === 9 && texts === 0 ? [] : [issue('richiede esattamente nove foto')];
  return images === 0 && texts >= 1 ? [] : [issue('richiede almeno un testo e nessuna foto')];
}

export function validatePublication(scenes: DraftScene[]): PublishIssue[] {
  const visible = scenes.filter((scene) => !scene.isHidden);
  if (!visible.length) return [{ code: 'NO_VISIBLE_SCENES', message: 'Aggiungi almeno una scena visibile prima di pubblicare.' }];
  return visible.flatMap(validateSceneForPublication);
}

export type Story = z.infer<typeof storySchema>;
export type Chapter = z.infer<typeof chapterSchema>;
export type Scene = z.infer<typeof sceneSchema>;
export type SceneLayout = z.infer<typeof sceneLayoutSchema>;
export type ContentBlock = z.infer<typeof contentBlockSchema>;
export type MediaAsset = z.infer<typeof mediaAssetSchema>;
export type PlaybackStory = z.infer<typeof playbackStorySchema>;

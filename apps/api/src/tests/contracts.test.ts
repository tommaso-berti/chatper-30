import { describe, expect, it } from 'vitest';
import { contentBlockSchema, createChapterSchema, moveMediaSchema, playbackStorySchema, storyCoverImageSchema, unlockRequestSchema, updateChapterSchema, updateStorySchema, validatePublication } from '@capitolo30/shared';

describe('viewer and scene contracts', () => {
  it('accepts a valid six digit viewer PIN and story slug', () => {
    expect(unlockRequestSchema.parse({ storySlug: 'capitolo-30', pin: '123456' })).toEqual({ storySlug: 'capitolo-30', pin: '123456' });
  });

  it('rejects PINs that are too short', () => {
    expect(() => unlockRequestSchema.parse({ storySlug: 'capitolo-30', pin: '12345' })).toThrow();
  });

  it('keeps image focal points inside the normalized viewport', () => {
    expect(() => contentBlockSchema.parse({ id: 'image-1', type: 'image', mediaId: 'media-1', alt: '', focalPoint: { x: 1.1, y: 0.5 } })).toThrow();
  });

  it('accepts a story cover image and allows clearing it', () => {
    expect(storyCoverImageSchema.parse({ mediaId: 'media-cover', alt: 'Regalo', focalPoint: { x: 0.4, y: 0.6 } })).toEqual({
      mediaId: 'media-cover',
      alt: 'Regalo',
      focalPoint: { x: 0.4, y: 0.6 }
    });
    expect(updateStorySchema.parse({ coverImage: null })).toEqual({ coverImage: null });
    expect(() => updateStorySchema.parse({ coverImage: { mediaId: '', alt: '' } })).toThrow();
  });

  it('accepts sectionId on chapters and defaults missing sectionId to null', () => {
    expect(createChapterSchema.parse({ title: 'Intro', subtitle: '' })).toEqual({ title: 'Intro', subtitle: '', sectionId: null });
    expect(createChapterSchema.parse({ title: 'Calabria', subtitle: '', sectionId: 'sec-2026' })).toEqual({
      title: 'Calabria',
      subtitle: '',
      sectionId: 'sec-2026'
    });
    expect(updateChapterSchema.parse({ sectionId: null })).toEqual({ sectionId: null });
    expect(updateChapterSchema.parse({ sectionId: 'sec-1' })).toEqual({ sectionId: 'sec-1' });
  });

  it('includes sections in playback and backfills defaults for legacy snapshots', () => {
    const playback = playbackStorySchema.parse({
      version: 1,
      story: { slug: 'capitolo-30', title: 'Capitolo 30', subtitle: '', dedication: '', coverImage: null, defaultSceneDurationMs: 10000 },
      chapters: [
        { id: 'ch-intro', title: 'Introduzione', subtitle: '', order: 0 },
        { id: 'ch-place', title: 'Calabria', subtitle: '', sectionId: 'sec-2026', order: 1 }
      ],
      scenes: []
    });
    expect(playback.sections).toEqual([]);
    expect(playback.chapters[0].sectionId).toBeNull();
    expect(playback.chapters[1].sectionId).toBe('sec-2026');

    const withSections = playbackStorySchema.parse({
      version: 1,
      story: { slug: 'capitolo-30', title: 'Capitolo 30', subtitle: '', dedication: '', coverImage: null, defaultSceneDurationMs: 10000 },
      sections: [{ id: 'sec-2026', title: '2026', subtitle: '', order: 0 }],
      chapters: [
        { id: 'ch-intro', title: 'Introduzione', subtitle: '', sectionId: null, order: 0 },
        { id: 'ch-place', title: 'Calabria', subtitle: '', sectionId: 'sec-2026', order: 1 }
      ],
      scenes: []
    });
    expect(withSections.sections).toEqual([{ id: 'sec-2026', title: '2026', subtitle: '', order: 0 }]);
  });

  it('requires useful blocks for every visible layout before publication', () => {
    expect(validatePublication([{ id: 'scene-1', isHidden: false, layout: 'split-images', blocks: [{ id: 'image-1', type: 'image', mediaId: 'media-1', alt: '', focalPoint: { x: .5, y: .5 } }] }])).toHaveLength(1);
    expect(validatePublication([{ id: 'scene-2', isHidden: false, layout: 'image-caption', blocks: [{ id: 'image-1', type: 'image', mediaId: 'media-1', alt: '', focalPoint: { x: .5, y: .5 } }, { id: 'text-1', type: 'text', body: 'Ciao', placement: 'bottom-left' }] }])).toEqual([]);
    expect(validatePublication([{
      id: 'scene-split-caption',
      isHidden: false,
      layout: 'split-images',
      blocks: [
        { id: 'image-1', type: 'image', mediaId: 'media-1', alt: '', focalPoint: { x: .5, y: .5 } },
        { id: 'image-2', type: 'image', mediaId: 'media-2', alt: '', focalPoint: { x: .5, y: .5 } },
        { id: 'text-1', type: 'text', body: 'Due foto', placement: 'bottom-left' }
      ]
    }])).toEqual([]);
    expect(validatePublication([{
      id: 'scene-fullscreen-caption',
      isHidden: false,
      layout: 'fullscreen-image',
      blocks: [
        { id: 'image-1', type: 'image', mediaId: 'media-1', alt: '', focalPoint: { x: .5, y: .5 } },
        { id: 'text-1', type: 'text', body: 'Fullscreen', placement: 'bottom-left' }
      ]
    }])).toEqual([]);
    const collageBlocks = Array.from({ length: 25 }, (_, index) => ({ id: `image-${index}`, type: 'image' as const, mediaId: `media-${index}`, alt: '', focalPoint: { x: .5, y: .5 } }));
    expect(validatePublication([{ id: 'scene-3', isHidden: false, layout: 'photo-collage', blocks: [] }])).toHaveLength(1);
    expect(validatePublication([{ id: 'scene-partial', isHidden: false, layout: 'photo-collage', blocks: collageBlocks.slice(0, 5) }])).toEqual([]);
    expect(validatePublication([{ id: 'scene-4', isHidden: false, layout: 'photo-collage', blocks: collageBlocks.slice(0, 9) }])).toEqual([]);
    expect(validatePublication([{ id: 'scene-5', isHidden: false, layout: 'photo-collage', collageFormat: '2x2', blocks: collageBlocks.slice(0, 3) }])).toEqual([]);
    expect(validatePublication([{ id: 'scene-6', isHidden: false, layout: 'photo-collage', collageFormat: '3x2', blocks: collageBlocks.slice(0, 5) }])).toEqual([]);
    expect(validatePublication([{ id: 'scene-5x5', isHidden: false, layout: 'photo-collage', collageFormat: '5x5', blocks: collageBlocks }])).toEqual([]);
    expect(validatePublication([{ id: 'scene-5x5-short', isHidden: false, layout: 'photo-collage', collageFormat: '5x5', blocks: collageBlocks.slice(0, 7) }])).toEqual([]);
    expect(validatePublication([{ id: 'scene-collage-caption', isHidden: false, layout: 'photo-collage', collageFormat: '2x2', blocks: [...collageBlocks.slice(0, 3), { id: 'text-1', type: 'text', body: 'Ricordo', placement: 'bottom-left' }] }])).toEqual([]);
    expect(validatePublication([{ id: 'scene-cover-caption', isHidden: false, layout: 'cover', blocks: [{ id: 'image-1', type: 'image', mediaId: 'media-1', alt: '', focalPoint: { x: .5, y: .5 } }, { id: 'text-1', type: 'text', body: 'Copertina', placement: 'center' }] }])).toEqual([]);
    expect(validatePublication([{ id: 'scene-overfill', isHidden: false, layout: 'photo-collage', collageFormat: '2x2', blocks: collageBlocks.slice(0, 5) }])).toHaveLength(1);
    expect(validatePublication([{ id: 'scene-7', isHidden: false, layout: 'fullscreen-video', blocks: [] }])).toHaveLength(1);
    expect(validatePublication([{ id: 'scene-8', isHidden: false, layout: 'fullscreen-video', blocks: [{ id: 'video-1', type: 'video', mediaId: 'media-v1', alt: '' }] }])).toEqual([]);
    expect(validatePublication([{
      id: 'scene-video-caption',
      isHidden: false,
      layout: 'fullscreen-video',
      blocks: [
        { id: 'video-1', type: 'video', mediaId: 'media-v1', alt: '' },
        { id: 'text-1', type: 'text', body: 'Un ricordo in movimento', placement: 'bottom-left' }
      ]
    }])).toEqual([]);
    expect(validatePublication([{ id: 'scene-split-videos-short', isHidden: false, layout: 'split-videos', blocks: [{ id: 'video-1', type: 'video', mediaId: 'media-v1', alt: '' }] }])).toMatchObject([{
      code: 'INVALID_SCENE_LAYOUT',
      message: 'Aggiungi ancora 1 video: ne servono esattamente 2 (ora: 1 video).'
    }]);
    expect(validatePublication([{
      id: 'scene-split-videos',
      isHidden: false,
      layout: 'split-videos',
      blocks: [
        { id: 'video-1', type: 'video', mediaId: 'media-v1', alt: '' },
        { id: 'video-2', type: 'video', mediaId: 'media-v2', alt: '' },
        { id: 'text-1', type: 'text', body: 'Due video', placement: 'bottom-left' }
      ]
    }])).toEqual([]);
  });

  it('does not publish an empty visible draft', () => {
    expect(validatePublication([])).toMatchObject([{ code: 'NO_VISIBLE_SCENES' }]);
    expect(validatePublication([], 0)).toMatchObject([{ code: 'NO_VISIBLE_SCENES' }]);
    expect(validatePublication([], 1)).toEqual([]);
  });

  it('accepts a media move payload with one or more ids', () => {
    expect(moveMediaSchema.parse({ mediaIds: ['media-1'], targetSceneId: 'scene-2' })).toEqual({
      mediaIds: ['media-1'],
      targetSceneId: 'scene-2'
    });
    expect(moveMediaSchema.parse({ mediaIds: ['a', 'b'], targetSceneId: 'scene-9' }).mediaIds).toHaveLength(2);
    expect(() => moveMediaSchema.parse({ mediaIds: [], targetSceneId: 'scene-2' })).toThrow();
    expect(() => moveMediaSchema.parse({ mediaIds: ['media-1'] })).toThrow();
  });
});

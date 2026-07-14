import { describe, expect, it } from 'vitest';
import { contentBlockSchema, unlockRequestSchema } from '@capitolo30/shared';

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
});

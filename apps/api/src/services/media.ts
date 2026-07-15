import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { env } from '../config/env.js';

const allowed = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
export const mediaRoot = path.resolve(env.MEDIA_ROOT);

export async function createImageVariants(buffer: Buffer, mimetype: string, originalFilename: string) {
  if (!allowed.has(mimetype)) throw new Error('UNSUPPORTED_MEDIA_TYPE');
  const id = randomUUID();
  const originalDir = path.join(mediaRoot, 'originals');
  const webDir = path.join(mediaRoot, 'web');
  await Promise.all([mkdir(originalDir, { recursive: true }), mkdir(webDir, { recursive: true })]);
  const extension = mimetype === 'image/png' ? 'png' : mimetype === 'image/webp' ? 'webp' : mimetype.startsWith('image/hei') ? 'heic' : 'jpg';
  const originalPath = path.join(originalDir, `${id}.${extension}`);
  const files = { thumbnail: path.join(webDir, `${id}-480.webp`), medium: path.join(webDir, `${id}-1280.webp`), large: path.join(webDir, `${id}-1920.webp`) };
  try {
    await writeFile(originalPath, buffer);
    const input = sharp(buffer, { failOn: 'error' }).rotate();
    const metadata = await input.metadata();
    if (!metadata.width || !metadata.height) throw new Error('INVALID_IMAGE');
    await Promise.all([
      input.clone().resize({ width: 480, height: 480, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toFile(files.thumbnail),
      input.clone().resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true }).webp({ quality: 86 }).toFile(files.medium),
      input.clone().resize({ width: 1920, height: 1920, fit: 'inside', withoutEnlargement: true }).webp({ quality: 88 }).toFile(files.large)
    ]);
    return { id, originalFilename, originalPath, variants: files, width: metadata.width, height: metadata.height };
  } catch (error) {
    await Promise.all([rm(originalPath, { force: true }), ...Object.values(files).map((file) => rm(file, { force: true }))]);
    throw error;
  }
}

export async function removeImageFiles(media: { originalPath: string; variants: Record<'thumbnail' | 'medium' | 'large', string> }) {
  await Promise.all([rm(media.originalPath, { force: true }), ...Object.values(media.variants).map((file) => rm(file, { force: true }))]);
}

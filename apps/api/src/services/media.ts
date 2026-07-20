import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { env } from '../config/env.js';

const allowedImages = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
const allowedVideos = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
export const mediaRoot = path.resolve(env.MEDIA_ROOT);

export function isVideoMime(mimetype: string) {
  return allowedVideos.has(mimetype) || mimetype.startsWith('video/');
}

export async function createImageVariants(buffer: Buffer, mimetype: string, originalFilename: string) {
  if (!allowedImages.has(mimetype)) throw new Error('UNSUPPORTED_MEDIA_TYPE');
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
    if (metadata.width && metadata.height) {
      await Promise.all([
        input.clone().resize({ width: 480, height: 480, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toFile(files.thumbnail),
        input.clone().resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true }).webp({ quality: 86 }).toFile(files.medium),
        input.clone().resize({ width: 1920, height: 1920, fit: 'inside', withoutEnlargement: true }).webp({ quality: 88 }).toFile(files.large)
      ]);
      return { id, kind: 'image' as const, originalFilename, originalPath, variants: files, width: metadata.width, height: metadata.height };
    }
  } catch (error) {
    await Promise.all([rm(originalPath, { force: true }), ...Object.values(files).map((file) => rm(file, { force: true }))]);
    throw error;
  }
  await Promise.all([rm(originalPath, { force: true }), ...Object.values(files).map((file) => rm(file, { force: true }))]);
  throw new Error('INVALID_IMAGE');
}

export async function storeVideoAsset(buffer: Buffer, mimetype: string, originalFilename: string) {
  if (!allowedVideos.has(mimetype)) throw new Error('UNSUPPORTED_MEDIA_TYPE');
  const id = randomUUID();
  const originalDir = path.join(mediaRoot, 'originals');
  await mkdir(originalDir, { recursive: true });
  const extension = mimetype === 'video/webm' ? 'webm' : mimetype === 'video/quicktime' ? 'mov' : 'mp4';
  const originalPath = path.join(originalDir, `${id}.${extension}`);
  try {
    await writeFile(originalPath, buffer);
    return { id, kind: 'video' as const, originalFilename, originalPath, variants: undefined, width: 1920, height: 1080 };
  } catch (error) {
    await rm(originalPath, { force: true });
    throw error;
  }
}

export async function removeMediaFiles(media: { originalPath: string; variants?: Partial<Record<'thumbnail' | 'medium' | 'large', string>> | null }) {
  const variants = Object.values(media.variants ?? {}).filter(Boolean) as string[];
  await Promise.all([rm(media.originalPath, { force: true }), ...variants.map((file) => rm(file, { force: true }))]);
}

/** @deprecated Prefer removeMediaFiles */
export async function removeImageFiles(media: { originalPath: string; variants: Record<'thumbnail' | 'medium' | 'large', string> }) {
  await removeMediaFiles(media);
}

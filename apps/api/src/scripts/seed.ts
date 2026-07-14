import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { connectMongo, closeMongo, getDb } from '../db/mongo.js';
import { env } from '../config/env.js';
import type { DbStory } from '../db/models.js';

await connectMongo();
const stories = getDb().collection<DbStory>('stories');
const existing = await stories.findOne({ slug: 'capitolo-30' });
if (!existing) {
  const now = new Date();
  await stories.insertOne({ _id: randomUUID(), slug: 'capitolo-30', title: 'Capitolo 30', subtitle: 'La storia che ti ha portata fin qui', status: 'draft', defaultSceneDurationMs: 10000, pinHash: await bcrypt.hash(env.VIEWER_PIN, 12), createdAt: now, updatedAt: now, publishedAt: null });
  console.log('Created seed story: capitolo-30');
} else console.log('Seed story already exists');
await closeMongo();

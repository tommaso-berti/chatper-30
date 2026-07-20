import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { connectMongo, closeMongo, getDb } from '../db/mongo.js';
import { env } from '../config/env.js';
import type { DbChapter, DbScene, DbStory } from '../db/models.js';

function mockText(title: string, body: string, placement: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center' = 'bottom-left') {
  return { id: randomUUID(), type: 'text' as const, title, body, placement };
}

async function ensureMockDraft(storyId: string, defaultSceneDurationMs: number) {
  const chapters = getDb().collection<DbChapter>('chapters');
  const scenes = getDb().collection<DbScene>('scenes');
  const existingChapters = await chapters.find({ storyId }).sort({ order: 1 }).toArray();
  if (existingChapters.some((chapter) => chapter.subtitle === 'Creato automaticamente dallo seed mock')) {
    console.log('Mock draft already exists, leaving existing content untouched');
    return;
  }

  const now = new Date();
  const introChapterId = randomUUID();
  const lettersChapterId = randomUUID();
  const orderOffset = existingChapters.length;

  await chapters.insertMany([
    { _id: introChapterId, storyId, title: 'Bozza mock · Un primo sguardo', subtitle: 'Creato automaticamente dallo seed mock', order: orderOffset, createdAt: now, updatedAt: now },
    { _id: lettersChapterId, storyId, title: 'Bozza mock · Piccole cose', subtitle: 'Creato automaticamente dallo seed mock', order: orderOffset + 1, createdAt: now, updatedAt: now }
  ]);

  await scenes.insertMany([
    {
      _id: randomUUID(),
      chapterId: introChapterId,
      order: 0,
      layout: 'text-letter',
      blocks: [
        mockText('Capitolo 30', 'Questa è una bozza iniziale con dati mock.\n\nServe per capire subito il tono della pagina, i margini del testo e il ritmo tra una scena e l’altra.', 'center')
      ],
      durationMs: defaultSceneDurationMs,
      isHidden: false,
      createdAt: now,
      updatedAt: now
    },
    {
      _id: randomUUID(),
      chapterId: introChapterId,
      order: 1,
      layout: 'text-letter',
      blocks: [
        mockText('Come usarla', 'Puoi cambiare titoli, testi e durata scena direttamente dall’editor. Se vuoi provare le scene con foto, caricale dalla libreria media e cambia il layout.', 'bottom-left')
      ],
      durationMs: 12000,
      isHidden: false,
      createdAt: now,
      updatedAt: now
    },
    {
      _id: randomUUID(),
      chapterId: introChapterId,
      order: 2,
      layout: 'image-caption',
      blocks: [
        mockText('Segnaposto foto', 'Questa scena resta nascosta finché non aggiungi una foto. Ti mostra dove rifinire una bozza non ancora pronta.', 'bottom-right')
      ],
      durationMs: defaultSceneDurationMs,
      isHidden: true,
      createdAt: now,
      updatedAt: now
    },
    {
      _id: randomUUID(),
      chapterId: lettersChapterId,
      order: 0,
      layout: 'text-letter',
      blocks: [
        mockText('Mattina', 'Il caffè lasciato sul tavolo, la luce sul muro, il tempo che rallenta per un attimo. Qui puoi mettere un ricordo breve, quasi sussurrato.', 'top-left')
      ],
      durationMs: 9000,
      isHidden: false,
      createdAt: now,
      updatedAt: now
    },
    {
      _id: randomUUID(),
      chapterId: lettersChapterId,
      order: 1,
      layout: 'text-letter',
      blocks: [
        mockText('Sera', 'Un secondo esempio utile per vedere come reagisce il player con più scene nello stesso capitolo e con testi di lunghezza diversa.', 'bottom-right')
      ],
      durationMs: 11000,
      isHidden: false,
      createdAt: now,
      updatedAt: now
    }
  ]);

  console.log('Added mock draft chapters and scenes for: capitolo-30');
}

await connectMongo();
const stories = getDb().collection<DbStory>('stories');
const existing = await stories.findOne({ slug: 'capitolo-30' });
if (!existing) {
  const now = new Date();
  const story = { _id: randomUUID(), slug: 'capitolo-30', title: 'Capitolo 30', subtitle: 'La storia che ti ha portata fin qui', dedication: 'Per te, con tutto l’amore che queste pagine sanno tenere.', coverImage: null, status: 'draft' as const, defaultSceneDurationMs: 10000, pinHash: await bcrypt.hash(env.VIEWER_PIN, 12), createdAt: now, updatedAt: now, publishedAt: null };
  await stories.insertOne(story);
  await ensureMockDraft(story._id, story.defaultSceneDurationMs);
  console.log('Created seed story: capitolo-30');
} else if (!(await bcrypt.compare(env.VIEWER_PIN, existing.pinHash))) {
  await stories.updateOne({ _id: existing._id }, { $set: { pinHash: await bcrypt.hash(env.VIEWER_PIN, 12), updatedAt: new Date() } });
  await ensureMockDraft(existing._id, existing.defaultSceneDurationMs);
  console.log('Updated seed story PIN: capitolo-30');
} else {
  await ensureMockDraft(existing._id, existing.defaultSceneDurationMs);
  console.log('Seed story already exists');
}
await closeMongo();

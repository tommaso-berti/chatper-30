import { Db, MongoClient } from 'mongodb';
import { env } from '../config/env.js';

let client: MongoClient | null = null;
let db: Db | null = null;

export async function connectMongo() {
  if (db) return db;
  client = new MongoClient(env.MONGODB_URI);
  await client.connect();
  db = client.db(env.MONGODB_DB_NAME);
  await Promise.all([
    db.collection('stories').createIndex({ slug: 1 }, { unique: true }),
    db.collection('sections').createIndex({ storyId: 1, order: 1 }),
    db.collection('chapters').createIndex({ storyId: 1, order: 1 }),
    db.collection('chapters').createIndex({ storyId: 1, sectionId: 1 }),
    db.collection('scenes').createIndex({ chapterId: 1, order: 1 }),
    db.collection('media_assets').createIndex({ storyId: 1 }),
    db.collection('media_assets').createIndex({ storyId: 1, sceneId: 1 }),
    db.collection('story_publications').createIndex({ storyId: 1, version: -1 }, { unique: true })
  ]);
  return db;
}

export function getDb() {
  if (!db) throw new Error('MONGO_NOT_CONNECTED');
  return db;
}

export function getMongoClient() {
  if (!client) throw new Error('MONGO_NOT_CONNECTED');
  return client;
}

export async function closeMongo() {
  await client?.close();
  client = null;
  db = null;
}

import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1),
  MONGODB_DB_NAME: z.string().min(1),
  SESSION_SECRET: z.string().min(32),
  FRONTEND_ORIGIN: z.string().url(),
  AUTH_MODE: z.enum(['demo', 'auth0']).default('demo'),
  AUTH_ACCESS_POLICY: z.literal('owner_only').default('owner_only'),
  DEMO_OWNER_EMAIL: z.string().email().default('owner@example.com'),
  DEMO_OWNER_NAME: z.string().min(1).default('Owner'),
  AUTH0_DOMAIN: z.string().min(1).default('tenant.eu.auth0.com'),
  AUTH0_CLIENT_ID: z.string().min(1).default('dev-client-id'),
  AUTH0_CLIENT_SECRET: z.string().min(1).default('dev-client-secret'),
  AUTH0_CALLBACK_URL: z.string().url().default('http://localhost:4000/api/v1/auth/callback'),
  AUTH0_LOGOUT_RETURN_URL: z.string().url().default('http://localhost:5173/admin'),
  OWNER_EMAILS: z.string().default(''),
  VIEWER_PIN: z.string().regex(/^\d{6,12}$/).default('123456'),
  MEDIA_ROOT: z.string().min(1).default('../../local-storage/chapter30/storage/media')
});

export const env = schema.parse(process.env);

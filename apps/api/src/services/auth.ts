import { createRemoteJWKSet, jwtVerify } from 'jose';
import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';

const domain = () => `https://${env.AUTH0_DOMAIN.replace(/^https?:\/\//, '').replace(/\/$/, '')}`;
const owners = () => new Set(env.OWNER_EMAILS.split(',').map((item) => item.trim().toLowerCase()).filter(Boolean));

export function isOwner(email: string) { return owners().has(email.toLowerCase()); }

export function createAuth0Login() {
  const state = randomUUID();
  const nonce = randomUUID();
  const params = new URLSearchParams({
    response_type: 'code', client_id: env.AUTH0_CLIENT_ID, redirect_uri: env.AUTH0_CALLBACK_URL,
    scope: 'openid profile email', state, nonce, prompt: 'login'
  });
  return { state, nonce, url: `${domain()}/authorize?${params}` };
}

export async function completeAuth0Login(code: string, nonce: string) {
  const tokenResponse = await fetch(`${domain()}/oauth/token`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ grant_type: 'authorization_code', client_id: env.AUTH0_CLIENT_ID, client_secret: env.AUTH0_CLIENT_SECRET, code, redirect_uri: env.AUTH0_CALLBACK_URL })
  });
  if (!tokenResponse.ok) throw new Error('AUTH0_TOKEN_EXCHANGE_FAILED');
  const token = await tokenResponse.json() as { id_token?: string; access_token?: string };
  if (!token.id_token || !token.access_token) throw new Error('AUTH0_TOKEN_PAYLOAD_INVALID');
  const { payload } = await jwtVerify(token.id_token, createRemoteJWKSet(new URL(`${domain()}/.well-known/jwks.json`)), { audience: env.AUTH0_CLIENT_ID, issuer: `${domain()}/` });
  if (payload.nonce !== nonce) throw new Error('AUTH0_NONCE_MISMATCH');
  const profileResponse = await fetch(`${domain()}/userinfo`, { headers: { authorization: `Bearer ${token.access_token}` } });
  if (!profileResponse.ok) throw new Error('AUTH0_PROFILE_FAILED');
  const profile = await profileResponse.json() as { sub?: string; email?: string; email_verified?: boolean; name?: string };
  if (!profile.sub || !profile.email || !profile.email_verified || payload.sub !== profile.sub || !isOwner(profile.email)) throw new Error('AUTH0_ACCESS_DENIED');
  return { auth0UserId: profile.sub, email: profile.email.toLowerCase(), name: profile.name || profile.email };
}

export function auth0LogoutUrl() {
  return `${domain()}/v2/logout?${new URLSearchParams({ client_id: env.AUTH0_CLIENT_ID, returnTo: env.AUTH0_LOGOUT_RETURN_URL })}`;
}

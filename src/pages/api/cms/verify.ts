import type { APIRoute } from 'astro';
import { getCmsEnv, getSessionSecret } from '../../../lib/cms/env';
import {
  SESSION_TTL_SECONDS,
  buildSessionCookie,
  isEmailAllowed,
  randomNonce,
  sanitizeNextPath,
  signToken,
  verifyToken,
} from '../../../lib/cms/auth';

export const prerender = false;

export const GET: APIRoute = async ({ request, url }) => {
  const token = url.searchParams.get('token') || '';
  const nextPath = sanitizeNextPath(url.searchParams.get('next'));

  const env = await getCmsEnv();
  const secret = getSessionSecret(env);
  if (!secret || !token) {
    return new Response(null, {
      status: 302,
      headers: { Location: '/redaktion?fehler=ungueltig', 'Cache-Control': 'no-store' },
    });
  }

  const payload = await verifyToken(token, 'magic', secret);
  if (!payload || !isEmailAllowed(payload.email, env)) {
    return new Response(null, {
      status: 302,
      headers: { Location: '/redaktion?fehler=ungueltig', 'Cache-Control': 'no-store' },
    });
  }

  const sessionToken = await signToken(
    {
      email: payload.email,
      exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
      purpose: 'session',
      nonce: randomNonce(),
    },
    secret,
  );

  return new Response(null, {
    status: 302,
    headers: {
      Location: nextPath,
      'Set-Cookie': buildSessionCookie(sessionToken, request),
      'Cache-Control': 'no-store',
    },
  });
};

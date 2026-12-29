import type { APIRoute } from 'astro';
import { jsonResponse } from '../../../lib/cms/env';
import { buildLogoutCookie } from '../../../lib/cms/auth';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  return jsonResponse(
    { ok: true },
    200,
    { 'Set-Cookie': buildLogoutCookie(request) },
  );
};

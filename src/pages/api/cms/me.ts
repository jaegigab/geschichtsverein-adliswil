import type { APIRoute } from 'astro';
import { getCmsEnv, getCmsMode, jsonResponse } from '../../../lib/cms/env';
import { getAuthenticatedEditor } from '../../../lib/cms/auth';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
  const env = await getCmsEnv();
  const mode = getCmsMode(env);
  const editor = await getAuthenticatedEditor(request, env);

  if (!editor) {
    return jsonResponse({ authenticated: false, mode });
  }

  return jsonResponse({
    authenticated: true,
    email: editor.email,
    mode,
  });
};

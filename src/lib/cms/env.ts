export interface CmsEnv {
  CMS_ALLOWED_EMAILS?: string;
  CMS_SESSION_SECRET?: string;
  CMS_GITHUB_TOKEN?: string;
  CMS_GITHUB_REPO?: string;
  CMS_GITHUB_BRANCH?: string;
  RESEND_API_KEY?: string;
  CONTACT_FROM_EMAIL?: string;
  EMAIL?: {
    send: (message: unknown) => Promise<void>;
  };
}

export type CmsMode = 'local' | 'github' | 'unconfigured';

const DEV_FALLBACK_SECRET = 'dev-local-cms-secret-only';

function readProcessEnv(key: string): string | undefined {
  try {
    if (typeof process !== 'undefined' && process.env && process.env[key]) {
      return process.env[key];
    }
  } catch {
    // process may not exist in all runtimes
  }
  try {
    const metaEnv = import.meta.env as Record<string, string | undefined>;
    if (metaEnv && metaEnv[key]) {
      return metaEnv[key];
    }
  } catch {
    // import.meta.env fallback
  }
  return undefined;
}

export async function getCmsEnv(): Promise<CmsEnv> {
  let cfEnv: Partial<CmsEnv> = {};
  try {
    const cfModId = 'cloudflare:workers';
    const mod = await import(/* @vite-ignore */ cfModId);
    cfEnv = (mod.env ?? {}) as Partial<CmsEnv>;
  } catch {
    // Im lokalen Node-Dev-Modus ohne Cloudflare-Worker-Umgebung
  }

  return {
    CMS_ALLOWED_EMAILS: cfEnv.CMS_ALLOWED_EMAILS || readProcessEnv('CMS_ALLOWED_EMAILS'),
    CMS_SESSION_SECRET: cfEnv.CMS_SESSION_SECRET || readProcessEnv('CMS_SESSION_SECRET'),
    CMS_GITHUB_TOKEN: cfEnv.CMS_GITHUB_TOKEN || readProcessEnv('CMS_GITHUB_TOKEN'),
    CMS_GITHUB_REPO: cfEnv.CMS_GITHUB_REPO || readProcessEnv('CMS_GITHUB_REPO') || 'jaegigab/geschichtsverein-adliswil',
    CMS_GITHUB_BRANCH: cfEnv.CMS_GITHUB_BRANCH || readProcessEnv('CMS_GITHUB_BRANCH') || 'main',
    RESEND_API_KEY: cfEnv.RESEND_API_KEY || readProcessEnv('RESEND_API_KEY'),
    CONTACT_FROM_EMAIL: cfEnv.CONTACT_FROM_EMAIL || readProcessEnv('CONTACT_FROM_EMAIL') || 'website@geschichtsverein.ch',
    EMAIL: cfEnv.EMAIL,
  };
}

export function getCmsMode(env: CmsEnv): CmsMode {
  if (env.CMS_GITHUB_TOKEN && env.CMS_GITHUB_TOKEN.trim().length > 0) {
    return 'github';
  }
  if (import.meta.env.DEV) {
    return 'local';
  }
  return 'unconfigured';
}

export function getSessionSecret(env: CmsEnv): string | null {
  if (env.CMS_SESSION_SECRET && env.CMS_SESSION_SECRET.trim().length >= 16) {
    return env.CMS_SESSION_SECRET.trim();
  }
  if (import.meta.env.DEV) {
    return DEV_FALLBACK_SECRET;
  }
  return null;
}

export function jsonResponse(body: Record<string, unknown>, status = 200, extraHeaders?: HeadersInit): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  if (extraHeaders) {
    const extra = new Headers(extraHeaders);
    extra.forEach((value, key) => headers.set(key, value));
  }
  return new Response(JSON.stringify(body), { status, headers });
}

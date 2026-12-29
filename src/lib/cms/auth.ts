import type { CmsEnv } from './env';
import { getSessionSecret } from './env';

export const SESSION_COOKIE_NAME = 'gv_cms_session';
export const MAGIC_TOKEN_TTL_SECONDS = 15 * 60; // 15 Minuten
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 Tage

export interface TokenPayload {
  email: string;
  exp: number;
  purpose: 'magic' | 'session';
  nonce: string;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function fromBase64Url(input: string): Uint8Array | null {
  try {
    const padded = input.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const base64 = padded + '='.repeat(padLen);
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

export function randomNonce(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()) && email.trim().length <= 200;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isEmailAllowed(email: string, env: CmsEnv): boolean {
  const normalized = normalizeEmail(email);
  if (!isValidEmail(normalized)) return false;

  const rawList = (env.CMS_ALLOWED_EMAILS || '').trim();
  if (rawList.length > 0) {
    const allowed = rawList
      .split(/[,;\n]+/)
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
    return allowed.includes(normalized);
  }

  // Im lokalen Dev-Modus ohne konfigurierte Allowlist jede gültige E-Mail erlauben
  if (import.meta.env.DEV) {
    return true;
  }
  return false;
}

export async function signToken(payload: TokenPayload, secret: string): Promise<string> {
  const bodyB64 = toBase64Url(textEncoder.encode(JSON.stringify(payload)));
  const key = await importHmacKey(secret);
  const sigBuf = await crypto.subtle.sign('HMAC', key, textEncoder.encode(bodyB64));
  const sigB64 = toBase64Url(new Uint8Array(sigBuf));
  return `${bodyB64}.${sigB64}`;
}

export async function verifyToken(
  token: string,
  expectedPurpose: 'magic' | 'session',
  secret: string,
): Promise<TokenPayload | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [bodyB64, sigB64] = parts;
  if (!bodyB64 || !sigB64) return null;

  const sigBytes = fromBase64Url(sigB64);
  if (!sigBytes) return null;

  try {
    const key = await importHmacKey(secret);
    const sigArray = new Uint8Array(sigBytes.buffer, sigBytes.byteOffset, sigBytes.byteLength) as unknown as ArrayBufferView<ArrayBuffer>;
    const ok = await crypto.subtle.verify('HMAC', key, sigArray, textEncoder.encode(bodyB64));
    if (!ok) return null;

    const payloadBytes = fromBase64Url(bodyB64);
    if (!payloadBytes) return null;
    const payload = JSON.parse(textDecoder.decode(payloadBytes)) as Partial<TokenPayload>;

    if (
      payload.purpose !== expectedPurpose ||
      typeof payload.email !== 'string' ||
      typeof payload.exp !== 'number' ||
      typeof payload.nonce !== 'string'
    ) {
      return null;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.exp <= nowSec) {
      return null;
    }

    return {
      email: normalizeEmail(payload.email),
      exp: payload.exp,
      purpose: payload.purpose,
      nonce: payload.nonce,
    };
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | null): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      result[key] = decodeURIComponent(val);
    }
  }
  return result;
}

export async function getAuthenticatedEditor(
  request: Request,
  env: CmsEnv,
): Promise<{ email: string } | null> {
  const secret = getSessionSecret(env);
  if (!secret) return null;

  const cookies = parseCookies(request.headers.get('cookie'));
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) return null;

  const payload = await verifyToken(rawToken, 'session', secret);
  if (!payload) return null;

  if (!isEmailAllowed(payload.email, env)) {
    return null;
  }

  return { email: payload.email };
}

function isSecureRequest(request: Request): boolean {
  try {
    const url = new URL(request.url);
    if (url.protocol === 'https:') return true;
  } catch {
    // ignore
  }
  const forwardedProto = request.headers.get('x-forwarded-proto');
  return forwardedProto === 'https';
}

export function buildSessionCookie(token: string, request: Request): string {
  const secure = isSecureRequest(request) ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}${secure}`;
}

export function buildLogoutCookie(request: Request): string {
  const secure = isSecureRequest(request) ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export function requireSameOrigin(request: Request): boolean {
  const cmsHeader = request.headers.get('x-cms-request');
  if (cmsHeader !== '1') return false;

  const originHeader = request.headers.get('origin');
  if (!originHeader) return true;

  try {
    return new URL(originHeader).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export function sanitizeNextPath(raw: string | null | undefined): string {
  if (!raw) return '/';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return '/';
  }
  return trimmed;
}

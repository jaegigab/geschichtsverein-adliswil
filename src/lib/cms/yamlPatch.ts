import { dump as yamlDump, load as yamlLoad } from 'js-yaml';

const YAML_PATH_RE = /^src\/content\/(seiten|aktuelles|geschichten|forschung|protokolle|galerie)\/[a-z0-9-]+\.yaml$/;
const ASSET_PATH_RE = /^public\/(medien|dokumente)\/[a-z0-9/_-]+\.(jpg|jpeg|png|webp|gif|pdf)$/i;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function validateYamlPath(filePath: string): boolean {
  if (typeof filePath !== 'string') return false;
  if (filePath.includes('..') || filePath.includes('//') || filePath.includes('\\')) return false;
  return YAML_PATH_RE.test(filePath);
}

export function validatePublicAssetPath(filePath: string): boolean {
  if (typeof filePath !== 'string') return false;
  if (filePath.includes('..') || filePath.includes('//') || filePath.includes('\\')) return false;
  return ASSET_PATH_RE.test(filePath);
}

export function slugify(input: string, maxLen = 64): string {
  const normalized = String(input || '')
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen)
    .replace(/-+$/g, '');
  return normalized || `eintrag-${Date.now()}`;
}

export function safeAssetFilename(originalName: string, fallbackExt: string): string {
  const raw = String(originalName || '').trim();
  const lastDot = raw.lastIndexOf('.');
  const rawBase = lastDot > 0 ? raw.slice(0, lastDot) : raw;
  const rawExt = lastDot > 0 ? raw.slice(lastDot + 1).toLowerCase() : fallbackExt.toLowerCase();
  const allowedExts = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'pdf']);
  const ext = allowedExts.has(rawExt) ? (rawExt === 'jpeg' ? 'jpg' : rawExt) : fallbackExt.toLowerCase();
  const base = slugify(rawBase || 'datei', 56);
  return `${base}.${ext}`;
}

export function formatBytesDe(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    const kb = Math.max(1, Math.round(bytes / 1024));
    return `${kb} KB`;
  }
  const mb = (bytes / (1024 * 1024)).toFixed(2).replace('.', ',');
  return `${mb} MB`;
}

export function estimateBase64Bytes(base64: string): number {
  const clean = stripDataUrlPrefix(base64).replace(/\s+/g, '');
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

export function stripDataUrlPrefix(base64: string): string {
  const raw = String(base64 || '').trim();
  const commaIdx = raw.indexOf(',');
  if (raw.startsWith('data:') && commaIdx !== -1) {
    return raw.slice(commaIdx + 1);
  }
  return raw;
}

export function isValidBase64(input: string): boolean {
  const clean = stripDataUrlPrefix(input).replace(/\s+/g, '');
  if (!clean) return false;
  return /^[A-Za-z0-9+/]+={0,2}$/.test(clean) && clean.length % 4 === 0;
}

export function setByPath(obj: Record<string, unknown>, dotPath: string, value: unknown): boolean {
  if (!dotPath || typeof dotPath !== 'string') return false;
  const parts = dotPath.split('.').filter(Boolean);
  if (parts.length === 0 || parts.length > 10) return false;

  for (const part of parts) {
    if (FORBIDDEN_KEYS.has(part)) return false;
  }

  let current: unknown = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    if (current === null || typeof current !== 'object') return false;

    if (Array.isArray(current)) {
      if (!/^\d+$/.test(key)) return false;
      const idx = Number(key);
      if (idx < 0 || idx >= current.length) return false;
      current = current[idx];
    } else {
      const rec = current as Record<string, unknown>;
      if (!(key in rec) || rec[key] === null || typeof rec[key] !== 'object') {
        return false;
      }
      current = rec[key];
    }
  }

  const lastKey = parts[parts.length - 1];
  if (current === null || typeof current !== 'object') return false;

  if (Array.isArray(current)) {
    if (!/^\d+$/.test(lastKey)) return false;
    const idx = Number(lastKey);
    if (idx < 0 || idx >= current.length) return false;
    current[idx] = value;
    return true;
  }

  const rec = current as Record<string, unknown>;
  if (value === null) {
    rec[lastKey] = null;
  } else {
    rec[lastKey] = value;
  }
  return true;
}

export function parseYamlObject(raw: string): Record<string, unknown> {
  const loaded = yamlLoad(raw);
  if (!loaded || typeof loaded !== 'object' || Array.isArray(loaded)) {
    return {};
  }
  return loaded as Record<string, unknown>;
}

export function dumpCleanYaml(data: unknown): string {
  return yamlDump(data, {
    lineWidth: -1,
    noRefs: true,
    forceQuotes: false,
  });
}

export function splitParagraphs(text: string): string[] {
  return String(text || '')
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

export function publicPathFromAssetPath(assetPath: string): string {
  return assetPath.replace(/^public/, '');
}

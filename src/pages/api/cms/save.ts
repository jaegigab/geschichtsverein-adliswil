import type { APIRoute } from 'astro';
import { getCmsEnv, jsonResponse } from '../../../lib/cms/env';
import { getAuthenticatedEditor, requireSameOrigin } from '../../../lib/cms/auth';
import { CmsStorageError, commitChanges, readRepoFile, type FileChange } from '../../../lib/cms/storage';
import {
  dumpCleanYaml,
  estimateBase64Bytes,
  isValidBase64,
  parseYamlObject,
  setByPath,
  stripDataUrlPrefix,
  validatePublicAssetPath,
  validateYamlPath,
} from '../../../lib/cms/yamlPatch';

export const prerender = false;

interface TextChangeInput {
  file: string;
  path: string;
  value: string | string[] | null;
}

interface UploadInput {
  targetPath: string;
  base64: string;
}

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_PDF_BYTES = 15 * 1024 * 1024;
const MAX_UPLOADS = 20;

export const POST: APIRoute = async ({ request }) => {
  if (!requireSameOrigin(request)) {
    return jsonResponse({ ok: false, error: 'Ungültige Anfragequelle.' }, 403);
  }

  const env = await getCmsEnv();
  const editor = await getAuthenticatedEditor(request, env);
  if (!editor) {
    return jsonResponse({ ok: false, error: 'Bitte melden Sie sich zuerst unter /redaktion an.' }, 401);
  }

  let body: { changes?: TextChangeInput[]; uploads?: UploadInput[]; summary?: string };
  try {
    body = (await request.json()) as { changes?: TextChangeInput[]; uploads?: UploadInput[]; summary?: string };
  } catch {
    return jsonResponse({ ok: false, error: 'Ungültiges JSON-Format.' }, 400);
  }

  const changes = Array.isArray(body.changes) ? body.changes : [];
  const uploads = Array.isArray(body.uploads) ? body.uploads : [];

  if (changes.length === 0 && uploads.length === 0) {
    return jsonResponse({ ok: false, error: 'Es liegen keine Änderungen zum Speichern vor.' }, 400);
  }
  if (uploads.length > MAX_UPLOADS) {
    return jsonResponse({ ok: false, error: `Maximal ${MAX_UPLOADS} Dateien gleichzeitig hochladbar.` }, 400);
  }

  // Dateien validieren und gruppieren
  const groupedChanges = new Map<string, TextChangeInput[]>();
  for (const ch of changes) {
    if (!ch || !validateYamlPath(ch.file)) {
      return jsonResponse({ ok: false, error: `Unzulässiger Dateipfad: ${String(ch?.file || '')}` }, 400);
    }
    if (typeof ch.path !== 'string' || !ch.path.trim()) {
      return jsonResponse({ ok: false, error: 'Ungültiger Feldpfad.' }, 400);
    }
    if (Array.isArray(ch.value)) {
      if (ch.value.length > 200) {
        return jsonResponse({ ok: false, error: `Zu viele Absätze für ${ch.path} (max. 200).` }, 400);
      }
      const cleaned: string[] = [];
      for (const item of ch.value) {
        if (typeof item !== 'string' || item.length > 20000) {
          return jsonResponse({ ok: false, error: `Ungültiger Absatzwert für ${ch.path}.` }, 400);
        }
        const trimmed = item.trim();
        if (trimmed) cleaned.push(trimmed);
      }
      ch.value = cleaned;
    } else if (ch.value !== null && typeof ch.value !== 'string') {
      return jsonResponse({ ok: false, error: `Ungültiger Feldwert für ${ch.path}.` }, 400);
    }
    const list = groupedChanges.get(ch.file) || [];
    list.push(ch);
    groupedChanges.set(ch.file, list);
  }

  const fileChanges: FileChange[] = [];

  for (const upload of uploads) {
    if (!upload || !validatePublicAssetPath(upload.targetPath)) {
      return jsonResponse({ ok: false, error: `Unzulässiger Datei-Speicherort: ${String(upload?.targetPath || '')}` }, 400);
    }
    const cleanB64 = stripDataUrlPrefix(upload.base64).replace(/\s+/g, '');
    if (!isValidBase64(cleanB64)) {
      return jsonResponse({ ok: false, error: `Ungültige Dateidaten für ${upload.targetPath}.` }, 400);
    }
    const approxBytes = estimateBase64Bytes(cleanB64);
    const isPdf = upload.targetPath.toLowerCase().endsWith('.pdf');
    const limit = isPdf ? MAX_PDF_BYTES : MAX_IMAGE_BYTES;
    if (approxBytes > limit) {
      return jsonResponse(
        { ok: false, error: `Datei «${upload.targetPath.split('/').pop()}» ist zu gross (max. ${isPdf ? '15' : '4'} MB).` },
        400,
      );
    }
    fileChanges.push({
      path: upload.targetPath,
      content: cleanB64,
      encoding: 'base64',
    });
  }

  try {
    for (const [yamlFile, fileOps] of groupedChanges.entries()) {
      const rawYaml = await readRepoFile(env, yamlFile);
      if (rawYaml === null) {
        return jsonResponse({ ok: false, error: `Inhaltsdatei nicht gefunden: ${yamlFile}` }, 404);
      }
      const data = parseYamlObject(rawYaml);
      for (const op of fileOps) {
        const applied = setByPath(data, op.path, op.value);
        if (!applied) {
          return jsonResponse({ ok: false, error: `Feld «${op.path}» in «${yamlFile}» konnte nicht geändert werden.` }, 400);
        }
      }
      fileChanges.push({
        path: yamlFile,
        content: dumpCleanYaml(data),
        encoding: 'utf-8',
      });
    }

    const summary = (body.summary || '').trim().slice(0, 120);
    const fallbackSummary = [
      groupedChanges.size > 0 ? `${groupedChanges.size} Inhaltsdatei(en)` : null,
      uploads.length > 0 ? `${uploads.length} Medien-Datei(en)` : null,
    ]
      .filter(Boolean)
      .join(', ');

    const commitMessage = `Redaktion (${editor.email}): ${summary || fallbackSummary}`;
    const result = await commitChanges(env, {
      files: fileChanges,
      message: commitMessage,
      authorEmail: editor.email,
    });

    return jsonResponse({
      ok: true,
      mode: result.mode,
      commitSha: result.commitSha,
      commitUrl: result.commitUrl,
      filesUpdated: result.filesUpdated,
    });
  } catch (err) {
    if (err instanceof CmsStorageError) {
      return jsonResponse({ ok: false, error: err.message }, err.status);
    }
    const msg = err instanceof Error ? err.message : 'Unbekannter Speicherfehler.';
    return jsonResponse({ ok: false, error: msg }, 500);
  }
};

import type { APIRoute } from 'astro';
import { getCmsEnv, jsonResponse } from '../../../lib/cms/env';
import { getAuthenticatedEditor, requireSameOrigin } from '../../../lib/cms/auth';
import { CmsStorageError, commitChanges, listRepoDir, readRepoFile, type FileChange } from '../../../lib/cms/storage';
import {
  dumpCleanYaml,
  estimateBase64Bytes,
  formatBytesDe,
  isValidBase64,
  parseYamlObject,
  publicPathFromAssetPath,
  safeAssetFilename,
  slugify,
  splitParagraphs,
  stripDataUrlPrefix,
  validatePublicAssetPath,
  validateYamlPath,
} from '../../../lib/cms/yamlPatch';

export const prerender = false;

interface UploadedFile {
  filename: string;
  base64: string;
  label?: string;
  caption?: string;
}

const ALLOWED_GALERIEN = new Set([
  'personen',
  'gebaeude',
  '50-jahre-parlament-adliswil',
  'exkursionen-stadtrundgaenge',
  'gebaeude-im-wandel-der-zeit',
  'ausstellungsraum',
]);

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_PDF_BYTES = 15 * 1024 * 1024;

async function ensureUniqueYamlSlug(
  env: Awaited<ReturnType<typeof getCmsEnv>>,
  dir: string,
  baseSlug: string,
): Promise<string> {
  const existing = new Set(await listRepoDir(env, dir));
  if (!existing.has(`${baseSlug}.yaml`)) return baseSlug;
  let counter = 2;
  while (existing.has(`${baseSlug}-${counter}.yaml`) && counter < 99) {
    counter++;
  }
  return `${baseSlug}-${counter}`;
}

async function computeMinSortOrder(
  env: Awaited<ReturnType<typeof getCmsEnv>>,
  dir: string,
  fallback = 1,
): Promise<number> {
  const files = (await listRepoDir(env, dir)).filter((f) => f.endsWith('.yaml'));
  if (files.length === 0) return fallback;
  let min = Infinity;
  for (const file of files) {
    const raw = await readRepoFile(env, `${dir}/${file}`);
    if (!raw) continue;
    const obj = parseYamlObject(raw);
    const val = typeof obj.sortOrder === 'number' ? obj.sortOrder : Number(obj.sortOrder);
    if (Number.isFinite(val) && val < min) min = val;
  }
  if (!Number.isFinite(min)) return fallback;
  return min - 1;
}

function prepareUpload(
  upload: UploadedFile | undefined,
  dir: string,
  fallbackExt: 'pdf' | 'jpg',
): { change: FileChange; publicUrl: string; sizeFormatted: string; filename: string } | { error: string } | null {
  if (!upload || !upload.base64) return null;
  const cleanB64 = stripDataUrlPrefix(upload.base64).replace(/\s+/g, '');
  if (!isValidBase64(cleanB64)) {
    return { error: `Ungültige Dateidaten für «${upload.filename || 'Datei'}».` };
  }
  const bytes = estimateBase64Bytes(cleanB64);
  const limit = fallbackExt === 'pdf' ? MAX_PDF_BYTES : MAX_IMAGE_BYTES;
  if (bytes > limit) {
    return { error: `Die Datei ist zu gross (max. ${fallbackExt === 'pdf' ? '15' : '4'} MB).` };
  }
  const filename = safeAssetFilename(upload.filename || `datei.${fallbackExt}`, fallbackExt);
  if (fallbackExt === 'pdf' && !filename.toLowerCase().endsWith('.pdf')) {
    return { error: 'Bitte wählen Sie eine gültige PDF-Datei.' };
  }
  const targetPath = `${dir}/${filename}`;
  if (!validatePublicAssetPath(targetPath)) {
    return { error: `Unzulässiger Dateiname: ${filename}` };
  }
  return {
    change: { path: targetPath, content: cleanB64, encoding: 'base64' },
    publicUrl: publicPathFromAssetPath(targetPath),
    sizeFormatted: formatBytesDe(bytes),
    filename,
  };
}

export const POST: APIRoute = async ({ request }) => {
  if (!requireSameOrigin(request)) {
    return jsonResponse({ ok: false, error: 'Ungültige Anfragequelle.' }, 403);
  }

  const env = await getCmsEnv();
  const editor = await getAuthenticatedEditor(request, env);
  if (!editor) {
    return jsonResponse({ ok: false, error: 'Bitte melden Sie sich zuerst unter /redaktion an.' }, 401);
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, error: 'Ungültiges JSON-Format.' }, 400);
  }

  const type = String(body.type || '').trim();
  const files: FileChange[] = [];
  let redirectTo = '/';
  let commitSummary = 'Neuer Eintrag';

  try {
    if (type === 'aktuelles') {
      const titel = String(body.titel || '').trim();
      const datum = String(body.datum || '').trim();
      const kurztext = String(body.kurztext || '').trim();
      const text = String(body.text || '').trim();
      const linkLabel = String(body.linkLabel || '').trim();
      const linkHref = String(body.linkHref || '').trim();
      if (!titel || !datum) {
        return jsonResponse({ ok: false, error: 'Bitte geben Sie mindestens Titel und Datum an.' }, 400);
      }

      const slug = await ensureUniqueYamlSlug(env, 'src/content/aktuelles', slugify(titel));
      const yamlPath = `src/content/aktuelles/${slug}.yaml`;
      if (!validateYamlPath(yamlPath)) {
        return jsonResponse({ ok: false, error: 'Ungültiger Titel/Dateiname.' }, 400);
      }

      const sortOrder = await computeMinSortOrder(env, 'src/content/aktuelles', 0);
      const pdfRes = prepareUpload(body.pdf as UploadedFile | undefined, `public/dokumente/aktuelles/${slug}`, 'pdf');
      if (pdfRes && 'error' in pdfRes) return jsonResponse({ ok: false, error: pdfRes.error }, 400);
      const imgRes = prepareUpload(body.image as UploadedFile | undefined, `public/medien/aktuelles/${slug}`, 'jpg');
      if (imgRes && 'error' in imgRes) return jsonResponse({ ok: false, error: imgRes.error }, 400);

      if (pdfRes) files.push(pdfRes.change);
      if (imgRes) files.push(imgRes.change);

      const absaetze = splitParagraphs(text);
      const doc: Record<string, unknown> = {
        titel,
        datum,
        sortOrder,
        archiviert: false,
        kurztext: kurztext || absaetze[0] || '',
        absaetze: absaetze.length > 0 ? absaetze : (kurztext ? [kurztext] : []),
        pdf: pdfRes ? pdfRes.publicUrl : null,
        pdfLabel: pdfRes ? ((body.pdf as UploadedFile)?.label || 'Dokument öffnen (PDF)') : '',
        pdfGroesse: pdfRes ? pdfRes.sizeFormatted : '',
        linkLabel,
        linkHref,
        bild: imgRes ? imgRes.publicUrl : null,
        bildDateiname: imgRes ? imgRes.filename : '',
        bildUnterschrift: (body.image as UploadedFile)?.caption || '',
      };

      files.push({ path: yamlPath, content: dumpCleanYaml(doc), encoding: 'utf-8' });
      redirectTo = '/aktuelles';
      commitSummary = `Neue Meldung «${titel}»`;
    } else if (type === 'protokolle') {
      const titel = String(body.titel || '').trim();
      const jahr = Number(body.jahr);
      const typ = body.typ === 'sammelband' ? 'sammelband' : 'einzel';
      const originalLabel = String(body.originalLabel || '').trim();
      const pdfInput = body.pdf as UploadedFile | undefined;

      if (!titel || !Number.isInteger(jahr) || jahr < 1900 || jahr > 2100) {
        return jsonResponse({ ok: false, error: 'Bitte geben Sie Titel und ein gültiges Jahr ein.' }, 400);
      }
      if (!pdfInput || !pdfInput.base64) {
        return jsonResponse({ ok: false, error: 'Bitte wählen Sie die PDF-Datei des Protokolls aus.' }, 400);
      }

      const slug = await ensureUniqueYamlSlug(env, 'src/content/protokolle', slugify(titel));
      const yamlPath = `src/content/protokolle/${slug}.yaml`;
      if (!validateYamlPath(yamlPath)) {
        return jsonResponse({ ok: false, error: 'Ungültiger Titel/Dateiname.' }, 400);
      }

      const pdfRes = prepareUpload(pdfInput, `public/dokumente/protokolle/${slug}`, 'pdf');
      if (!pdfRes || 'error' in pdfRes) {
        return jsonResponse({ ok: false, error: pdfRes?.error || 'Ungültige PDF-Datei.' }, 400);
      }
      files.push(pdfRes.change);

      const doc: Record<string, unknown> = {
        titel,
        jahr,
        typ,
        originalLabel: originalLabel || `GV Protokoll ${jahr}`,
        datei: pdfRes.publicUrl,
        groesse: pdfRes.sizeFormatted,
      };
      files.push({ path: yamlPath, content: dumpCleanYaml(doc), encoding: 'utf-8' });
      redirectTo = '/protokolle';
      commitSummary = `Neues Protokoll «${titel}»`;
    } else if (type === 'geschichten' || type === 'forschung') {
      const titel = String(body.titel || '').trim();
      const text = String(body.text || '').trim();
      if (!titel) {
        return jsonResponse({ ok: false, error: 'Bitte geben Sie einen Titel an.' }, 400);
      }

      const colDir = `src/content/${type}`;
      const slug = await ensureUniqueYamlSlug(env, colDir, slugify(titel));
      const yamlPath = `${colDir}/${slug}.yaml`;
      if (!validateYamlPath(yamlPath)) {
        return jsonResponse({ ok: false, error: 'Ungültiger Titel/Dateiname.' }, 400);
      }

      const sortOrder = await computeMinSortOrder(env, colDir, 1);
      const pdfRes = prepareUpload(body.pdf as UploadedFile | undefined, `public/dokumente/${type}/${slug}`, 'pdf');
      if (pdfRes && 'error' in pdfRes) return jsonResponse({ ok: false, error: pdfRes.error }, 400);
      const imgRes = prepareUpload(body.image as UploadedFile | undefined, `public/medien/${type}/${slug}`, 'jpg');
      if (imgRes && 'error' in imgRes) return jsonResponse({ ok: false, error: imgRes.error }, 400);

      if (pdfRes) files.push(pdfRes.change);
      if (imgRes) files.push(imgRes.change);

      const pdfs = pdfRes
        ? [
            {
              label: String((body.pdf as UploadedFile)?.label || '').trim() || 'Artikel im Browser lesen',
              datei: pdfRes.publicUrl,
              groesse: pdfRes.sizeFormatted,
            },
          ]
        : [];

      const doc: Record<string, unknown> = {
        titel,
        sortOrder,
        absaetze: splitParagraphs(text),
        pdfs,
        bild: imgRes ? imgRes.publicUrl : null,
        bildDateiname: imgRes ? imgRes.filename : '',
      };

      files.push({ path: yamlPath, content: dumpCleanYaml(doc), encoding: 'utf-8' });
      redirectTo = type === 'geschichten' ? `/adliswiler-geschichten#${slug}` : `/forschungsprojekte#${slug}`;
      commitSummary = `Neuer Beitrag «${titel}»`;
    } else if (type === 'galerie-item') {
      const galerieSlug = String(body.galerieSlug || '').trim();
      const caption = String(body.caption || '').trim();
      const code = String(body.code || '').trim();
      const imageInput = body.image as UploadedFile | undefined;

      if (!ALLOWED_GALERIEN.has(galerieSlug)) {
        return jsonResponse({ ok: false, error: 'Bitte wählen Sie eine gültige Galerie.' }, 400);
      }
      if (!imageInput || !imageInput.base64) {
        return jsonResponse({ ok: false, error: 'Bitte wählen Sie eine Bilddatei aus.' }, 400);
      }

      const isAusstellung = galerieSlug === 'ausstellungsraum';
      const yamlPath = isAusstellung
        ? 'src/content/seiten/ausstellungsraum.yaml'
        : `src/content/galerie/${galerieSlug}.yaml`;
      const uploadDir = isAusstellung ? 'public/medien/seiten' : `public/medien/galerie/${galerieSlug}`;

      const rawYaml = await readRepoFile(env, yamlPath);
      if (rawYaml === null) {
        return jsonResponse({ ok: false, error: `Galerie-Datei nicht gefunden: ${yamlPath}` }, 404);
      }

      const imgRes = prepareUpload(imageInput, uploadDir, 'jpg');
      if (!imgRes || 'error' in imgRes) {
        return jsonResponse({ ok: false, error: imgRes?.error || 'Ungültige Bilddatei.' }, 400);
      }
      files.push(imgRes.change);

      const data = parseYamlObject(rawYaml);
      const bilder = Array.isArray(data.bilder) ? [...data.bilder] : [];
      bilder.push({
        code,
        bildUnterschrift: caption || 'Historische Aufnahme',
        dateinameHinweis: imgRes.filename,
        bild: imgRes.publicUrl,
      });
      data.bilder = bilder;

      files.push({ path: yamlPath, content: dumpCleanYaml(data), encoding: 'utf-8' });
      redirectTo = isAusstellung ? '/ausstellungsraum' : `/galerie/${galerieSlug}`;
      commitSummary = `Neues Foto in «${galerieSlug}»`;
    } else {
      return jsonResponse({ ok: false, error: `Unbekannter Inhaltstyp: ${type}` }, 400);
    }

    const result = await commitChanges(env, {
      files,
      message: `Redaktion (${editor.email}): ${commitSummary}`,
      authorEmail: editor.email,
    });

    return jsonResponse({
      ok: true,
      mode: result.mode,
      commitSha: result.commitSha,
      commitUrl: result.commitUrl,
      redirectTo,
      filesUpdated: result.filesUpdated,
    });
  } catch (err) {
    if (err instanceof CmsStorageError) {
      return jsonResponse({ ok: false, error: err.message }, err.status);
    }
    const msg = err instanceof Error ? err.message : 'Unbekannter Fehler beim Erstellen.';
    return jsonResponse({ ok: false, error: msg }, 500);
  }
};

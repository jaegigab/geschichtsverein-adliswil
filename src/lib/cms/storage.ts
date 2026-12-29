import type { CmsEnv } from './env';
import { getCmsMode } from './env';

export interface FileChange {
  path: string;
  content: string;
  encoding: 'utf-8' | 'base64';
}

export interface CommitResult {
  mode: 'local' | 'github';
  commitSha?: string;
  commitUrl?: string;
  filesUpdated: string[];
}

export class CmsStorageError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.status = status;
  }
}

function getRepoParts(env: CmsEnv): { owner: string; repo: string; branch: string; token: string } {
  const rawRepo = (env.CMS_GITHUB_REPO || 'jaegigab/geschichtsverein-adliswil').trim();
  const [owner, repo] = rawRepo.split('/');
  if (!owner || !repo) {
    throw new CmsStorageError('Ungültige GitHub-Repository-Konfiguration.', 500);
  }
  const branch = (env.CMS_GITHUB_BRANCH || 'main').trim();
  const token = (env.CMS_GITHUB_TOKEN || '').trim();
  if (!token) {
    throw new CmsStorageError('GitHub-Zugangstoken (CMS_GITHUB_TOKEN) ist nicht konfiguriert.', 503);
  }
  return { owner, repo, branch, token };
}

function decodeGithubBase64Utf8(b64: string): string {
  const clean = b64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

async function githubFetch(
  url: string,
  token: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  headers.set('Accept', 'application/vnd.github+json');
  headers.set('User-Agent', 'geschichtsverein-adliswil-cms');
  headers.set('X-GitHub-Api-Version', '2022-11-28');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(url, { ...init, headers });
}

function encodeGithubPath(relPath: string): string {
  return relPath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

async function getNodeFs() {
  const fsModId = 'node:fs/promises';
  const pathModId = 'node:path';
  const fs = (await import(/* @vite-ignore */ fsModId)) as typeof import('node:fs/promises');
  const pathMod = (await import(/* @vite-ignore */ pathModId)) as typeof import('node:path');
  return { fs, pathMod };
}

export async function readRepoFile(env: CmsEnv, relPath: string): Promise<string | null> {
  const mode = getCmsMode(env);
  if (mode === 'local') {
    const { fs, pathMod } = await getNodeFs();
    const absPath = pathMod.join(process.cwd(), relPath);
    try {
      return await fs.readFile(absPath, 'utf-8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return null;
      throw err;
    }
  }

  if (mode === 'github') {
    const { owner, repo, branch, token } = getRepoParts(env);
    const url = `https://api.github.com/repos/${owner}/${repo}/contents/${encodeGithubPath(relPath)}?ref=${encodeURIComponent(branch)}`;
    const res = await githubFetch(url, token);
    if (res.status === 404) return null;
    if (!res.ok) {
      throw new CmsStorageError(`Datei konnte nicht von GitHub gelesen werden (${res.status}).`, 502);
    }
    const data = (await res.json()) as { content?: string; encoding?: string };
    if (typeof data.content !== 'string') return null;
    return decodeGithubBase64Utf8(data.content);
  }

  throw new CmsStorageError('Das CMS ist auf diesem Server noch nicht eingerichtet (CMS_GITHUB_TOKEN fehlt).', 503);
}

export async function listRepoDir(env: CmsEnv, relDir: string): Promise<string[]> {
  const mode = getCmsMode(env);
  if (mode === 'local') {
    const { fs, pathMod } = await getNodeFs();
    const absDir = pathMod.join(process.cwd(), relDir);
    try {
      return await fs.readdir(absDir);
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return [];
      throw err;
    }
  }

  if (mode === 'github') {
    const { owner, repo, branch, token } = getRepoParts(env);
    const url = `https://api.github.com/repos/${owner}/${repo}/contents/${encodeGithubPath(relDir)}?ref=${encodeURIComponent(branch)}`;
    const res = await githubFetch(url, token);
    if (res.status === 404) return [];
    if (!res.ok) {
      throw new CmsStorageError(`Verzeichnis konnte nicht von GitHub gelesen werden (${res.status}).`, 502);
    }
    const data = await res.json();
    if (!Array.isArray(data)) return [];
    return data
      .filter((entry) => entry && typeof entry.name === 'string')
      .map((entry) => String(entry.name));
  }

  throw new CmsStorageError('Das CMS ist auf diesem Server noch nicht eingerichtet (CMS_GITHUB_TOKEN fehlt).', 503);
}

export async function commitChanges(
  env: CmsEnv,
  opts: { files: FileChange[]; message: string; authorEmail: string },
): Promise<CommitResult> {
  const mode = getCmsMode(env);
  if (opts.files.length === 0) {
    throw new CmsStorageError('Keine Änderungen zum Speichern vorhanden.', 400);
  }

  if (mode === 'local') {
    const { fs, pathMod } = await getNodeFs();
    const filesUpdated: string[] = [];
    for (const file of opts.files) {
      const absPath = pathMod.join(process.cwd(), file.path);
      await fs.mkdir(pathMod.dirname(absPath), { recursive: true });
      if (file.encoding === 'base64') {
        const binary = atob(file.content);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        await fs.writeFile(absPath, bytes);
      } else {
        await fs.writeFile(absPath, file.content, 'utf-8');
      }
      filesUpdated.push(file.path);
    }
    return { mode: 'local', filesUpdated };
  }

  if (mode === 'github') {
    const { owner, repo, branch, token } = getRepoParts(env);
    const apiBase = `https://api.github.com/repos/${owner}/${repo}`;

    // 1. Aktuellen Branch-Head ermitteln
    const refRes = await githubFetch(`${apiBase}/git/ref/heads/${encodeURIComponent(branch)}`, token);
    if (!refRes.ok) {
      throw new CmsStorageError(`GitHub-Branch «${branch}» nicht lesbar (${refRes.status}).`, 502);
    }
    const refJson = (await refRes.json()) as { object?: { sha?: string } };
    const headSha = refJson.object?.sha;
    if (!headSha) {
      throw new CmsStorageError('Aktueller Commit-Stand auf GitHub fehlt.', 502);
    }

    // 2. Basis-Tree lesen
    const baseCommitRes = await githubFetch(`${apiBase}/git/commits/${headSha}`, token);
    if (!baseCommitRes.ok) {
      throw new CmsStorageError(`GitHub-Commit konnte nicht gelesen werden (${baseCommitRes.status}).`, 502);
    }
    const baseCommitJson = (await baseCommitRes.json()) as { tree?: { sha?: string } };
    const baseTreeSha = baseCommitJson.tree?.sha;
    if (!baseTreeSha) {
      throw new CmsStorageError('GitHub-Dateibaum fehlt.', 502);
    }

    // 3. Für jede Datei einen Blob erstellen
    const treeEntries: Array<{ path: string; mode: '100644'; type: 'blob'; sha: string }> = [];
    for (const file of opts.files) {
      const blobRes = await githubFetch(`${apiBase}/git/blobs`, token, {
        method: 'POST',
        body: JSON.stringify({
          content: file.content,
          encoding: file.encoding,
        }),
      });
      if (!blobRes.ok) {
        throw new CmsStorageError(`Datei «${file.path}» konnte nicht an GitHub übertragen werden (${blobRes.status}).`, 502);
      }
      const blobJson = (await blobRes.json()) as { sha?: string };
      if (!blobJson.sha) {
        throw new CmsStorageError(`GitHub lieferte keine Blob-ID für «${file.path}».`, 502);
      }
      treeEntries.push({
        path: file.path,
        mode: '100644',
        type: 'blob',
        sha: blobJson.sha,
      });
    }

    // 4. Neuen Tree erstellen
    const treeRes = await githubFetch(`${apiBase}/git/trees`, token, {
      method: 'POST',
      body: JSON.stringify({
        base_tree: baseTreeSha,
        tree: treeEntries,
      }),
    });
    if (!treeRes.ok) {
      throw new CmsStorageError(`GitHub-Tree konnte nicht erstellt werden (${treeRes.status}).`, 502);
    }
    const treeJson = (await treeRes.json()) as { sha?: string };
    if (!treeJson.sha) {
      throw new CmsStorageError('GitHub lieferte keine Tree-ID.', 502);
    }

    // 5. Commit erzeugen
    const commitRes = await githubFetch(`${apiBase}/git/commits`, token, {
      method: 'POST',
      body: JSON.stringify({
        message: opts.message,
        tree: treeJson.sha,
        parents: [headSha],
        author: {
          name: 'Geschichtsverein Redaktion',
          email: opts.authorEmail,
          date: new Date().toISOString(),
        },
      }),
    });
    if (!commitRes.ok) {
      throw new CmsStorageError(`GitHub-Commit fehlgeschlagen (${commitRes.status}).`, 502);
    }
    const commitJson = (await commitRes.json()) as { sha?: string };
    const newCommitSha = commitJson.sha;
    if (!newCommitSha) {
      throw new CmsStorageError('GitHub lieferte keine Commit-ID.', 502);
    }

    // 6. Branch-Ref atomar aktualisieren (ohne force -> Konfliktschutz)
    const patchRefRes = await githubFetch(`${apiBase}/git/refs/heads/${encodeURIComponent(branch)}`, token, {
      method: 'PATCH',
      body: JSON.stringify({ sha: newCommitSha, force: false }),
    });
    if (patchRefRes.status === 422 || patchRefRes.status === 409) {
      throw new CmsStorageError(
        'Konflikt: Jemand anders hat gleichzeitig Änderungen gespeichert. Bitte laden Sie die Seite neu und speichern Sie erneut.',
        409,
      );
    }
    if (!patchRefRes.ok) {
      throw new CmsStorageError(`GitHub-Branch konnte nicht aktualisiert werden (${patchRefRes.status}).`, 502);
    }

    return {
      mode: 'github',
      commitSha: newCommitSha,
      commitUrl: `https://github.com/${owner}/${repo}/commit/${newCommitSha}`,
      filesUpdated: opts.files.map((f) => f.path),
    };
  }

  throw new CmsStorageError('Das CMS ist auf diesem Server noch nicht eingerichtet (CMS_GITHUB_TOKEN fehlt).', 503);
}

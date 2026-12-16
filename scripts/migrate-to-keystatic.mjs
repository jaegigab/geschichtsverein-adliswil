#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const yaml = require('js-yaml');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'src', 'data');
const CONTENT_DIR = path.join(ROOT, 'src', 'content');
const PUBLIC_DIR = path.join(ROOT, 'public');

function readJson(name) {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, name), 'utf8'));
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function writeYaml(filePath, data) {
  ensureDir(path.dirname(filePath));
  const out = yaml.dump(data, {
    lineWidth: -1,
    noRefs: true,
    quotingType: '"',
  });
  fs.writeFileSync(filePath, out, 'utf8');
}

function slugify(str) {
  return String(str)
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'eintrag';
}

function copyAssetFromPublic(oldWebUrl, destSubdir, slug = null) {
  if (!oldWebUrl) return null;
  const srcPath = path.join(PUBLIC_DIR, oldWebUrl.replace(/^\/+/, ''));
  if (!fs.existsSync(srcPath)) {
    throw new Error(`Missing source asset: ${srcPath} (from ${oldWebUrl})`);
  }
  const filename = path.basename(srcPath);
  const relDir = slug ? path.join(destSubdir, slug) : destSubdir;
  const destPath = path.join(PUBLIC_DIR, relDir, filename);
  ensureDir(path.dirname(destPath));
  fs.copyFileSync(srcPath, destPath);
  return '/' + path.posix.join(relDir.split(path.sep).join('/'), filename);
}

// Clean target content dirs before migration
for (const sub of ['aktuelles', 'geschichten', 'forschung', 'protokolle', 'galerie', 'seiten']) {
  const dir = path.join(CONTENT_DIR, sub);
  fs.rmSync(dir, { recursive: true, force: true });
  ensureDir(dir);
}

const siteContent = readJson('siteContent.json');
const geschichten = readJson('geschichten.json');
const forschung = readJson('forschung.json');
const protokolle = readJson('protokolle.json');
const presse = readJson('presse.json');
const galerie = readJson('galerie.json');

// 1. Migrate Geschichten (33 items)
const usedGeschSlugs = new Set();
geschichten.forEach((item, idx) => {
  let slug = item.id || slugify(item.title);
  if (usedGeschSlugs.has(slug)) slug = `${slug}-${idx + 1}`;
  usedGeschSlugs.add(slug);

  const firstImg = (item.images && item.images[0]) || null;
  const newBild = firstImg && firstImg.available && firstImg.src
    ? copyAssetFromPublic(firstImg.src, 'medien/geschichten', slug)
    : null;

  const pdfs = (item.pdfs || []).map((p) => ({
    label: p.label || 'Artikel im Browser lesen',
    datei: copyAssetFromPublic(p.url, 'dokumente/geschichten', slug),
    groesse: p.sizeFormatted || '',
  }));

  writeYaml(path.join(CONTENT_DIR, 'geschichten', `${slug}.yaml`), {
    titel: item.title,
    sortOrder: idx + 1,
    absaetze: item.paragraphs || [],
    pdfs,
    ...(newBild ? { bild: newBild } : {}),
    bildDateiname: firstImg ? firstImg.filename || '' : '',
  });
});

// 2. Migrate Forschung (10 items)
const usedForschSlugs = new Set();
forschung.forEach((item, idx) => {
  let slug = item.id || slugify(item.title);
  if (usedForschSlugs.has(slug)) slug = `${slug}-${idx + 1}`;
  usedForschSlugs.add(slug);

  const firstImg = (item.images && item.images[0]) || null;
  const newBild = firstImg && firstImg.available && firstImg.src
    ? copyAssetFromPublic(firstImg.src, 'medien/forschung', slug)
    : null;

  const pdfs = (item.pdfs || []).map((p) => ({
    label: p.label || 'Artikel im Browser lesen',
    datei: copyAssetFromPublic(p.url, 'dokumente/forschung', slug),
    groesse: p.sizeFormatted || '',
  }));

  writeYaml(path.join(CONTENT_DIR, 'forschung', `${slug}.yaml`), {
    titel: item.title,
    sortOrder: idx + 1,
    absaetze: item.paragraphs || [],
    pdfs,
    ...(newBild ? { bild: newBild } : {}),
    bildDateiname: firstImg ? firstImg.filename || '' : '',
  });
});

// 3. Migrate Protokolle (Sammelbände + Einzelprotokolle)
protokolle.sammelbaende.forEach((s, idx) => {
  const slug = `sammelband-${idx === 0 ? '2006-2023' : '2006-2022'}`;
  const datei = copyAssetFromPublic(s.url, 'dokumente/protokolle', slug);
  writeYaml(path.join(CONTENT_DIR, 'protokolle', `${slug}.yaml`), {
    titel: s.title,
    jahr: idx === 0 ? 2023 : 2022,
    typ: 'sammelband',
    originalLabel: s.originalLabel || 'Gesamtband öffnen',
    datei,
    groesse: s.sizeFormatted || '',
  });
});

protokolle.einzelne.forEach((e) => {
  const slug = `gv-${e.year}`;
  const datei = copyAssetFromPublic(e.url, 'dokumente/protokolle', slug);
  writeYaml(path.join(CONTENT_DIR, 'protokolle', `${slug}.yaml`), {
    titel: e.title,
    jahr: e.year,
    typ: 'einzel',
    originalLabel: e.originalLabel || `GV Protokoll ${e.year}`,
    datei,
    groesse: e.sizeFormatted || '',
  });
});

// 4. Migrate Aktuelles (2 current + 2 archived)
siteContent.home.aktuelles.forEach((a, idx) => {
  const slug = slugify(a.title);
  const newPdf = a.pdf ? copyAssetFromPublic(a.pdf.url, 'dokumente/aktuelles', slug) : null;
  writeYaml(path.join(CONTENT_DIR, 'aktuelles', `${slug}.yaml`), {
    titel: a.title,
    datum: a.date,
    sortOrder: idx + 1,
    archiviert: false,
    kurztext: a.text || '',
    absaetze: a.text ? [a.text] : [],
    ...(newPdf ? { pdf: newPdf } : {}),
    pdfLabel: a.pdf ? 'Einladung «Spinnerkönig» (Kunz)' : '',
    pdfGroesse: a.pdf ? a.pdf.sizeFormatted : '',
    linkLabel: a.link ? a.link.label : '',
    linkHref: a.link ? a.link.href : '',
    bildDateiname: '',
    bildUnterschrift: '',
  });
});

siteContent.aktuellesArchiv.forEach((a, idx) => {
  const slug = slugify(a.title);
  const img = a.image || null;
  const newBild = img && img.available && img.src
    ? copyAssetFromPublic(img.src, 'medien/aktuelles', slug)
    : null;
  writeYaml(path.join(CONTENT_DIR, 'aktuelles', `${slug}.yaml`), {
    titel: a.title,
    datum: a.date,
    sortOrder: 10 + idx + 1,
    archiviert: true,
    kurztext: (a.paragraphs && a.paragraphs[0]) || '',
    absaetze: a.paragraphs || [],
    pdfLabel: '',
    pdfGroesse: '',
    linkLabel: '',
    linkHref: '',
    ...(newBild ? { bild: newBild } : {}),
    bildDateiname: img ? img.filename || '' : '',
    bildUnterschrift: img ? 'Ausstellungsraum Badstrasse 5 (Ortsmuseum)' : '',
  });
});

// 5. Migrate Galerie (5 categories)
galerie.categories.forEach((cat, idx) => {
  const slug = cat.slug;
  const bilder = cat.items.map((item) => {
    const newBild = item.available && item.src
      ? copyAssetFromPublic(item.src, 'medien/galerie', slug)
      : null;
    return {
      code: item.code || '',
      bildUnterschrift: item.caption || '',
      dateinameHinweis: item.filename || '',
      ...(newBild ? { bild: newBild } : {}),
    };
  });

  writeYaml(path.join(CONTENT_DIR, 'galerie', `${slug}.yaml`), {
    titel: cat.title,
    sortOrder: idx + 1,
    beschreibung: cat.description || '',
    bilder,
  });
});

// 6. Migrate Singletons under src/content/seiten/*.yaml
const statutenUrl = siteContent.statutenPdf
  ? copyAssetFromPublic(siteContent.statutenPdf.url, 'dokumente/seiten', null)
  : null;

writeYaml(path.join(CONTENT_DIR, 'seiten', 'startseite.yaml'), {
  siteName: siteContent.siteName,
  tagline: siteContent.tagline,
  email: siteContent.email,
  standDatum: siteContent.home.updated,
  ...(statutenUrl ? { statutenPdf: statutenUrl } : {}),
  statutenGroesse: siteContent.statutenPdf ? siteContent.statutenPdf.sizeFormatted : '',
  einleitung: siteContent.home.intro,
});

const ehrenBild = siteContent.vorstand.ehrenmitglied?.image?.available
  ? copyAssetFromPublic(siteContent.vorstand.ehrenmitglied.image.src, 'medien/seiten', null)
  : null;
const grpBild = siteContent.vorstand.gruppenbild?.available
  ? copyAssetFromPublic(siteContent.vorstand.gruppenbild.src, 'medien/seiten', null)
  : null;

writeYaml(path.join(CONTENT_DIR, 'seiten', 'vorstand.yaml'), {
  wahlHinweis: siteContent.vorstand.wahlHinweis,
  praesidentName: siteContent.vorstand.praesident.name,
  praesidentRolle: siteContent.vorstand.praesident.role,
  mitglieder: siteContent.vorstand.mitglieder.map((m) => ({ name: m.name, rolle: m.role })),
  revisoren: siteContent.vorstand.revisoren,
  ehrenmitgliedName: siteContent.vorstand.ehrenmitglied.name,
  ehrenmitgliedRolle: siteContent.vorstand.ehrenmitglied.role,
  ...(ehrenBild ? { ehrenmitgliedBild: ehrenBild } : {}),
  ...(grpBild ? { gruppenbild: grpBild } : {}),
  gruppenbildDateiname: siteContent.vorstand.gruppenbild?.filename || '',
});

writeYaml(path.join(CONTENT_DIR, 'seiten', 'mitgliedschaft.yaml'), {
  einleitung: siteContent.mitgliedschaft.wer,
  beitraegePunkte: siteContent.mitgliedschaft.beitraegePunkte,
  kategorien: siteContent.mitgliedschaft.beitraege,
  steuerbefreiung: siteContent.mitgliedschaft.steuerbefreiung,
});

writeYaml(path.join(CONTENT_DIR, 'seiten', 'ausstellungsraum.yaml'), {
  adresse: siteContent.ausstellungsraum.adresse,
  aktuell: siteContent.ausstellungsraum.aktuell,
  beschreibung: siteContent.ausstellungsraum.beschreibung,
  bilder: siteContent.ausstellungsraum.slots.map((s) => ({
    code: s.code,
    bildUnterschrift: s.caption,
    dateinameHinweis: s.filename,
  })),
});

writeYaml(path.join(CONTENT_DIR, 'seiten', 'presse.yaml'), {
  updated: presse.updated,
  medienmitteilungen: presse.medienmitteilungen,
  zeitungenIntro: presse.zeitungenIntro,
  gruppen: presse.gruppen.map((g) => ({
    medium: g.medium,
    eintraege: g.entries.map((e) => ({
      date: e.date,
      title: e.title,
      ...(e.pdf ? { pdf: copyAssetFromPublic(e.pdf.url, 'dokumente/seiten', null), pdfGroesse: e.pdf.sizeFormatted } : {}),
    })),
  })),
});

writeYaml(path.join(CONTENT_DIR, 'seiten', 'links.yaml'), {
  stadtIntro: siteContent.links.stadtIntro,
  partnerIntro: siteContent.links.partnerIntro,
  eintraege: siteContent.links.items.map((i) => ({
    name: i.name,
    beschreibung: i.description,
    url: i.url,
    gruppe: i.group,
  })),
});

writeYaml(path.join(CONTENT_DIR, 'seiten', 'kontakt.yaml'), siteContent.kontakt);

// 7. Remove legacy flat copies in public/dokumente/*.pdf, public/medien/projekte, public/medien/galerie/*.png
for (const entry of fs.readdirSync(path.join(PUBLIC_DIR, 'dokumente'))) {
  const full = path.join(PUBLIC_DIR, 'dokumente', entry);
  if (fs.statSync(full).isFile() && entry.endsWith('.pdf')) {
    fs.unlinkSync(full);
  }
}
fs.rmSync(path.join(PUBLIC_DIR, 'medien', 'projekte'), { recursive: true, force: true });
for (const entry of fs.readdirSync(path.join(PUBLIC_DIR, 'medien', 'galerie'))) {
  const full = path.join(PUBLIC_DIR, 'medien', 'galerie', entry);
  if (fs.statSync(full).isFile()) {
    fs.unlinkSync(full);
  }
}

console.log('Migration complete!');
for (const sub of ['aktuelles', 'geschichten', 'forschung', 'protokolle', 'galerie', 'seiten']) {
  const count = fs.readdirSync(path.join(CONTENT_DIR, sub)).length;
  console.log(`  src/content/${sub}: ${count} YAML files`);
}

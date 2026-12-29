import { getCollection, getEntry } from 'astro:content';

export interface StartseiteData {
  siteName: string;
  tagline: string;
  heroKicker?: string;
  heroTitel?: string;
  heroBeizeile?: string;
  heroBild?: string | null;
  ueberTitel?: string;
  aktuellesTitel?: string;
  vereinsdokumenteTitel?: string;
  kacheln?: Array<{
    untertitel: string;
    titel: string;
    beschreibung: string;
    href: string;
  }>;
  footerBeschreibung?: string;
  footerSpalte2Titel?: string;
  footerSpalte3Titel?: string;
  footerCopyright?: string;
  footerHinweis?: string;
  email: string;
  standDatum: string;
  statutenPdf?: string | null;
  statutenGroesse?: string;
  einleitung: string[];
}

export interface VorstandData {
  titel?: string;
  revisorenTitel?: string;
  ehrenmitgliedTitel?: string;
  wahlHinweis: string;
  praesidentName: string;
  praesidentRolle: string;
  mitglieder: Array<{ name: string; rolle: string }>;
  revisoren: string[];
  ehrenmitgliedName: string;
  ehrenmitgliedRolle: string;
  ehrenmitgliedBild?: string | null;
  gruppenbild?: string | null;
  gruppenbildDateiname?: string;
}

export interface MitgliedschaftData {
  titel?: string;
  werTitel?: string;
  beitragTitel?: string;
  spendenTitel?: string;
  beitrittTitel?: string;
  statutenTitel?: string;
  statutenHinweis?: string;
  einleitung: string[];
  beitraegePunkte: string[];
  kategorien: Array<{ kategorie: string; betrag: string }>;
  steuerbefreiung: string;
}

export interface GalerieBild {
  code?: string;
  bildUnterschrift?: string;
  dateinameHinweis?: string;
  bild?: string | null;
}

export interface AusstellungsraumData {
  titel?: string;
  galerieTitel?: string;
  adresse: string;
  aktuell: string;
  beschreibung: string;
  bilder: GalerieBild[];
}

export interface PresseData {
  titel?: string;
  mitteilungenTitel?: string;
  zeitungenTitel?: string;
  updated: string;
  medienmitteilungen: Array<{ date: string; title: string }>;
  zeitungenIntro: string;
  gruppen: Array<{
    medium: string;
    eintraege: Array<{
      date: string;
      title: string;
      pdf?: string | null;
      pdfGroesse?: string;
    }>;
  }>;
}

export interface LinksData {
  kicker?: string;
  titel?: string;
  stadtIntro: string;
  partnerIntro: string;
  eintraege: Array<{
    name: string;
    beschreibung: string;
    url: string;
    gruppe: 'stadt' | 'partner';
  }>;
}

export interface KontaktData {
  kicker?: string;
  titel?: string;
  ansprechpersonTitel?: string;
  bankTitel?: string;
  ansprechperson: string;
  strasse: string;
  ort: string;
  telefon: string;
  email: string;
  vereinsEmail: string;
  bank: string;
  iban: string;
}

export interface UebersichtenData {
  vereinKicker: string;
  vereinTitel: string;
  vereinIntro: string;
  vereinBereiche?: Array<{
    titel: string;
    beschreibung: string;
    href: string;
  }>;
  vereinStatutenTitel?: string;
  vereinStatutenHinweis?: string;
  aktuellesTitel: string;
  aktuellesAktivTitel: string;
  aktuellesArchivTitel: string;
  protokolleTitel: string;
  protokolleStand: string;
  protokolleIntro: string;
  protokolleSammelTitel: string;
  protokolleEinzelTitel: string;
  projekteKicker: string;
  projekteTitel: string;
  projekteGeschichtenUntertitel?: string;
  projekteGeschichtenTitel?: string;
  projekteGeschichtenIntro?: string;
  projekteGeschichtenPunkte?: string[];
  projekteForschungUntertitel?: string;
  projekteForschungTitel?: string;
  projekteForschungIntro?: string;
  projekteForschungPunkte?: string[];
  geschichtenTitel: string;
  forschungTitel: string;
  galerieKicker: string;
  galerieTitel: string;
  galerieIntro: string;
}

async function getSeitenEntry<T>(id: string): Promise<T> {
  const entry = await getEntry('seiten', id);
  if (!entry) {
    throw new Error(`Fehlender Content-Eintrag: src/content/seiten/${id}.yaml`);
  }
  return entry.data as unknown as T;
}

export const getStartseite = () => getSeitenEntry<StartseiteData>('startseite');
export const getVorstand = () => getSeitenEntry<VorstandData>('vorstand');
export const getMitgliedschaft = () => getSeitenEntry<MitgliedschaftData>('mitgliedschaft');
export const getAusstellungsraum = () => getSeitenEntry<AusstellungsraumData>('ausstellungsraum');
export const getPresse = () => getSeitenEntry<PresseData>('presse');
export const getLinks = () => getSeitenEntry<LinksData>('links');
export const getKontakt = () => getSeitenEntry<KontaktData>('kontakt');
export const getUebersichten = () => getSeitenEntry<UebersichtenData>('uebersichten');

export async function getAllAktuelles() {
  const entries = await getCollection('aktuelles');
  return entries.sort((a, b) => a.data.sortOrder - b.data.sortOrder);
}

export async function getAllGeschichten() {
  const entries = await getCollection('geschichten');
  return entries.sort((a, b) => a.data.sortOrder - b.data.sortOrder);
}

export async function getAllForschung() {
  const entries = await getCollection('forschung');
  return entries.sort((a, b) => a.data.sortOrder - b.data.sortOrder);
}

export async function getAllProtokolle() {
  const entries = await getCollection('protokolle');
  const sammelbaende = entries
    .filter((e) => e.data.typ === 'sammelband')
    .sort((a, b) => b.data.jahr - a.data.jahr);
  const einzelne = entries
    .filter((e) => e.data.typ === 'einzel')
    .sort((a, b) => b.data.jahr - a.data.jahr);
  return { sammelbaende, einzelne };
}

export async function getAllGalerien() {
  const entries = await getCollection('galerie');
  return entries.sort((a, b) => a.data.sortOrder - b.data.sortOrder);
}

export async function getGalerieBySlug(slug: string) {
  const entry = await getEntry('galerie', slug);
  if (!entry) {
    throw new Error(`Fehlende Galerie: src/content/galerie/${slug}.yaml`);
  }
  return entry;
}

export function toGalleryItems(bilder: GalerieBild[]) {
  return bilder.map((b) => ({
    code: b.code || '',
    filename: b.dateinameHinweis || '',
    caption: b.bildUnterschrift || '',
    available: Boolean(b.bild),
    src: b.bild || null,
  }));
}

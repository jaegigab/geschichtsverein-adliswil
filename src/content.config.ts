import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const pdfEntrySchema = z.object({
  label: z.string(),
  datei: z.string().nullable().optional(),
  groesse: z.string().optional().default(''),
});

const aktuelles = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/aktuelles' }),
  schema: z.object({
    titel: z.string(),
    datum: z.string(),
    sortOrder: z.number().default(10),
    archiviert: z.boolean().default(false),
    kurztext: z.string().optional().default(''),
    absaetze: z.array(z.string()).default([]),
    pdf: z.string().nullable().optional(),
    pdfLabel: z.string().optional().default(''),
    pdfGroesse: z.string().optional().default(''),
    linkLabel: z.string().optional().default(''),
    linkHref: z.string().optional().default(''),
    bild: z.string().nullable().optional(),
    bildDateiname: z.string().optional().default(''),
    bildUnterschrift: z.string().optional().default(''),
  }),
});

const geschichten = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/geschichten' }),
  schema: z.object({
    titel: z.string(),
    sortOrder: z.number().default(100),
    absaetze: z.array(z.string()).default([]),
    pdfs: z.array(pdfEntrySchema).default([]),
    bild: z.string().nullable().optional(),
    bildDateiname: z.string().optional().default(''),
  }),
});

const forschung = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/forschung' }),
  schema: z.object({
    titel: z.string(),
    sortOrder: z.number().default(10),
    absaetze: z.array(z.string()).default([]),
    pdfs: z.array(pdfEntrySchema).default([]),
    bild: z.string().nullable().optional(),
    bildDateiname: z.string().optional().default(''),
  }),
});

const protokolle = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/protokolle' }),
  schema: z.object({
    titel: z.string(),
    jahr: z.number(),
    typ: z.enum(['einzel', 'sammelband']).default('einzel'),
    originalLabel: z.string(),
    datei: z.string(),
    groesse: z.string().optional().default(''),
  }),
});

const galerieBildSchema = z.object({
  code: z.string().optional().default(''),
  bildUnterschrift: z.string().optional().default(''),
  dateinameHinweis: z.string().optional().default(''),
  bild: z.string().nullable().optional(),
});

const galerie = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/galerie' }),
  schema: z.object({
    titel: z.string(),
    sortOrder: z.number().default(10),
    beschreibung: z.string().optional().default(''),
    bilder: z.array(galerieBildSchema).default([]),
  }),
});

const seiten = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/seiten' }),
  schema: z.record(z.string(), z.unknown()),
});

export const collections = {
  aktuelles,
  geschichten,
  forschung,
  protokolle,
  galerie,
  seiten,
};

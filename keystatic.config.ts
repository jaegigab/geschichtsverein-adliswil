import { config, fields, collection, singleton } from '@keystatic/core';

export default config({
  storage: import.meta.env.DEV
    ? { kind: 'local' }
    : {
        kind: 'github',
        repo: {
          owner: 'jaegigab',
          name: 'geschichtsverein-adliswil',
        },
      },
  ui: {
    brand: {
      name: 'Geschichtsverein Adliswil',
    },
    navigation: {
      'Aktuelles & Projekte': ['aktuelles', 'geschichten', 'forschung', 'protokolle'],
      'Bildergalerien': ['galerie'],
      'Vereinsseiten': ['startseite', 'vorstand', 'mitgliedschaft', 'ausstellungsraum', 'presse', 'links', 'kontakt', 'uebersichten'],
    },
  },
  collections: {
    aktuelles: collection({
      label: 'Aktuelles',
      slugField: 'titel',
      path: 'src/content/aktuelles/*',
      format: { data: 'yaml' },
      schema: {
        titel: fields.slug({ name: { label: 'Titel' } }),
        datum: fields.text({ label: 'Datum / Zeitraum (z. B. 03 / 2025)' }),
        sortOrder: fields.integer({ label: 'Reihenfolge (kleiner = weiter oben)', defaultValue: 10 }),
        archiviert: fields.checkbox({ label: 'Archivierte Meldung (älter als 2024)', defaultValue: false }),
        kurztext: fields.text({ label: 'Kurztext (für Startseite)', multiline: true }),
        absaetze: fields.array(
          fields.text({ label: 'Absatz', multiline: true }),
          { label: 'Ausführliche Absätze' },
        ),
        pdf: fields.file({
          label: 'PDF-Anhang (optional)',
          directory: 'public/dokumente/aktuelles',
          publicPath: '/dokumente/aktuelles/',
        }),
        pdfLabel: fields.text({ label: 'PDF-Beschriftung' }),
        pdfGroesse: fields.text({ label: 'PDF-Dateigrösse (z. B. 162 KB)' }),
        linkLabel: fields.text({ label: 'Weiterführender Link-Text' }),
        linkHref: fields.text({ label: 'Weiterführender Link-Pfad (z. B. /ausstellungsraum)' }),
        bild: fields.image({
          label: 'Bild (optional)',
          directory: 'public/medien/aktuelles',
          publicPath: '/medien/aktuelles/',
        }),
        bildDateiname: fields.text({ label: 'Erwarteter Bild-Dateiname (falls Bild fehlt)' }),
        bildUnterschrift: fields.text({ label: 'Bildunterschrift' }),
      },
    }),

    geschichten: collection({
      label: 'Adliswiler Geschichten',
      slugField: 'titel',
      path: 'src/content/geschichten/*',
      format: { data: 'yaml' },
      schema: {
        titel: fields.slug({ name: { label: 'Titel' } }),
        sortOrder: fields.integer({ label: 'Reihenfolge', defaultValue: 100 }),
        absaetze: fields.array(
          fields.text({ label: 'Absatz', multiline: true }),
          { label: 'Textabsätze' },
        ),
        pdfs: fields.array(
          fields.object({
            label: fields.text({ label: 'Link-Text', defaultValue: 'Artikel im Browser lesen' }),
            datei: fields.file({
              label: 'PDF-Datei',
              directory: 'public/dokumente/geschichten',
              publicPath: '/dokumente/geschichten/',
            }),
            groesse: fields.text({ label: 'Dateigrösse (z. B. 72 KB)' }),
          }),
          {
            label: 'Zugehörige PDF-Dokumente',
            itemLabel: (props) => props.fields.label.value || 'PDF-Dokument',
          },
        ),
        bild: fields.image({
          label: 'Abbildung (optional)',
          directory: 'public/medien/geschichten',
          publicPath: '/medien/geschichten/',
        }),
        bildDateiname: fields.text({ label: 'Erwarteter Bild-Dateiname (falls Bild fehlt)' }),
      },
    }),

    forschung: collection({
      label: 'Forschungsprojekte',
      slugField: 'titel',
      path: 'src/content/forschung/*',
      format: { data: 'yaml' },
      schema: {
        titel: fields.slug({ name: { label: 'Titel' } }),
        sortOrder: fields.integer({ label: 'Reihenfolge', defaultValue: 10 }),
        absaetze: fields.array(
          fields.text({ label: 'Absatz', multiline: true }),
          { label: 'Textabsätze' },
        ),
        pdfs: fields.array(
          fields.object({
            label: fields.text({ label: 'Link-Text', defaultValue: 'Artikel im Browser lesen' }),
            datei: fields.file({
              label: 'PDF-Datei',
              directory: 'public/dokumente/forschung',
              publicPath: '/dokumente/forschung/',
            }),
            groesse: fields.text({ label: 'Dateigrösse (z. B. 1,00 MB)' }),
          }),
          {
            label: 'Zugehörige PDF-Dokumente',
            itemLabel: (props) => props.fields.label.value || 'PDF-Dokument',
          },
        ),
        bild: fields.image({
          label: 'Abbildung (optional)',
          directory: 'public/medien/forschung',
          publicPath: '/medien/forschung/',
        }),
        bildDateiname: fields.text({ label: 'Erwarteter Bild-Dateiname (falls Bild fehlt)' }),
      },
    }),

    protokolle: collection({
      label: 'GV-Protokolle',
      slugField: 'titel',
      path: 'src/content/protokolle/*',
      format: { data: 'yaml' },
      schema: {
        titel: fields.slug({ name: { label: 'Titel' } }),
        jahr: fields.integer({ label: 'Jahr', defaultValue: 2024 }),
        typ: fields.select({
          label: 'Typ',
          options: [
            { label: 'Einzelprotokoll', value: 'einzel' },
            { label: 'Gesamtband (mehrere Jahre)', value: 'sammelband' },
          ],
          defaultValue: 'einzel',
        }),
        originalLabel: fields.text({ label: 'Button-Text (z. B. GV Protokoll 2023)' }),
        datei: fields.file({
          label: 'PDF-Datei',
          directory: 'public/dokumente/protokolle',
          publicPath: '/dokumente/protokolle/',
          validation: { isRequired: true },
        }),
        groesse: fields.text({ label: 'Dateigrösse (z. B. 263 KB)' }),
      },
    }),

    galerie: collection({
      label: 'Galerie-Rubriken',
      slugField: 'titel',
      path: 'src/content/galerie/*',
      format: { data: 'yaml' },
      schema: {
        titel: fields.slug({ name: { label: 'Rubrik-Titel' } }),
        sortOrder: fields.integer({ label: 'Reihenfolge', defaultValue: 10 }),
        beschreibung: fields.text({ label: 'Beschreibung', multiline: true }),
        bilder: fields.array(
          fields.object({
            code: fields.text({ label: 'Archiv-Code (z. B. P01, G01)' }),
            bildUnterschrift: fields.text({ label: 'Bildunterschrift' }),
            dateinameHinweis: fields.text({ label: 'Erwarteter Dateiname (falls Bild fehlt)' }),
            bild: fields.image({
              label: 'Fotografie (wenn vorhanden)',
              directory: 'public/medien/galerie',
              publicPath: '/medien/galerie/',
            }),
          }),
          {
            label: 'Bilder & Platzhalter',
            itemLabel: (props) => {
              const c = props.fields.code.value;
              const u = props.fields.bildUnterschrift.value;
              return c ? `${c} – ${u || 'Ohne Titel'}` : u || 'Bildplatz';
            },
          },
        ),
      },
    }),
  },

  singletons: {
    startseite: singleton({
      label: 'Startseite & Allgemein',
      path: 'src/content/seiten/startseite',
      format: { data: 'yaml' },
      schema: {
        siteName: fields.text({ label: 'Vereinsname', defaultValue: 'Geschichtsverein Adliswil' }),
        tagline: fields.text({ label: 'Unterzeile im Kopf' }),
        heroKicker: fields.text({ label: 'Hero-Dachzeile' }),
        heroTitel: fields.text({ label: 'Hauptüberschrift (Startseite)' }),
        heroBeizeile: fields.text({ label: 'Hero-Beizeile (leer = ausgeblendet)' }),
        heroBild: fields.image({
          label: 'Hero-Titelbild (Startseite)',
          directory: 'public/medien/seiten',
          publicPath: '/medien/seiten/',
        }),
        ueberTitel: fields.text({ label: 'Überschrift «Über den Verein»' }),
        aktuellesTitel: fields.text({ label: 'Überschrift Seitenleiste «Aktuelles»' }),
        vereinsdokumenteTitel: fields.text({ label: 'Überschrift «Vereinsdokumente»' }),
        kacheln: fields.array(
          fields.object({
            untertitel: fields.text({ label: 'Kleine Dachzeile' }),
            titel: fields.text({ label: 'Kachel-Titel' }),
            beschreibung: fields.text({ label: 'Kurzbeschreibung', multiline: true }),
            href: fields.text({ label: 'Link-Ziel' }),
          }),
          {
            label: 'Startseiten-Kacheln',
            itemLabel: (props) => props.fields.titel.value || 'Kachel',
          },
        ),
        footerBeschreibung: fields.text({ label: 'Footer: Kurzbeschreibung links', multiline: true }),
        footerSpalte2Titel: fields.text({ label: 'Footer: Spaltentitel Mitte' }),
        footerSpalte3Titel: fields.text({ label: 'Footer: Spaltentitel Rechts' }),
        footerCopyright: fields.text({ label: 'Footer: Copyright-Zeile' }),
        footerHinweis: fields.text({ label: 'Footer: Hinweis unten rechts (leer = ausgeblendet)' }),
        email: fields.text({ label: 'Allgemeine E-Mail' }),
        standDatum: fields.text({ label: 'Stand der Website' }),
        statutenPdf: fields.file({
          label: 'Statuten (PDF)',
          directory: 'public/dokumente/seiten',
          publicPath: '/dokumente/seiten/',
        }),
        statutenGroesse: fields.text({ label: 'Statuten Dateigrösse' }),
        einleitung: fields.array(
          fields.text({ label: 'Absatz', multiline: true }),
          { label: 'Einleitungstext über den Verein' },
        ),
      },
    }),

    vorstand: singleton({
      label: 'Vorstand & Revisoren',
      path: 'src/content/seiten/vorstand',
      format: { data: 'yaml' },
      schema: {
        titel: fields.text({ label: 'Seitenüberschrift' }),
        revisorenTitel: fields.text({ label: 'Überschrift Revisoren' }),
        ehrenmitgliedTitel: fields.text({ label: 'Überschrift Ehrenmitglied' }),
        wahlHinweis: fields.text({ label: 'Wahlhinweis (z. B. GV vom 23. November 2021)' }),
        praesidentName: fields.text({ label: 'Präsident: Name' }),
        praesidentRolle: fields.text({ label: 'Präsident: Rolle' }),
        mitglieder: fields.array(
          fields.object({
            name: fields.text({ label: 'Name' }),
            rolle: fields.text({ label: 'Funktion' }),
          }),
          {
            label: 'Weitere Vorstandsmitglieder',
            itemLabel: (props) => `${props.fields.name.value || 'Mitglied'} (${props.fields.rolle.value || ''})`,
          },
        ),
        revisoren: fields.array(fields.text({ label: 'Name' }), { label: 'Rechnungsrevisoren' }),
        ehrenmitgliedName: fields.text({ label: 'Ehrenmitglied: Name' }),
        ehrenmitgliedRolle: fields.text({ label: 'Ehrenmitglied: Beschreibung' }),
        ehrenmitgliedBild: fields.image({
          label: 'Ehrenmitglied: Porträtfoto',
          directory: 'public/medien/seiten',
          publicPath: '/medien/seiten/',
        }),
        gruppenbild: fields.image({
          label: 'Gruppenfoto Vorstand (optional)',
          directory: 'public/medien/seiten',
          publicPath: '/medien/seiten/',
        }),
        gruppenbildDateiname: fields.text({ label: 'Erwarteter Dateiname Gruppenfoto' }),
      },
    }),

    mitgliedschaft: singleton({
      label: 'Mitgliedschaft',
      path: 'src/content/seiten/mitgliedschaft',
      format: { data: 'yaml' },
      schema: {
        titel: fields.text({ label: 'Seitenüberschrift' }),
        werTitel: fields.text({ label: 'Überschrift «Wer kann Mitglied werden?»' }),
        beitragTitel: fields.text({ label: 'Überschrift «Mitgliederbeitrag»' }),
        spendenTitel: fields.text({ label: 'Überschrift «Spenden und Steuerbefreiung»' }),
        beitrittTitel: fields.text({ label: 'Überschrift «Beitritt & Bankverbindung»' }),
        statutenTitel: fields.text({ label: 'Überschrift «Statuten»' }),
        statutenHinweis: fields.text({ label: 'Hinweis unter «Statuten»' }),
        einleitung: fields.array(fields.text({ label: 'Absatz', multiline: true }), { label: 'Einleitung' }),
        beitraegePunkte: fields.array(fields.text({ label: 'Aufzählungspunkt', multiline: true }), { label: 'Wie kann man beitragen?' }),
        kategorien: fields.array(
          fields.object({
            kategorie: fields.text({ label: 'Kategorie' }),
            betrag: fields.text({ label: 'Jahresbeitrag' }),
          }),
          {
            label: 'Mitgliederbeiträge',
            itemLabel: (props) => `${props.fields.kategorie.value || ''}: ${props.fields.betrag.value || ''}`,
          },
        ),
        steuerbefreiung: fields.text({ label: 'Hinweis zu Spenden & Steuerbefreiung', multiline: true }),
      },
    }),

    ausstellungsraum: singleton({
      label: 'Ausstellungsraum',
      path: 'src/content/seiten/ausstellungsraum',
      format: { data: 'yaml' },
      schema: {
        titel: fields.text({ label: 'Seitenüberschrift' }),
        galerieTitel: fields.text({ label: 'Überschrift Bildergalerie' }),
        adresse: fields.text({ label: 'Adresse' }),
        aktuell: fields.text({ label: 'Aktueller Hinweis', multiline: true }),
        beschreibung: fields.text({ label: 'Beschreibung', multiline: true }),
        bilder: fields.array(
          fields.object({
            code: fields.text({ label: 'Code' }),
            bildUnterschrift: fields.text({ label: 'Bildunterschrift' }),
            dateinameHinweis: fields.text({ label: 'Erwarteter Dateiname' }),
            bild: fields.image({
              label: 'Foto (wenn vorhanden)',
              directory: 'public/medien/seiten',
              publicPath: '/medien/seiten/',
            }),
          }),
          {
            label: 'Bildplätze Ausstellungsraum',
            itemLabel: (props) => `${props.fields.code.value || ''} – ${props.fields.bildUnterschrift.value || ''}`,
          },
        ),
      },
    }),

    presse: singleton({
      label: 'Presse & Mitteilungen',
      path: 'src/content/seiten/presse',
      format: { data: 'yaml' },
      schema: {
        titel: fields.text({ label: 'Seitenüberschrift' }),
        mitteilungenTitel: fields.text({ label: 'Überschrift Medienmitteilungen' }),
        zeitungenTitel: fields.text({ label: 'Überschrift Zeitungsberichte' }),
        updated: fields.text({ label: 'Stand' }),
        medienmitteilungen: fields.array(
          fields.object({
            date: fields.text({ label: 'Datum' }),
            title: fields.text({ label: 'Titel', multiline: true }),
          }),
          {
            label: 'Medienmitteilungen',
            itemLabel: (props) => `${props.fields.date.value || ''}: ${props.fields.title.value || ''}`,
          },
        ),
        zeitungenIntro: fields.text({ label: 'Einleitung Zeitungen', multiline: true }),
        gruppen: fields.array(
          fields.object({
            medium: fields.text({ label: 'Zeitung / Medium' }),
            eintraege: fields.array(
              fields.object({
                date: fields.text({ label: 'Datum' }),
                title: fields.text({ label: 'Titel / Beschreibung', multiline: true }),
                pdf: fields.file({
                  label: 'PDF-Bericht (optional)',
                  directory: 'public/dokumente/seiten',
                  publicPath: '/dokumente/seiten/',
                }),
                pdfGroesse: fields.text({ label: 'PDF-Dateigrösse' }),
              }),
              {
                label: 'Artikel',
                itemLabel: (props) => `${props.fields.date.value || ''} – ${props.fields.title.value || ''}`,
              },
            ),
          }),
          {
            label: 'Zeitungs-Gruppen',
            itemLabel: (props) => props.fields.medium.value || 'Medium',
          },
        ),
      },
    }),

    links: singleton({
      label: 'Links & Vernetzung',
      path: 'src/content/seiten/links',
      format: { data: 'yaml' },
      schema: {
        kicker: fields.text({ label: 'Dachzeile' }),
        titel: fields.text({ label: 'Seitenüberschrift' }),
        stadtIntro: fields.text({ label: 'Einleitung Stadt Adliswil', multiline: true }),
        partnerIntro: fields.text({ label: 'Einleitung Partnervereine', multiline: true }),
        eintraege: fields.array(
          fields.object({
            name: fields.text({ label: 'Name' }),
            beschreibung: fields.text({ label: 'Beschreibung', multiline: true }),
            url: fields.url({ label: 'Website-URL' }),
            gruppe: fields.select({
              label: 'Gruppe',
              options: [
                { label: 'Stadt Adliswil', value: 'stadt' },
                { label: 'Partnerorganisation', value: 'partner' },
              ],
              defaultValue: 'partner',
            }),
          }),
          {
            label: 'Verlinkte Organisationen',
            itemLabel: (props) => props.fields.name.value || 'Link',
          },
        ),
      },
    }),

    kontakt: singleton({
      label: 'Kontakt & Bankverbindung',
      path: 'src/content/seiten/kontakt',
      format: { data: 'yaml' },
      schema: {
        kicker: fields.text({ label: 'Dachzeile' }),
        titel: fields.text({ label: 'Seitenüberschrift' }),
        ansprechpersonTitel: fields.text({ label: 'Überschrift Ansprechperson' }),
        bankTitel: fields.text({ label: 'Überschrift Bankverbindung' }),
        ansprechperson: fields.text({ label: 'Ansprechperson' }),
        strasse: fields.text({ label: 'Strasse' }),
        ort: fields.text({ label: 'PLZ / Ort' }),
        telefon: fields.text({ label: 'Telefon' }),
        email: fields.text({ label: 'E-Mail Ansprechperson' }),
        vereinsEmail: fields.text({ label: 'Allgemeine Vereins-E-Mail' }),
        bank: fields.text({ label: 'Bank' }),
        iban: fields.text({ label: 'IBAN' }),
      },
    }),

    uebersichten: singleton({
      label: 'Überschriften & Übersichtsseiten',
      path: 'src/content/seiten/uebersichten',
      format: { data: 'yaml' },
      schema: {
        vereinKicker: fields.text({ label: 'Verein: Dachzeile' }),
        vereinTitel: fields.text({ label: 'Verein: Überschrift' }),
        vereinIntro: fields.text({ label: 'Verein: Einleitung', multiline: true }),
        vereinBereiche: fields.array(
          fields.object({
            titel: fields.text({ label: 'Titel' }),
            beschreibung: fields.text({ label: 'Beschreibung', multiline: true }),
            href: fields.text({ label: 'Link-Ziel' }),
          }),
          {
            label: 'Verein: Bereichskarten',
            itemLabel: (props) => props.fields.titel.value || 'Bereich',
          },
        ),
        vereinStatutenTitel: fields.text({ label: 'Verein: Statuten-Überschrift' }),
        vereinStatutenHinweis: fields.text({ label: 'Verein: Statuten-Hinweis' }),
        aktuellesTitel: fields.text({ label: 'Aktuelles: Seitenüberschrift' }),
        aktuellesAktivTitel: fields.text({ label: 'Aktuelles: Abschnitt aktive Meldungen' }),
        aktuellesArchivTitel: fields.text({ label: 'Aktuelles: Abschnitt archivierte Meldungen' }),
        protokolleTitel: fields.text({ label: 'Protokolle: Seitenüberschrift' }),
        protokolleStand: fields.text({ label: 'Protokolle: Stand-Badge' }),
        protokolleIntro: fields.text({ label: 'Protokolle: Einleitung', multiline: true }),
        protokolleSammelTitel: fields.text({ label: 'Protokolle: Überschrift Gesamtbände' }),
        protokolleEinzelTitel: fields.text({ label: 'Protokolle: Überschrift Einzelprotokolle' }),
        projekteKicker: fields.text({ label: 'Projekte: Dachzeile' }),
        projekteTitel: fields.text({ label: 'Projekte: Seitenüberschrift' }),
        projekteGeschichtenUntertitel: fields.text({ label: 'Projekte: Dachzeile Geschichten' }),
        projekteGeschichtenTitel: fields.text({ label: 'Projekte: Titel Geschichten' }),
        projekteGeschichtenIntro: fields.text({ label: 'Projekte: Einleitung Geschichten', multiline: true }),
        projekteGeschichtenPunkte: fields.array(fields.text({ label: 'Punkt' }), { label: 'Projekte: Liste Geschichten' }),
        projekteForschungUntertitel: fields.text({ label: 'Projekte: Dachzeile Forschung' }),
        projekteForschungTitel: fields.text({ label: 'Projekte: Titel Forschung' }),
        projekteForschungIntro: fields.text({ label: 'Projekte: Einleitung Forschung', multiline: true }),
        projekteForschungPunkte: fields.array(fields.text({ label: 'Punkt' }), { label: 'Projekte: Liste Forschung' }),
        geschichtenTitel: fields.text({ label: 'Adliswiler Geschichten: Seitenüberschrift' }),
        forschungTitel: fields.text({ label: 'Forschungsprojekte: Seitenüberschrift' }),
        galerieKicker: fields.text({ label: 'Galerie: Dachzeile' }),
        galerieTitel: fields.text({ label: 'Galerie: Seitenüberschrift' }),
        galerieIntro: fields.text({ label: 'Galerie: Einleitung', multiline: true }),
      },
    }),
  },
});

# Geschichtsverein Adliswil (`geschichtsverein.ch`)

Neuaufbau der Website des Geschichtsvereins Adliswil mit **Astro** und **Cloudflare Workers Static Assets** aus den geretteten Archiven (Wayback Machine & Duda-CDN).

## Lokale Entwicklung

```bash
npm install
npm run dev       # Lokaler Entwicklungsserver (http://localhost:4321)
npm run check     # Astro & TypeScript Prüfung
npm run build     # Produktions-Build nach dist/
npm run preview   # Lokale Vorschau inkl. Cloudflare Worker (wrangler dev)
```

## Suchmaschinen-Sperre (`noindex`) vor dem Go-Live

Aktuell ist die Website dreifach vor Suchmaschinen geschützt:
1. `<meta name="robots" content="noindex, nofollow" />` in `src/layouts/BaseLayout.astro`
2. `Disallow: /` in `public/robots.txt`
3. `X-Robots-Tag: noindex, nofollow` in `public/_headers` (schützt auch PDFs unter `/dokumente/`)

**Für den offiziellen Go-Live:**
- Die Zeile `<meta name="robots" ... />` in `src/layouts/BaseLayout.astro` entfernen.
- `public/robots.txt` auf `Allow: /` + `Sitemap: https://www.geschichtsverein.ch/sitemap-index.xml` umstellen.
- Den `X-Robots-Tag`-Block aus `public/_headers` entfernen.

## Fehlende Bilder nachreichen

In den Galerien und Beiträgen zeigen Platzhalter mit **«Bild fehlt»** den erwarteten Dateinamen an.
- Gerettete Bilder liegen unter `public/medien/galerie/` bzw. `public/medien/projekte/`.
- Die Metadaten (Dateiname, Bildunterschrift, `available: true/false`, `src`) stehen in `src/data/galerie.json`, `src/data/geschichten.json` und `src/data/forschung.json`.
- Sobald fehlende Fotos vorliegen, können sie in `public/medien/` abgelegt und in der jeweiligen JSON-Datei auf `"available": true` + `"src": "/medien/..."` gesetzt werden.

## Kontaktformular scharf schalten

Der Endpoint `src/pages/api/kontakt.ts` unterstützt wahlweise:
1. **Resend API:** Cloudflare Worker Secret `RESEND_API_KEY` (sowie optional `CONTACT_TO_EMAIL` und `CONTACT_FROM_EMAIL`) hinterlegen.
2. **Cloudflare Email Service:** `send_email`-Binding `EMAIL` in `wrangler.jsonc` konfigurieren.
3. **Spam-Schutz (optional):** Cloudflare Turnstile mit `PUBLIC_TURNSTILE_SITE_KEY` und Secret `TURNSTILE_SECRET_KEY`.

Solange kein Mail-Versand-Schlüssel gesetzt ist, zeigt das Formular nach der Prüfung automatisch einen vorbereiteten `mailto:`-Link als Fallback.

## Automatisiertes Deployment auf Cloudflare Workers

1. Im Cloudflare Dashboard unter **Workers & Pages → Create → Import a repository** dieses GitHub-Repository verbinden:
   - **Build command:** `npm run build`
   - **Deploy command:** `npx wrangler deploy`
2. Alternativ per GitHub Actions (`.github/workflows/ci-deploy.yml`): Repository-Secrets `CLOUDFLARE_API_TOKEN` und `CLOUDFLARE_ACCOUNT_ID` sowie Repository-Variable `CLOUDFLARE_DEPLOY_ENABLED=true` setzen.

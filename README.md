# Geschichtsverein Adliswil (`geschichtsverein.ch`)

Neuaufbau der Website des Geschichtsvereins Adliswil mit **Astro**, **Keystatic CMS** und **Cloudflare Workers Static Assets** aus den geretteten Archiven (Wayback Machine & Duda-CDN).

## Lokale Entwicklung & Redaktion

```bash
npm install
npm run dev       # Lokaler Entwicklungsserver (http://localhost:4321)
npm run check     # Astro & TypeScript Prüfung
npm run build     # Produktions-Build nach dist/
npm run preview   # Lokale Vorschau inkl. Cloudflare Worker (wrangler dev)
```

## Redaktionsmodus (Click-to-Edit CMS mit Magic-Link)

Zusätzlich zu Keystatic enthält die Website einen eigenen, direkt im Layout bedienbaren **Redaktionsmodus** (Link *Redaktion* unten im Footer bzw. unter `/redaktion`):

- **Ohne Passwort & ohne GitHub-Konto:** Berechtigte Personen geben ihre E-Mail-Adresse ein, klicken auf den Anmeldelink in ihrem Postfach (15 Minuten gültig) und können Texte direkt anklicken, «Bild fehlt»-Platzhalter per Klick mit Fotos füllen (inkl. automatischer Verkleinerung im Browser) und über **«+ Neuer Inhalt»** neue Meldungen, GV-Protokolle (PDF), Geschichten, Forschungsprojekte oder Galerie-Fotos erfassen.
- **Lokal sofort testbar:** `npm run dev` starten und **http://127.0.0.1:4321/redaktion** öffnen. Im lokalen Dev-Modus erscheint ohne E-Mail-Server direkt ein anklickbarer Test-Anmeldelink; Änderungen werden unmittelbar in `src/content/` und `public/` gespeichert (100 % kompatibel mit Keystatic).
- **Live-Betrieb auf Cloudflare Workers:** Einmalig diese 4 Secrets in Cloudflare Workers hinterlegen (alle Änderungen landen als sauberer, atomarer Commit mit E-Mail-Adresse im GitHub-Repo und lösen den automatischen Rebuild in ca. 45–60 Sekunden aus):
  - `CMS_ALLOWED_EMAILS` — kommagetrennte Liste der freigeschalteten E-Mail-Adressen (z. B. `praesident@geschichtsverein.ch,aktuar@geschichtsverein.ch`)
  - `CMS_SESSION_SECRET` — zufällige Zeichenkette (mind. 32 Zeichen) zum Signieren der Anmeldelinks und Sitzungs-Cookies
  - `CMS_GITHUB_TOKEN` — Fine-Grained GitHub PAT mit `Contents: Read and write` für `jaegigab/geschichtsverein-adliswil`
  - `RESEND_API_KEY` (oder Cloudflare Email Service Binding `EMAIL` + optional `CONTACT_FROM_EMAIL`) für den Versand der Magic-Link-E-Mails

## Inhalte pflegen mit Keystatic CMS

Alle Inhalte liegen strukturiert als YAML-Dateien in `src/content/` (Texte) sowie als PDFs/Bilder unter `public/dokumente/` und `public/medien/`:

- **Lokal (sofort ohne Login):** `npm run dev` starten und im Browser **http://127.0.0.1:4321/keystatic** öffnen. Änderungen werden direkt in `src/content/` und `public/` gespeichert und können danach per Git gepusht werden.
- **Fehlende Galerie-Bilder ergänzen:** In Keystatic unter **Galerie-Rubriken** die jeweilige Rubrik (z. B. *Personen*, *Gebäude*) öffnen, beim gewünschten Eintrag das Foto hochladen und speichern – der «Bild fehlt»-Platzhalter wird automatisch durch das echte Foto ersetzt.
- **Online-Redaktion auf Cloudflare Workers (GitHub-Modus):** Sobald im Live-Betrieb direkt über `https://<domain>/keystatic` editiert werden soll, einmalig eine GitHub App für `jaegigab/geschichtsverein-adliswil` verknüpfen und diese 4 Variablen in Cloudflare Workers setzen:
  - `KEYSTATIC_GITHUB_CLIENT_ID`
  - `KEYSTATIC_GITHUB_CLIENT_SECRET`
  - `KEYSTATIC_SECRET`
  - `PUBLIC_KEYSTATIC_GITHUB_APP_SLUG`

## Hosting-Unabhängigkeit (Cloudflare oder Schweizer Provider)

- **Cloudflare Workers (aktuelles Auto-Deploy):** `npm run build` + `npx wrangler deploy` (oder automatisch über Cloudflare Workers Builds bei jedem Push auf `main`).
- **Wechsel zu einem Schweizer Webhoster (z. B. Hostpoint, Cyon):** Alle öffentlichen Seiten werden vollständig vorgerendert und liegen nach `npm run build` als reines statisches HTML/CSS/JS/PDF-Paket im Ordner **`dist/client/`**. Dieser Ordner kann direkt auf jeden Standard-Webserver hochgeladen werden; für das Kontaktformular und das Online-CMS braucht es dort nur ggf. einen eigenen PHP/Mail-Endpunkt bzw. weiterhin das lokale Keystatic + Git-Deploy.

## Suchmaschinen-Sperre (`noindex`) vor dem Go-Live

Aktuell ist die Website dreifach vor Suchmaschinen geschützt:
1. `<meta name="robots" content="noindex, nofollow" />` in `src/layouts/BaseLayout.astro`
2. `Disallow: /` in `public/robots.txt`
3. `X-Robots-Tag: noindex, nofollow` in `public/_headers` (schützt auch PDFs unter `/dokumente/`)

**Für den offiziellen Go-Live:**
- Die Zeile `<meta name="robots" ... />` in `src/layouts/BaseLayout.astro` entfernen.
- `public/robots.txt` auf `Allow: /` + `Sitemap: https://www.geschichtsverein.ch/sitemap-index.xml` umstellen.
- Den `X-Robots-Tag`-Block aus `public/_headers` entfernen.

## Kontaktformular scharf schalten

Der Endpoint `src/pages/api/kontakt.ts` unterstützt wahlweise:
1. **Resend API:** Cloudflare Worker Secret `RESEND_API_KEY` (sowie optional `CONTACT_TO_EMAIL` und `CONTACT_FROM_EMAIL`) hinterlegen.
2. **Cloudflare Email Service:** `send_email`-Binding `EMAIL` in `wrangler.jsonc` konfigurieren.
3. **Spam-Schutz (optional):** Cloudflare Turnstile mit `PUBLIC_TURNSTILE_SITE_KEY` und Secret `TURNSTILE_SECRET_KEY`.

Solange kein Mail-Versand-Schlüssel gesetzt ist, zeigt das Formular nach der Prüfung automatisch einen vorbereiteten `mailto:`-Link als Fallback.

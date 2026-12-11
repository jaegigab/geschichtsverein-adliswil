#!/usr/bin/env python3
"""
Phase 2 importer: reads _archive/ (read-only) and populates:
  - public/dokumente/*.pdf
  - public/medien/...
  - public/favicon.{ico,png}
  - src/data/{geschichten,forschung,protokolle,presse,galerie,siteContent}.json
"""

import html
import json
import os
import re
import shutil
import unicodedata
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent.parent
ARCHIVE = ROOT / "_archive"
PAGES = ARCHIVE / "pages"
ARCH_PDFS = ARCHIVE / "assets" / "pdfs"
ARCH_IMGS = ARCHIVE / "assets" / "images"
ARCH_OTHER = ARCHIVE / "assets" / "other"

PUB_DOCS = ROOT / "public" / "dokumente"
PUB_MEDIA = ROOT / "public" / "medien"
PUB_PROJEKTE = PUB_MEDIA / "projekte"
PUB_GALERIE = PUB_MEDIA / "galerie"
DATA_DIR = ROOT / "src" / "data"


def clean_text(s: str) -> str:
    s = html.unescape(s)
    s = s.replace("\u200b", "").replace("\xa0", " ")
    s = re.sub(r"[ \t\r\n]+", " ", s)
    return s.strip()


def strip_tags(fragment: str) -> str:
    txt = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", fragment, flags=re.I | re.S)
    txt = re.sub(r"<[^>]+>", " ", txt)
    return clean_text(txt)


def fmt_size(num_bytes: int) -> str:
    if num_bytes < 1024:
        return f"{num_bytes} B"
    if num_bytes < 1024 * 1024:
        return f"{round(num_bytes / 1024)} KB"
    return f"{num_bytes / (1024 * 1024):.2f} MB".replace(".", ",")


def ascii_pdf_name(src_name: str) -> str:
    # Normalize umlauts and weird chars into clean ASCII filename
    n = unicodedata.normalize("NFC", unquote(src_name))
    repl = {"ä": "ae", "ö": "oe", "ü": "ue", "Ä": "Ae", "Ö": "Oe", "Ü": "Ue", "ß": "ss"}
    for k, v in repl.items():
        n = n.replace(k, v)
    n = re.sub(r"[^a-zA-Z0-9._-]+", "_", n)
    return n


def copy_media_and_pdfs():
    PUB_DOCS.mkdir(parents=True, exist_ok=True)
    PUB_PROJEKTE.mkdir(parents=True, exist_ok=True)
    PUB_GALERIE.mkdir(parents=True, exist_ok=True)
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Copy PDFs and build lookup map by original stem/name (including umlaut variants)
    pdf_lookup: dict[str, dict] = {}
    for p in sorted(ARCH_PDFS.glob("*.pdf")):
        dest_name = ascii_pdf_name(p.name)
        dest = PUB_DOCS / dest_name
        shutil.copy2(p, dest)
        info = {
            "filename": dest_name,
            "url": f"/dokumente/{dest_name}",
            "bytes": dest.stat().st_size,
            "sizeFormatted": fmt_size(dest.stat().st_size),
        }
        pdf_lookup[p.name.lower()] = info
        pdf_lookup[dest_name.lower()] = info
        # Also map URL-decoded / umlaut-stripped prefix (e.g. 11858372-...)
        m_id = re.match(r"^(\d+)-", p.name)
        if m_id:
            pdf_lookup[f"id:{m_id.group(1)}"] = info

    # 2. Copy core images
    shutil.copy2(ARCH_IMGS / "11883368-Logo_tp-e4da3.png", PUB_MEDIA / "logo.png")
    shutil.copy2(ARCH_IMGS / "Adliswil202607.jpg", PUB_MEDIA / "banner-adliswil.jpg")
    shutil.copy2(ARCH_IMGS / "download.jpg", PUB_MEDIA / "banner-historisch.jpg")
    shutil.copy2(ARCH_IMGS / "FavIcon__7.png", ROOT / "public" / "favicon.png")
    shutil.copy2(ARCH_OTHER / "site_favicon_16_1724746560905.ico", ROOT / "public" / "favicon.ico")

    # Project & board images
    proj_files = [
        "11852540-FP_01-c51ce.w1024.png",
        "11852546-FP_02-6512b.w1024.png",
        "11855984-pixbind-e4da3.jpg",
    ]
    copied_images: dict[str, str] = {}
    for fn in proj_files:
        src = ARCH_IMGS / fn
        if src.exists():
            shutil.copy2(src, PUB_PROJEKTE / fn)
            copied_images[fn] = f"/medien/projekte/{fn}"
            m_id = re.match(r"^(\d+)-", fn)
            if m_id:
                copied_images[f"id:{m_id.group(1)}"] = f"/medien/projekte/{fn}"

    # Gallery P* images
    for src in sorted(ARCH_IMGS.glob("118568*-P*.w1024.png")):
        shutil.copy2(src, PUB_GALERIE / src.name)
        copied_images[src.name] = f"/medien/galerie/{src.name}"
        m_id = re.match(r"^(\d+)-", src.name)
        if m_id:
            copied_images[f"id:{m_id.group(1)}"] = f"/medien/galerie/{src.name}"

    return pdf_lookup, copied_images


def resolve_pdf(href: str, pdf_lookup: dict[str, dict]) -> dict | None:
    base = unquote(href.split("/")[-1].split("?")[0])
    low = base.lower()
    if low in pdf_lookup:
        return pdf_lookup[low]
    asc = ascii_pdf_name(base).lower()
    if asc in pdf_lookup:
        return pdf_lookup[asc]
    m_id = re.match(r"^(\d+)-", base)
    if m_id and f"id:{m_id.group(1)}" in pdf_lookup:
        return pdf_lookup[f"id:{m_id.group(1)}"]
    return None


def resolve_image(src_path: str, copied_images: dict[str, str]) -> dict:
    raw_name = unquote(src_path.split("/")[-1].split("?")[0])
    # Check exact name or ID prefix
    if raw_name in copied_images:
        return {"filename": raw_name, "src": copied_images[raw_name], "available": True}
    m_id = re.match(r"^(\d+)-", raw_name)
    if m_id and f"id:{m_id.group(1)}" in copied_images:
        url = copied_images[f"id:{m_id.group(1)}"]
        return {"filename": raw_name, "src": url, "available": True}
    return {"filename": raw_name, "src": None, "available": False}


def extract_accordion_items(html_path: Path, pdf_lookup: dict, copied_images: dict) -> list[dict]:
    s = html_path.read_text(encoding="utf-8", errors="replace")
    parts = re.split(r'<div id="diy-section-\d+">', s)[1:]
    items = []
    for idx, part in enumerate(parts):
        # Cut off trailing script or closing accordion wrapper on last item
        if idx == len(parts) - 1:
            end_m = re.search(r'<script|id="footer"', part, re.I)
            if end_m:
                part = part[:end_m.start()]

        h3_m = re.search(r"<h3>(.*?)</h3>", part, re.S)
        title = strip_tags(h3_m.group(1)) if h3_m else f"Beitrag {idx+1}"
        # Fix stray trailing quote in "Das Flüchtlingsauffanglager Adliswil (1942-1945)\""
        title = title.rstrip('"').strip() if title.endswith(')"') else title

        body_html = part[h3_m.end():] if h3_m else part

        # Extract images (exclude /gfx/fileTypes icons)
        imgs = []
        seen_img = set()
        for m in re.finditer(r'src="(/var/m_a/[^"]+)"', body_html):
            img_info = resolve_image(m.group(1), copied_images)
            if img_info["filename"] not in seen_img:
                seen_img.add(img_info["filename"])
                imgs.append(img_info)

        # Also check image links (e.g. plan1925)
        for m in re.finditer(r'href="([^"]+\.(?:gif|jpg|jpeg|png))"', body_html, re.I):
            u = m.group(1)
            if "/gfx/" in u:
                continue
            img_info = resolve_image(u, copied_images)
            if img_info["filename"] not in seen_img and "plan1925" in img_info["filename"]:
                seen_img.add(img_info["filename"])
                imgs.append(img_info)

        # Extract PDF links, deduplicating by resolved PDF URL
        pdfs = []
        seen_pdf_urls = set()
        for m in re.finditer(r'<a\b[^>]*href="([^"]+\.pdf)"[^>]*>(.*?)</a>', body_html, re.I | re.S):
            href, inner = m.group(1), m.group(2)
            label = strip_tags(inner)
            if not label:
                # Skip pure icon links unless there's no text link
                continue
            resolved = resolve_pdf(href, pdf_lookup)
            if resolved and resolved["url"] not in seen_pdf_urls:
                seen_pdf_urls.add(resolved["url"])
                pdfs.append({
                    "label": label,
                    "url": resolved["url"],
                    "filename": resolved["filename"],
                    "sizeFormatted": resolved["sizeFormatted"],
                })

        # Fallback if a PDF only had an icon link
        for m in re.finditer(r'<a\b[^>]*href="([^"]+\.pdf)"[^>]*>', body_html, re.I):
            resolved = resolve_pdf(m.group(1), pdf_lookup)
            if resolved and resolved["url"] not in seen_pdf_urls:
                seen_pdf_urls.add(resolved["url"])
                pdfs.append({
                    "label": "Artikel im Browser lesen",
                    "url": resolved["url"],
                    "filename": resolved["filename"],
                    "sizeFormatted": resolved["sizeFormatted"],
                })

        # Extract text paragraphs from freetextarea blocks (excluding PDF button labels)
        paragraphs = []
        for ft in re.finditer(r'<div class="freetextarea">(.*?)<div class="clear">', body_html, re.S):
            ft_html = ft.group(1)
            # Remove anchor tags pointing to PDFs or /gfx/ links so button text doesn't clutter prose
            ft_clean = re.sub(r'<a\b[^>]*href="[^"]*(?:\.pdf|plan1925)[^"]*"[^>]*>.*?</a>', "", ft_html, flags=re.I | re.S)
            # Split by block tags / <br>
            blocks = re.split(r"</(?:div|p|li)>|<br\s*/?>", ft_clean, flags=re.I)
            for b in blocks:
                t = strip_tags(b)
                if not t or t in ("Artikel im Browser lesen", "Karte im Browser ansehen"):
                    continue
                if t not in paragraphs:
                    paragraphs.append(t)

        items.append({
            "id": re.sub(r"[^a-z0-9]+", "-", title.lower().replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss")).strip("-")[:60] or f"beitrag-{idx+1}",
            "title": title,
            "paragraphs": paragraphs,
            "pdfs": pdfs,
            "images": imgs,
        })
    return items


def extract_protokolle(pdf_lookup: dict) -> dict:
    # Combine protokolle.html (2024-04-14) and protokolle.shtml.html (2023-09-29, which has 2006-2023 combined PDF)
    html24 = (PAGES / "protokolle.html").read_text(encoding="utf-8", errors="replace")
    html23 = (PAGES / "protokolle.shtml.html").read_text(encoding="utf-8", errors="replace")

    sammelbaende = []
    einzelne = []
    seen = set()

    for source_html in [html24, html23]:
        for m in re.finditer(r'<a\b[^>]*href="([^"]+\.pdf)"[^>]*>(.*?)</a>', source_html, re.I | re.S):
            href, inner = m.group(1), strip_tags(m.group(2))
            if "statuten" in href.lower() or not inner:
                continue
            resolved = resolve_pdf(href, pdf_lookup)
            if not resolved or resolved["url"] in seen:
                continue
            seen.add(resolved["url"])
            if "2006_202" in resolved["filename"] or "2006-202" in inner:
                label = "GV-Protokolle mit Tätigkeitsberichten 2006–2023 (Gesamtband)" if "2023" in resolved["filename"] else "GV-Protokolle mit Tätigkeitsberichten 2006–2022 (Gesamtband)"
                sammelbaende.append({
                    "title": label,
                    "originalLabel": inner,
                    "url": resolved["url"],
                    "filename": resolved["filename"],
                    "sizeFormatted": resolved["sizeFormatted"],
                })
            else:
                yr_m = re.search(r"(20\d\d)", inner) or re.search(r"(20\d\d)", resolved["filename"])
                year = int(yr_m.group(1)) if yr_m else 0
                einzelne.append({
                    "year": year,
                    "title": f"Protokoll der Generalversammlung {year}" if year else inner,
                    "originalLabel": inner,
                    "url": resolved["url"],
                    "filename": resolved["filename"],
                    "sizeFormatted": resolved["sizeFormatted"],
                })

    einzelne.sort(key=lambda x: x["year"], reverse=True)
    # Note: on 2024-04-14 page, "GV Protokoll 2024" link actually pointed to the 2006-2022 PDF in HomepageTool; mark clearly
    return {
        "updated": "07.04.2024",
        "note": "Die Protokolle der Generalversammlungen (inkl. Tätigkeitsberichten) sind öffentlich zugänglich.",
        "sammelbaende": sorted(sammelbaende, key=lambda x: x["title"], reverse=True),
        "einzelne": einzelne,
    }


def extract_galerie(copied_images: dict) -> dict:
    s = (PAGES / "galerie.html").read_text(encoding="utf-8", errors="replace")
    personen = []
    gebaeude = []
    seen = set()

    for m in re.finditer(r'<a[^>]+href="(/var/m_a/[^"]+)"[^>]*title="([^"]*)"[^>]*>', s, re.I):
        href, raw_title = m.group(1), clean_text(m.group(2))
        if href in seen:
            continue
        seen.add(href)
        img_info = resolve_image(href, copied_images)
        fname = img_info["filename"]

        # Try to find dimensions from matching img tag
        dim_m = re.search(rf'data-original="{re.escape(href)}"[^>]*data-width\s*=\s*"(\d+)"[^>]*data-height\s*=\s*"(\d+)"', s)
        width = int(dim_m.group(1)) if dim_m else 1024
        height = int(dim_m.group(2)) if dim_m else 768

        # Extract code e.g. P01, G01, Ü01
        code_m = re.search(r"-([PGÜ]{1,2}\d+|GP\d+)-", fname)
        code = code_m.group(1) if code_m else ""

        entry = {
            "code": code,
            "filename": fname,
            "caption": raw_title,
            "width": width,
            "height": height,
            "available": img_info["available"],
            "src": img_info["src"],
        }
        if "-P" in fname:
            personen.append(entry)
        else:
            gebaeude.append(entry)

    def make_placeholders(prefix: str, count: int) -> list[dict]:
        return [
            {
                "code": f"{prefix}{i:02d}",
                "filename": f"{prefix.lower()}-{i:02d}.jpg",
                "caption": "Fotografie aus dieser Rubrik (noch nicht im Archiv vorhanden)",
                "width": 4,
                "height": 3,
                "available": False,
                "src": None,
            }
            for i in range(1, count + 1)
        ]

    return {
        "updated": "07.05.2023",
        "categories": [
            {
                "slug": "personen",
                "title": "Personen",
                "description": "Historische Porträts, Vereins-, Sport- und Dorfturnier-Aufnahmen aus Adliswil.",
                "items": personen,
            },
            {
                "slug": "gebaeude",
                "title": "Gebäude",
                "description": "Ortsansichten, Strassenzüge, Brücken und markante Bauten in Adliswil.",
                "items": gebaeude,
            },
            {
                "slug": "50-jahre-parlament-adliswil",
                "title": "50 Jahre Parlament Adliswil",
                "description": "Bilddokumentation zum 50-Jahr-Jubiläum des Grossen Gemeinderats Adliswil (1974–2024).",
                "items": make_placeholders("PARL", 6),
            },
            {
                "slug": "exkursionen-stadtrundgaenge",
                "title": "Exkursionen & Stadtrundgänge",
                "description": "Impressionen von historischen Stadtrundgängen und Vereins-Exkursionen.",
                "items": make_placeholders("EXK", 6),
            },
            {
                "slug": "gebaeude-im-wandel-der-zeit",
                "title": "Gebäude im Wandel der Zeit",
                "description": "Historische und heutige Ansichten Adliswiler Gebäude im Vergleich.",
                "items": make_placeholders("WANDEL", 6),
            },
        ],
    }


def extract_presse(pdf_lookup: dict) -> dict:
    s = (PAGES / "forschungsprojekte-copy-1.shtml.html").read_text(encoding="utf-8", errors="replace")
    zsz_pdf = resolve_pdf("12053876-ZSZ_221228-c51ce.pdf", pdf_lookup)
    return {
        "updated": "08.12.2023",
        "medienmitteilungen": [
            {
                "date": "September 2013",
                "title": "Vierter Historischer Stadtrundgang: Beizentour",
            },
            {
                "date": "23. März 2010",
                "title": "Generalversammlung: Heinz Binder neuer Präsident des Geschichtsvereins",
            },
        ],
        "zeitungenIntro": "Die Adliswiler Bevölkerung kann sich im Wesentlichen über ihre Wohngemeinde in zwei verschiedenen Zeitungen informieren: «Sihltaler» und «Tages-Anzeiger Regional (Linkes Seeufer und Sihltal)».",
        "gruppen": [
            {
                "medium": "Zürichsee-Zeitung",
                "entries": [
                    {
                        "date": "28. Dezember 2022",
                        "title": "Der Geschichtsverein erhält einen Ausstellungsraum",
                        "pdf": zsz_pdf,
                    }
                ],
            },
            {
                "medium": "Sihltaler",
                "entries": [
                    {"date": "7. Februar 2009", "title": "Feuerwerk für den Monarchen"},
                    {"date": "23. August 2008", "title": "(Thalwiler): Kampf im Dickicht der Geschichte"},
                    {"date": "8. September 2007", "title": "Nachgefragt: Wir betreiben Spurensuche. (Hinweis auf die bevorstehende Stadtführung am 11. September 2007)"},
                    {"date": "5. September 2006", "title": "Adliswil: Interesse an den alten Zeiten. (Bericht über die Gründungsversammlung vom 30. August 2006)"},
                    {"date": "24. August 2006", "title": "Veranstaltungen: Geschichtsverein wird Tatsache. (Hinweis auf die bevorstehende Gründungsversammlung)"},
                    {"date": "8. April 2006", "title": "Adliswil: Historiker will Geschichtsverein gründen. Das Verstaubte ans Licht holen. (Aufruf an alle interessierten Bewohner Adliswils, einen Geschichtsverein zu gründen)"},
                ],
            },
            {
                "medium": "Tages-Anzeiger Regional",
                "entries": [
                    {"date": "22. September 2007", "title": "Pionierwerk: Sihlausteg wird hundert"},
                    {"date": "13. September 2007", "title": "Kirchen prägen das Adliswiler Stadtbild (Teil der Erläuterungen anlässlich des Stadtrundganges vom 11. September 2007)"},
                    {"date": "8. September 2007", "title": "Agenda: Stadtrundgang zu den drei Gotteshäusern (11. September 2007)"},
                    {"date": "1. September 2006", "title": "Nachgefragt: Das ist keine Aufgabe der Öffentlichkeit. (Interview mit dem Stadtpräsidenten Thomas Heiniger anlässlich der Gründungsversammlung)"},
                    {"date": "1. September 2006", "title": "Lobby für die Geschichte Adliswils. (Bericht über die Gründungsversammlung vom 30. August 2006)"},
                    {"date": "26. August 2006", "title": "Agenda: Geschichtsverein. (Hinweis auf die bevorstehende Gründungsversammlung)"},
                    {"date": "6. April 2006", "title": "Adliswil: Stadt soll sich der Geschichte stellen. (Aufruf an alle interessierten Bewohner Adliswils, einen Geschichtsverein zu gründen)"},
                ],
            },
        ],
    }


def extract_site_content(pdf_lookup: dict, copied_images: dict) -> dict:
    statuten_pdf = resolve_pdf("11855885-statuten-9bf31-f9bd192d.pdf", pdf_lookup) or resolve_pdf("11855885-statuten-9bf31.pdf", pdf_lookup)
    kunz_pdf = resolve_pdf("Einladung_Kunz.pdf", pdf_lookup)

    return {
        "siteName": "Geschichtsverein Adliswil",
        "tagline": "Verein für Ortsgeschichte · Gegründet 2006",
        "email": "info@geschichtsverein.ch",
        "statutenPdf": statuten_pdf,
        "home": {
            "updated": "06.04.2025",
            "intro": [
                "Am 26. Mai und 7. Juli 2006 trafen sich einige geschichtsinteressierte Bewohner Adliswils im Haus Brugg und beschlossen einen Verein zu gründen, der sich mit der Geschichte der Stadt Adliswil befasst. Gemeinsam entwickelte man Statuten, die durch die Teilnehmer der Gründungsversammlung am 30. August 2006 beraten und mit kleinen Änderungen gutgeheissen wurden.",
                "Zweck des Vereins ist die Erforschung der Adliswiler Geschichte im Kontext der Region und die fachgerechte Konservierung und Aufbewahrung von Objekten aus Industrie, Handwerk, Gewerbe, von Vereinen und Privaten. Diese Tätigkeiten werden den Mitgliedern sowie der interessierten Öffentlichkeit in Form von Vorträgen, Publikationen und Ausstellungen zugänglich gemacht. Ausserdem organisiert der Verein regelmässig Besichtigungen und Exkursionen zu historischen Themen.",
                "Der Verein strebt eine enge Zusammenarbeit mit der Stadt Adliswil sowie mit weiteren geschichtsinteressierten bzw. kulturell ausgerichteten Gruppierungen an.",
            ],
            "aktuelles": [
                {
                    "date": "03 / 2025",
                    "title": "Ausstellungsraum ab 29. März: «Wo der Verkehr rollte»",
                    "text": "Ausstellung an der Badstrasse 5 – im Januar 2025 vorübergehend geschlossen, Wiedereröffnung ab 29. März mit dem Thema «Wo der Verkehr rollte».",
                    "link": {"label": "Zum Ausstellungsraum", "href": "/ausstellungsraum"},
                },
                {
                    "date": "11 / 2024",
                    "title": "Kunz und sein Wasserrechtsstreit in Adliswil",
                    "text": "Vortrag / Veranstaltung rund um den «Spinnerkönig» Heinrich Kunz und den historischen Wasserrechtsstreit.",
                    "pdf": kunz_pdf,
                },
            ],
        },
        "aktuellesArchiv": [
            {
                "date": "Juni 2023",
                "title": "Einladung zu einer Führung durch das Alterthümer-Magazin in Zürich-Selnau am 3. Juni 2023",
                "paragraphs": [
                    "Das Alterthümer-Magazin im Selnau beherbergt seit 2009 eine eindrückliche Sammlung von Kuriositäten aus den Beständen des Bauteillagers der Kantonalen und der Städtischen Denkmalpflegen Zürich. Der Fundus reicht von Möbelstücken über Bodenbeläge, Tapeten, Lampen, Kacheln und WC-Schüsseln bis hin zu Fenster- und Türbeschlägen. Diese Artefakte sind dazu bestimmt, eines Tages wieder in Schutzobjekte eingebaut zu werden.",
                    "Zweck der Ausstellung an der Sihlamtsstrasse 4 in Zürich-Selnau (wenige Minuten von der SZU-Bahnstation Selnau entfernt) ist es, das Zürcher Kulturerbe sichtbar zu erhalten. Programm: 13:15 Uhr Abfahrt Adliswil Bahnhof, 14:00–15:30 Uhr Führung, 16:15 Uhr Apéro im Restaurant «Zur Au», Soodstrasse 9.",
                ],
            },
            {
                "date": "Januar 2023",
                "title": "Neujahrswünsche & Eröffnung des Ausstellungsraums an der Badstrasse 5",
                "paragraphs": [
                    "Seit Ende 2022 verfügt der Geschichtsverein über einen Ausstellungsraum an der Badstrasse 5 in Adliswil, welcher uns von der Stadt Adliswil kostenfrei zur Verfügung gestellt wird.",
                    "Geplante Aktivitäten 2023: Generalversammlung am 16. März 2023 (mit Vorstellung des Stadtarchivs Adliswil durch Stadtarchivar Daniel Demin), Besuch des Alterthümer-Magazins am 3. Juni 2023 und historischer Stadtrundgang am 9. September 2023.",
                ],
                "image": resolve_image("12067706-OrtsMuseum-6512b.w1024.png", copied_images),
            },
        ],
        "mitgliedschaft": {
            "wer": [
                "Jede Person, die sich für die Geschichte der Stadt Adliswil interessiert, ist als Mitglied im Geschichtsverein Adliswil willkommen.",
                "Jeder kann das Seinige beitragen, zum Beispiel:",
            ],
            "beitraegePunkte": [
                "Durch Erzählen seiner Jugenderinnerungen: Wie hat sich das Stadtbild im 20. Jahrhundert verändert?",
                "Durch zur Verfügung Stellen von Ansichtskarten und Fotografien von Alt-Adliswil für Dokumentationszwecke.",
                "Durch sein Fachwissen auf den verschiedensten Gebieten.",
            ],
            "beitraege": [
                {"kategorie": "Einzelperson", "betrag": "CHF 30.– / Jahr"},
                {"kategorie": "Familien (alle Personen im gleichen Haushalt)", "betrag": "CHF 50.– / Jahr"},
                {"kategorie": "Kollektivmitglied", "betrag": "CHF 100.– / Jahr"},
            ],
            "steuerbefreiung": "Das kantonale Steueramt hat dem Geschichtsverein Adliswil als einer gemeinnützigen Institution Steuerbefreiung gewährt. Damit sind Spenden an den Geschichtsverein steuerlich abzugsberechtigt.",
        },
        "vorstand": {
            "wahlHinweis": "Wahl an der Generalversammlung vom 23. November 2021",
            "praesident": {"name": "Dr. Wolfgang Liedtke", "role": "Präsident"},
            "mitglieder": [
                {"name": "Ueli Welti", "role": "Vize-Präsident"},
                {"name": "Andrea Riedo", "role": "Quästorin"},
                {"name": "Ursula Altwegg", "role": "Mitgliederverwaltung und Organisation"},
                {"name": "Manuel Büdenbender", "role": "Medienverantwortlicher"},
                {"name": "Dr. Wolfgang Liedtke", "role": "Fachlicher Leiter"},
                {"name": "Hans Hasler", "role": "Beisitzer"},
            ],
            "ehrenmitglied": {
                "name": "Heinz Binder (1944–2015)",
                "role": "Präsident 2010–2015",
                "image": resolve_image("11855984-pixbind-e4da3.jpg", copied_images),
            },
            "revisoren": ["Burkhard Rast", "Mario Senn"],
            "gruppenbild": resolve_image("12053306-C3RA8912_klein-9bf31.w1024.jpg", copied_images),
        },
        "ausstellungsraum": {
            "adresse": "Badstrasse 5, 8134 Adliswil",
            "aktuell": "Ausstellung ab 29. März 2025: «Wo der Verkehr rollte» (Stand Januar 2025 vorübergehend geschlossen gewesen).",
            "beschreibung": "Der Ausstellungsraum an der Badstrasse 5 wird dem Geschichtsverein Adliswil von der Stadt Adliswil zur Verfügung gestellt. Für die ursprünglich geplante Online-Vorschau («coming soon») war bereits ein Kontaktformular eingerichtet – Anfragen zu Führungen, Öffnungszeiten oder Exponaten nehmen wir gerne direkt entgegen.",
            "slots": [
                {"code": "AUS01", "filename": "ausstellungsraum-01.jpg", "caption": "Aussenansicht Ausstellungsraum Badstrasse 5 (Bild noch nicht archiviert)"},
                {"code": "AUS02", "filename": "ausstellungsraum-02.jpg", "caption": "Ausstellungsbereich «Wo der Verkehr rollte» (Bild noch nicht archiviert)"},
                {"code": "AUS03", "filename": "ausstellungsraum-03.jpg", "caption": "Historische Exponate und Dokumente (Bild noch nicht archiviert)"},
                {"code": "AUS04", "filename": "ausstellungsraum-04.jpg", "caption": "Einblick in die Sammlung (Bild noch nicht archiviert)"},
            ],
        },
        "links": {
            "stadtIntro": "Die Stadt Adliswil unterstützt den Geschichtsverein im Rahmen ihrer Massnahmen zugunsten der Adliswiler Vereine in vielfältiger Form. Darüber hinaus haben die Stadt Adliswil und der Geschichtsverein Adliswil 2012 eine Leistungsvereinbarung zwecks Digitalisierung des Fotoarchivs abgeschlossen.",
            "partnerIntro": "Der Geschichtsverein hat mit drei thematisch ähnlich ausgerichteten Vereinen eine gegenseitige Gratis-Mitgliedschaft vereinbart und pflegt den fachlichen Austausch:",
            "items": [
                {
                    "name": "Stadt Adliswil",
                    "description": "Homepage der Stadt Adliswil mit Informationen über Politik, Behörden, Schule, Gewerbe und andere Dienstleistungen.",
                    "url": "https://www.adliswil.ch/",
                    "group": "stadt",
                },
                {
                    "name": "Pro Sihltal",
                    "description": "Vereinigung zur Pflege der Heimatkunde im Sihltal (u. a. Herausgeber der Jahrhefte Pro Sihltal).",
                    "url": "https://www.prosihltal.ch/",
                    "group": "partner",
                },
                {
                    "name": "Geschichtsverein Langnau am Albis",
                    "description": "Nachbarverein für Ortsgeschichte in Langnau am Albis.",
                    "url": "https://www.langnauamalbis.ch/vereinsliste/25337",
                    "group": "partner",
                },
                {
                    "name": "Erich Huber – Windstill",
                    "description": "Kultur- und Dokumentationsprojekt von Erich Huber.",
                    "url": "https://www.huberworld.ch/",
                    "group": "partner",
                },
            ],
        },
        "kontakt": {
            "ansprechperson": "Dr. Wolfgang Liedtke (Präsident)",
            "strasse": "Feldblumenstr. 131",
            "ort": "8134 Adliswil",
            "telefon": "044 709 14 31",
            "email": "wolfgangliedtke@bluewin.ch",
            "vereinsEmail": "info@geschichtsverein.ch",
            "bank": "Bank Thalwil, CH-8801 Thalwil",
            "iban": "CH66 0873 3001 1282 3919 3",
        },
    }


def main():
    pdf_lookup, copied_images = copy_media_and_pdfs()

    geschichten = extract_accordion_items(PAGES / "forschungsprojekte-copy.shtml.html", pdf_lookup, copied_images)
    forschung = extract_accordion_items(PAGES / "adliswiler-geschichten.html", pdf_lookup, copied_images)
    protokolle = extract_protokolle(pdf_lookup)
    galerie = extract_galerie(copied_images)
    presse = extract_presse(pdf_lookup)
    site_content = extract_site_content(pdf_lookup, copied_images)

    (DATA_DIR / "geschichten.json").write_text(json.dumps(geschichten, indent=2, ensure_ascii=False), encoding="utf-8")
    (DATA_DIR / "forschung.json").write_text(json.dumps(forschung, indent=2, ensure_ascii=False), encoding="utf-8")
    (DATA_DIR / "protokolle.json").write_text(json.dumps(protokolle, indent=2, ensure_ascii=False), encoding="utf-8")
    (DATA_DIR / "galerie.json").write_text(json.dumps(galerie, indent=2, ensure_ascii=False), encoding="utf-8")
    (DATA_DIR / "presse.json").write_text(json.dumps(presse, indent=2, ensure_ascii=False), encoding="utf-8")
    (DATA_DIR / "siteContent.json").write_text(json.dumps(site_content, indent=2, ensure_ascii=False), encoding="utf-8")

    print(f"Copied PDFs: {len(list(PUB_DOCS.glob('*.pdf')))}")
    print(f"Copied galerie images: {len(list(PUB_GALERIE.glob('*')))}")
    print(f"Geschichten items: {len(geschichten)} (with PDFs: {sum(1 for x in geschichten if x['pdfs'])})")
    print(f"Forschung items: {len(forschung)} (with PDFs: {sum(1 for x in forschung if x['pdfs'])})")
    print(f"Protokolle: {len(protokolle['sammelbaende'])} Sammelbaende, {len(protokolle['einzelne'])} einzelne")
    for cat in galerie["categories"]:
        avail = sum(1 for i in cat["items"] if i["available"])
        print(f"Galerie '{cat['slug']}': {avail}/{len(cat['items'])} available")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Build the gallery: thumbnails, the photo index and the album pages.

Every album is a folder inside gallery/ with the photos and a manifest.json:
  {
    "title": "Genna 2026",            shown on the album page and the photo wall
    "page": "gena-26",                the album page: gallery/gena-26.html
    "display_date": "January 2026",   optional
    "sort": "2026-01-07",             newest albums come first
    "description": "…",
    "credit": "mareshots",
    "cover": "1-_DSC0011.jpg",        optional, defaults to the first photo
    "images": ["1-_DSC0011.jpg", …]   the photos, in order
  }

Run after adding photos or a new album (any folder works):
  python3 tools/build_gallery.py

It writes
  <album>/thumbs/<photo>.webp   480px thumbnails, only for new or changed photos
  gallery/gallery.json          every album and photo with its shape, for the photo wall (gallery.html)
  gallery/<page>.html           the album pages, built from gallery/gallerypagetemp.html
  the album list in gallery/gallery.html
Requires Pillow (pip3 install pillow).
"""
from __future__ import annotations

import html
import json
import re
from pathlib import Path
from urllib.parse import quote

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
GALLERY = ROOT / "gallery"
TEMPLATE = GALLERY / "gallerypagetemp.html"
WALL = GALLERY / "gallery.html"
LONG_EDGE = 480
QUALITY = 68

e = lambda s: html.escape(str(s or ""), quote=True)
CHEVRON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>'


def natural(name: str):
    """Sort 2-x.jpg before 10-x.jpg."""
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", name)]


def url(path: str) -> str:
    """A path relative to gallery/, safe to put in src/href (spaces, Ge'ez, curly quotes)."""
    return quote(path, safe="/")


def thumb_for(folder: Path, name: str) -> tuple[Path, tuple[int, int]]:
    src = folder / name
    dest = folder / "thumbs" / (Path(name).stem + ".webp")
    if not dest.exists() or dest.stat().st_mtime < src.stat().st_mtime:
        with Image.open(src) as im:
            im.draft("RGB", (LONG_EDGE * 2, LONG_EDGE * 2))
            im = ImageOps.exif_transpose(im).convert("RGB")
            im.thumbnail((LONG_EDGE, LONG_EDGE), Image.LANCZOS)
            im.save(dest, "WEBP", quality=QUALITY, method=5)
    with Image.open(dest) as t:
        return dest, t.size


def load_albums() -> list[dict]:
    albums = []
    for manifest in sorted(GALLERY.rglob("manifest.json")):
        if "thumbs" in manifest.parts:
            continue
        folder = manifest.parent
        m = json.loads(manifest.read_text(encoding="utf-8"))
        if not m.get("page"):
            print(f"skipped {folder.relative_to(ROOT)}: its manifest.json has no \"page\"")
            continue
        (folder / "thumbs").mkdir(exist_ok=True)
        rel = folder.relative_to(GALLERY).as_posix() + "/"
        photos, made = [], 0
        for name in sorted(m.get("images", []), key=natural):
            if not (folder / name).exists():
                print(f"  missing photo, skipped: {rel}{name}")
                continue
            before = (folder / "thumbs" / (Path(name).stem + ".webp")).exists()
            dest, (w, h) = thumb_for(folder, name)
            made += not before
            photos.append({"name": name, "w": w, "h": h,
                           "full": url(rel + name), "thumb": url(rel + "thumbs/" + dest.name)})
        if not photos:
            print(f"skipped {rel}: no photos")
            continue
        cover = next((p for p in photos if p["name"] == m.get("cover")), photos[0])
        albums.append({
            "slug": m["page"], "page": m["page"] + ".html", "title": m.get("title") or m["page"],
            "date": (m.get("display_date") or "").strip(), "sort": m.get("sort") or "",
            "description": (m.get("description") or "").strip(), "credit": (m.get("credit") or "").strip(),
            "dir": url(rel), "count": len(photos), "cover": cover, "photos": photos,
        })
        print(f"{rel}: {len(photos)} photos, {made} new thumbnails")
    albums.sort(key=lambda a: a["sort"], reverse=True)
    return albums


def meta_line(a: dict) -> str:
    return " · ".join(x for x in [a["date"], f'{a["count"]} photos'] if x)


def between(text: str, name: str, body: str, path: Path) -> str:
    pat = re.compile(r"(<!-- %s:start -->)(.*?)(<!-- %s:end -->)" % (re.escape(name), re.escape(name)), re.S)
    if not pat.search(text):
        raise SystemExit(f"missing <!-- {name}:start/end --> markers in {path.relative_to(ROOT)}")
    return pat.sub(lambda m: m.group(1) + "\n" + body + "\n" + m.group(3), text, count=1)


def write_if_changed(path: Path, text: str) -> None:
    old = path.read_text(encoding="utf-8") if path.exists() else None
    if old != text:
        path.write_text(text, encoding="utf-8")
        print("updated", path.relative_to(ROOT))


def album_page(template: str, a: dict, albums: list[dict]) -> str:
    desc = a["description"] or f'Photos from {a["title"]} at the cathedral.'
    meta = (
        f'<title>{e(a["title"])} · Gallery · ATLABO Cathedral</title>\n'
        f'<meta name="description" content="{e(desc)}">\n'
        '<meta property="og:type" content="website">\n'
        f'<meta property="og:title" content="{e(a["title"])} · ATLABO Cathedral">\n'
        f'<meta property="og:description" content="{e(desc)}">\n'
        f'<meta property="og:image" content="{e(a["cover"]["full"])}">'
    )
    credit = f'Photos by {e(a["credit"])}. ' if a["credit"] else ""
    head = (
        f'      <nav class="crumbs" aria-label="Breadcrumb"><a href="gallery.html">Gallery</a>{CHEVRON}<span>{e(a["title"])}</span></nav>\n'
        f'      <p class="label" data-reveal>{e(meta_line(a))}</p>\n'
        f'      <h1 class="h1" data-split style="--d:.1s">{e(a["title"])}</h1>\n'
        f'      <p class="lede measure" data-reveal style="--d:.3s">{e(desc)}</p>\n'
        f'      <p class="small muted album-credit" data-reveal style="--d:.4s">{credit}Tap a photo to see it full size.</p>'
    )
    n = len(a["photos"])
    buttons = "\n".join(
        f'<button type="button" data-full="{p["full"]}" aria-label="Photo {i} of {n}">'
        f'<img src="{p["thumb"]}" width="{p["w"]}" height="{p["h"]}" alt="" loading="lazy" decoding="async"></button>'
        for i, p in enumerate(a["photos"], 1)
    )
    grid = f'<div class="masonry" data-album-grid data-title="{e(a["title"])}" data-credit="{e(a["credit"])}">\n{buttons}\n</div>'
    i = albums.index(a)
    others = [albums[(i + k) % len(albums)] for k in range(1, min(4, len(albums)))]
    more = "\n".join(
        f'<a class="acard" href="{e(o["page"])}" data-reveal style="--d:{k * 0.08:.2f}s">\n'
        f'  <div class="acard__media"><img src="{o["cover"]["full"]}" alt="" loading="lazy" decoding="async"></div>\n'
        f'  <p class="scard__meta">{"".join(f"<span>{e(x)}</span>" for x in [o["date"], str(o["count"]) + " photos"] if x)}</p>\n'
        f'  <h3>{e(o["title"])}</h3>\n'
        f'</a>'
        for k, o in enumerate(others)
    )
    out = between(template, "album:meta", meta, TEMPLATE)
    out = between(out, "album:head", head, TEMPLATE)
    out = between(out, "album:grid", grid, TEMPLATE)
    return between(out, "album:more", more, TEMPLATE)


def main() -> None:
    albums = load_albums()
    if not albums:
        raise SystemExit("no albums found")

    index = {"albums": [{
        "slug": a["slug"], "page": a["page"], "title": a["title"], "date": a["date"],
        "description": a["description"], "credit": a["credit"], "count": a["count"],
        # each photo: [file name, thumbnail width, thumbnail height]; paths are dir + name, dir + "thumbs/" + stem + ".webp"
        "dir": a["dir"], "photos": [[p["name"], p["w"], p["h"]] for p in a["photos"]],
    } for a in albums]}
    write_if_changed(GALLERY / "gallery.json", json.dumps(index, ensure_ascii=False, separators=(",", ":")) + "\n")

    template = TEMPLATE.read_text(encoding="utf-8")
    for a in albums:
        write_if_changed(GALLERY / a["page"], album_page(template, a, albums))

    rows = "\n".join(
        f'<a class="album-row" href="{e(a["page"])}"><img src="{a["cover"]["thumb"]}" alt="" loading="lazy" decoding="async">'
        f'<span><b>{e(a["title"])}</b><span>{e(meta_line(a))}</span></span></a>'
        for a in albums
    )
    wall = WALL.read_text(encoding="utf-8")
    wall = between(wall, "gallery:albums", rows, WALL)
    total = sum(a["count"] for a in albums)
    wall = re.sub(r"(<span data-total>)[\d,]*(</span>)", lambda m: f"{m.group(1)}{total:,}{m.group(2)}", wall)
    write_if_changed(WALL, wall)
    print(f"done, {len(albums)} albums, {total} photos")


if __name__ == "__main__":
    main()

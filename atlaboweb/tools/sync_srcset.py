#!/usr/bin/env python3
"""Give every curated photo on the site a full srcset with real pixel widths.

Run from the atlaboweb/ folder after tools/build_images.py:
  python3 tools/sync_srcset.py

For each <img> whose src or srcset points at assets/img/<name>-<tier>.webp it:
  - lists every tier that exists for <name> with its real width (a portrait
    photo's "-800" file is 535 px wide, and the srcset says so),
  - points src at the 1200 tier as the fallback,
  - adds a `sizes` that matches the layout the photo sits in, unless the tag
    already has one.
Pages in sundayschool/, meskel/ and the other side projects are left alone.
"""
import re
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
IMG = ROOT / "assets" / "img"
SKIP = ("sundayschool", "meskel", "meskel-design-2", "abosundayschool", "node_modules", ".claude", "tools")
TIERS = (800, 1200, 1600, 2000)

# Class of the element around the photo -> how wide it is drawn.
SIZES = [
    ("mfeast__media", "(min-width: 1000px) 24vw, 48vw"),
    ("hero__media", "100vw"),
    ("pbanner__media", "100vw"),
    ("band__media", "100vw"),
    ("give-hero", "(min-width: 1000px) 50vw, 100vw"),
    ("mcard", "(min-width: 1000px) 31vw, 50vw"),
    ("reel__media", "(min-width: 1000px) 30vw, 70vw"),
    ("scatter__photo", "(min-width: 1000px) 20vw, 40vw"),
    ("ecard__media", "(min-width: 1000px) 31vw, 100vw"),
    ("person__photo", "(min-width: 1000px) 25vw, 50vw"),
    ("phero__strip", "45vw"),
    ("phero__col", "(min-width: 980px) 24vw, 50vw"),
    ("gift-uses", "(min-width: 1000px) 25vw, 50vw"),
    ("sac__media", "(min-width: 1000px) 40vw, 100vw"),
    ("steps__media", "(min-width: 1000px) 45vw, 100vw"),
    ("media-frame", "(min-width: 1000px) 45vw, 100vw"),
    ("map", "(min-width: 1000px) 50vw, 100vw"),
]
DEFAULT_SIZES = "(min-width: 1000px) 50vw, 100vw"

IMG_TAG = re.compile(r"<img\b[^>]*>")
REF = re.compile(r"((?:\.\./)*)assets/img/([a-z0-9-]+?)-(?:800|1200|1600|2000)\.webp")
OPEN_TAG = re.compile(r"<(\w+)\b([^>]*)>")
_widths = {}


def width(name, tier):
    key = (name, tier)
    if key not in _widths:
        path = IMG / f"{name}-{tier}.webp"
        _widths[key] = Image.open(path).size[0] if path.exists() else None
    return _widths[key]


def context_sizes(html, start):
    # Walk back through the opening tags just before the photo, nearest first.
    tags = OPEN_TAG.findall(html[max(0, start - 1500):start])
    for tag, attrs in reversed(tags):
        cls = re.search(r'class="([^"]*)"', attrs)
        if not cls:
            continue
        for key, sizes in SIZES:
            if key in cls.group(1):
                return sizes
    return DEFAULT_SIZES


def rewrite(html):
    out, last, changed = [], 0, 0
    for m in IMG_TAG.finditer(html):
        tag = m.group(0)
        ref = REF.search(tag)
        if not ref:
            continue
        prefix, name = ref.group(1), ref.group(2)
        entries = []
        for tier in TIERS:
            w = width(name, tier)
            if w:
                entries.append(f"{prefix}assets/img/{name}-{tier}.webp {w}w")
        if not entries:
            continue
        new = tag
        fallback = f"{prefix}assets/img/{name}-1200.webp"
        new = re.sub(r'\ssrc="[^"]*"', f' src="{fallback}"', new, count=1)
        srcset = ", ".join(entries)
        if " srcset=" in new:
            new = re.sub(r'\ssrcset="[^"]*"', f' srcset="{srcset}"', new, count=1)
        else:
            new = new.replace(f' src="{fallback}"', f' src="{fallback}" srcset="{srcset}"', 1)
        if " sizes=" not in new:
            new = new.replace(f' srcset="{srcset}"', f' srcset="{srcset}" sizes="{context_sizes(html, m.start())}"', 1)
        if new != tag:
            out.append(html[last:m.start()])
            out.append(new)
            last = m.end()
            changed += 1
    out.append(html[last:])
    return "".join(out), changed


def main():
    total = 0
    for page in sorted(ROOT.rglob("*.html")):
        rel = page.relative_to(ROOT)
        if rel.parts[0] in SKIP:
            continue
        html = page.read_text(encoding="utf-8")
        if "assets/img/" not in html:
            continue
        new, n = rewrite(html)
        if n:
            page.write_text(new, encoding="utf-8")
            total += n
            print(f"{n:3d}  {rel}")
    print(f"{total} photos updated")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Make web-sized copies of the blog post pictures.

For every picture a post uses (the "image" field in blog/posts-data.js) this writes, next to it,
  <name>-1200.webp   (post page)
  <name>-640.webp    (cards)
The blog pages load these and fall back to the original file if one is missing.

Run after adding a post (any folder works):
  python3 tools/build_blog_images.py
Requires Pillow (pip3 install pillow).
"""
import re
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
BLOG = ROOT / "blog"
SIZES = {1200: 80, 640: 74}  # width: WebP quality


def main() -> None:
    data = (BLOG / "posts-data.js").read_text(encoding="utf-8")
    images = sorted(set(re.findall(r'"image"\s*:\s*"([^"]+)"', data)))
    made = 0
    for rel in images:
        src = BLOG / rel
        if not src.exists():
            print("missing picture:", rel)
            continue
        for width, quality in SIZES.items():
            dest = src.with_name(f"{src.stem}-{width}.webp")
            if dest.exists() and dest.stat().st_mtime >= src.stat().st_mtime:
                continue
            with Image.open(src) as im:
                im = ImageOps.exif_transpose(im).convert("RGB")
                if im.width > width:
                    im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
                im.save(dest, "WEBP", quality=quality, method=5)
            made += 1
    print(f"done, {made} files written for {len(images)} post pictures")


if __name__ == "__main__":
    main()

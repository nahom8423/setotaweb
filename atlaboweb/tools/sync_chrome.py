#!/usr/bin/env python3
"""Stamp the shared head, header/menu, footer and scripts into every page.

Each page marks where the shared pieces go:
  <!-- chrome:head --><!-- /chrome:head -->
  <!-- chrome:header --><!-- /chrome:header -->
  <!-- chrome:footer --><!-- /chrome:footer -->
  <!-- chrome:scripts --><!-- /chrome:scripts -->
Everything between a pair of markers is replaced with tools/partials/<name>.html,
with {{base}} set to the page's relative path back to the site root and the
current page's nav link (from <body data-page="...">) marked aria-current.

Edit a partial, then run from the atlaboweb/ folder:
  python3 tools/sync_chrome.py
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PARTIALS = ROOT / "tools" / "partials"
NAMES = ("head", "header", "footer", "scripts")
SKIP = {"tools", "node_modules", "abosundayschool"}


def render(name: str, base: str, page: str, over: bool = False) -> str:
    html = (PARTIALS / f"{name}.html").read_text(encoding="utf-8")
    if over:
        # Pages that open on a dark picture start with the see-through header, so it never
        # flashes white for a frame before the script runs.
        html = html.replace('class="site-header"', 'class="site-header is-over"')
    html = html.replace("{{socials}}", (PARTIALS / "socials.html").read_text(encoding="utf-8").strip())
    html = html.replace("{{base}}", base)
    if page:
        html = html.replace(f'data-nav="{page}"', f'data-nav="{page}" aria-current="page"')
    return html.strip()


def main() -> None:
    changed = 0
    for path in sorted(ROOT.rglob("*.html")):
        rel = path.relative_to(ROOT)
        if SKIP.intersection(rel.parts):
            continue
        text = path.read_text(encoding="utf-8")
        if "<!-- chrome:" not in text:
            continue
        base = "../" * (len(rel.parts) - 1)
        m = re.search(r'<body[^>]*\bdata-page="([^"]+)"', text)
        page = m.group(1) if m else ""
        over = re.search(r"\bdata-hero[\s>=]", text) is not None
        new = text
        for name in NAMES:
            pattern = re.compile(r"(<!-- chrome:%s -->)(.*?)(<!-- /chrome:%s -->)" % (name, name), re.S)
            new = pattern.sub(lambda mm: mm.group(1) + "\n" + render(name, base, page, over) + "\n" + mm.group(3), new)
        if new != text:
            path.write_text(new, encoding="utf-8")
            changed += 1
            print(f"updated {rel}")
    print(f"done, {changed} page(s) updated")


if __name__ == "__main__":
    main()

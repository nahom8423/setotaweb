#!/usr/bin/env python3
"""Publish sermons: keep the sermon pages, the archive and the homepage in sync.

A sermon is published when sermons/<slug>.html exists next to
sermons/transcripts/<slug>.json. Run from the atlaboweb/ folder:

  python3 tools/build_sermons.py               # rebuild everything
  python3 tools/build_sermons.py --add <slug>  # publish transcripts/<slug>.json, then rebuild

What it does:
  1. Copies sermons/sermonpage.html over every published sermon page. The pages are
     identical copies: in the browser each one loads transcripts/<its-slug>.json.
     Only the <title>, description and preview image between the
     <!-- sermon:meta:start/end --> markers differ per page.
  2. Writes sermons/sermons.json, the index that sermon pages use for "More sermons", and
     sermons/search.json, every sentence with its time, for searching what was preached.
  3. Regenerates the latest sermon, filters and index rows in sermons/sermons.html.
  4. Regenerates the latest-sermon block on the homepage (index.html).

Edit the JSON fields sermon_title, summary_notes, speaker, scripture, hero_tag,
sermon_intro and display_date first, then run this script.
"""
from __future__ import annotations

import argparse
import html
import json
import re
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SERMONS = ROOT / "sermons"
TRANSCRIPTS = SERMONS / "transcripts"
TEMPLATE = SERMONS / "sermonpage.html"
TEMPLATE_NAMES = {"sermonpage.html", "sermonpagetemp.html", "sermons.html"}

ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'
OUT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>'
PLAY = '<span class="video__play"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5Z"/></svg></span>'

e = lambda s: html.escape(str(s or ""), quote=True)


def dash(s: str) -> str:
    """John 2:13-25 -> John 2:13–25"""
    return re.sub(r"(?<=\d)-(?=\d)", "–", s or "")


def slugify(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", (s or "").lower()).strip("-")


def hd_thumb(vid: str, known: dict) -> str:
    """YouTube's 1280px thumbnail URL when the video has one, else "".

    Not every upload has a maxresdefault.jpg, so ask YouTube once and remember the ones found
    (in sermons.json). Offline or any error: no HD image this run, try again next time.
    """
    if not vid:
        return ""
    if known.get(vid):
        return known[vid]
    url = f"https://i.ytimg.com/vi/{vid}/maxresdefault.jpg"
    try:
        with urllib.request.urlopen(urllib.request.Request(url, method="HEAD"), timeout=5) as r:
            return url if r.status == 200 else ""
    except (urllib.error.URLError, OSError, ValueError):
        return ""


def load(slug: str, known_hd: dict) -> dict:
    p = json.loads((TRANSCRIPTS / f"{slug}.json").read_text(encoding="utf-8"))
    title = (p.get("sermon_title") or p.get("youtube_title") or "Sunday sermon").strip()
    speaker = (p.get("speaker") or "").strip()
    if not speaker:
        m = re.search(r"\bby\s+(?:decon|deacon)\s+(.+)$", p.get("youtube_title") or "", re.I)
        speaker = f"Deacon {m.group(1).strip()}" if m else ""
    up = p.get("upload_date") or slug[:10].replace("-", "")
    try:
        when = datetime.strptime(up, "%Y%m%d")
    except ValueError:
        when = datetime.strptime(slug[:10], "%Y-%m-%d")
    date_long = (p.get("display_date") or "").strip() or when.strftime("%B %-d, %Y")
    notes = [n for n in (p.get("summary_notes") or []) if n]
    intro = (p.get("sermon_intro") or (notes[0] if notes else "") or f"Sunday sermon by {speaker or 'the cathedral'}.").strip()
    scripture = (p.get("scripture") or "").strip()
    tag = (p.get("hero_tag") or "Sunday sermon").strip()
    tags = []
    if scripture:
        # The book is the filter: "John 2:13-25" -> John, "1 Corinthians 13:4" -> 1 Corinthians
        book = re.match(r"^((?:[1-3]\s*)?[A-Za-z][A-Za-z ]*?)\s+\d", scripture)
        tags.append(book.group(1) if book else scripture.split()[0])
    if "lent" in tag.lower():
        tags.append("Great Lent")
    secs = p.get("duration_seconds") or 0
    vid = (p.get("video_id") or "").strip()
    # A sermon cut from a livestream (sermon_bot.py) has start/end seconds inside the stream:
    # its length is the cut, and links and players open at its start.
    cut_start, cut_end = int(p.get("start") or 0), int(p.get("end") or 0)
    if cut_end > cut_start:
        secs = cut_end - cut_start
    yt = p.get("youtube_url") or (f"https://www.youtube.com/watch?v={vid}" if vid else "")
    if yt and cut_start:
        yt += ("&" if "?" in yt else "?") + f"t={cut_start}s"
    return {
        "slug": slug, "title": title, "speaker": speaker, "scripture": dash(scripture), "tag": tag,
        "date": date_long, "date_short": when.strftime("%b %-d, %Y"), "iso": when.strftime("%Y-%m-%d"),
        "video_id": vid, "youtube_url": yt, "start": cut_start, "end": cut_end if cut_end > cut_start else 0,
        "minutes": round(secs / 60) if secs else 0, "intro": intro, "tags": tags,
        "thumb": f"https://i.ytimg.com/vi/{vid}/sddefault.jpg" if vid else "../assets/img/og-image.jpg",
        "thumb_hd": hd_thumb(vid, known_hd),
    }


def clean(text: str) -> str:
    """Tidy a caption fragment: speaker-change marks and filler words out."""
    text = re.sub(r">>\s*", "", text or "")
    text = re.sub(r"\b(?:um+|uh+)\b,?\s*", "", text, flags=re.I)
    return re.sub(r"\s+", " ", text).strip()


def sentences(snippets: list) -> list:
    """Caption fragments -> [[start_seconds, sentence], ...]. sermons.js does the same on the sermon page."""
    out, cur, t = [], "", None
    for sn in snippets or []:
        txt = clean(sn.get("text", ""))
        if not txt or re.fullmatch(r"\[[^\]]*\]", txt):
            continue
        for part in re.split(r"(?<=[.!?])\s+", txt):
            if t is None:
                t = sn.get("start", 0)
            cur = (cur + " " + part).strip()
            if (re.search(r"[.!?][\"”’)]*$", part) and len(cur) > 24) or len(cur) > 280:
                out.append([round(t, 1), cur])
                cur, t = "", None
    if cur:
        out.append([round(t or 0, 1), cur])
    return out


def row(s: dict) -> str:
    """One sermon in the archive index. The same markup is a list row or, in grid view, a card."""
    tags = " ".join(slugify(t) for t in s["tags"])
    search = " ".join([s["title"], s["speaker"], s["scripture"], s["tag"], s["intro"]]).lower()
    when = datetime.strptime(s["iso"], "%Y-%m-%d")
    return (
        f'<a class="sx-row" href="{e(s["slug"])}.html" data-slug="{e(s["slug"])}" data-tags="{e(tags)}" data-search="{e(search)}" data-iso="{e(s["iso"])}" data-thumb="{e(s["thumb"])}">\n'
        f'  <span class="sx-row__media"><img src="{e(s["thumb"])}" alt="" loading="lazy" decoding="async"></span>\n'
        f'  <span class="sx-row__date"><b>{when.strftime("%b %-d")}</b> {when.year}<span class="geez" lang="am" data-eth></span></span>\n'
        f'  <span class="sx-row__main"><span class="sx-row__title">{e(s["title"])}</span><span class="sx-row__hit" data-hit hidden></span></span>\n'
        f'  <span class="sx-row__ref">{e(s["scripture"])}</span>\n'
        f'  <span class="sx-row__by">{e(s["speaker"])}</span>\n'
        f'  <span class="sx-row__len">{s["minutes"]} min</span>\n'
        f'</a>'
    )


def hd_attr(s: dict) -> str:
    return f' data-hd-src="{e(s["thumb_hd"])}"' if s.get("thumb_hd") else ""


def cut_attrs(s: dict) -> str:
    """data-start/data-end for a sermon cut from a livestream, so the inline player plays just the sermon."""
    return (f' data-start="{s["start"]}"' if s.get("start") else "") + (f' data-end="{s["end"]}"' if s.get("end") else "")


def featured(s: dict) -> str:
    by = " on ".join(x for x in [e(s["speaker"]), e(s["scripture"])] if x)
    return (
        '<div class="sx-latest">\n'
        f'  <div class="video sx-latest__media" data-yt="{e(s["video_id"])}"{cut_attrs(s)} data-title="{e(s["title"])}" data-magnet data-reveal-img>\n'
        f'    <img src="{e(s["thumb"])}" alt="" decoding="async"{hd_attr(s)}>\n'
        f'    <button type="button" aria-label="Play the sermon {e(s["title"])}">{PLAY}</button>\n'
        '  </div>\n'
        '  <div class="sx-latest__body" data-reveal style="--d:.15s">\n'
        f'    <h2 class="sx-latest__title">{e(s["title"])}</h2>\n'
        f'    <p class="sx-latest__by">{by}</p>\n'
        f'    <p class="sx-latest__when">The latest sermon, from {e(s["date"])}. {s["minutes"]} minutes.</p>\n'
        f'    <p class="sx-latest__intro">{e(s["intro"])}</p>\n'
        f'    <a class="btn btn--light" href="{e(s["slug"])}.html"><span class="btn__roll"><span>Watch and read along</span></span>{ARROW}</a>\n'
        '  </div>\n'
        '</div>'
    )


def filters(items: list[dict]) -> str:
    counts: dict[str, int] = {}
    for s in items:
        for t in s["tags"]:
            counts[t] = counts.get(t, 0) + 1
    out = [f'<button class="sx-tab" type="button" data-filter="all" aria-pressed="true">All<sup>{len(items)}</sup></button>']
    out += [f'<button class="sx-tab" type="button" data-filter="{e(slugify(t))}" aria-pressed="false">{e(t)}<sup>{n}</sup></button>' for t, n in counts.items()]
    return "\n".join(out)


def latest_block(s: dict) -> str:
    by = " on ".join(x for x in [e(s["speaker"]), e(s["scripture"])] if x)
    return (
        '<div class="sx-latest">\n'
        f'  <div class="video sx-latest__media" data-yt="{e(s["video_id"])}"{cut_attrs(s)} data-title="{e(s["title"])}" data-magnet data-reveal-img>\n'
        f'    <img src="{e(s["thumb"])}" alt="" loading="lazy" decoding="async"{hd_attr(s)}>\n'
        f'    <button type="button" aria-label="Play the sermon {e(s["title"])}">{PLAY}</button>\n'
        '  </div>\n'
        '  <div class="sx-latest__body" data-reveal style="--d:.15s">\n'
        f'    <h3 class="sx-latest__title">{e(s["title"])}</h3>\n'
        f'    <p class="sx-latest__by">{by}</p>\n'
        f'    <p class="sx-latest__when">{e(s["date"])}. {s["minutes"]} minutes.</p>\n'
        f'    <p class="sx-latest__intro">{e(s["intro"])}</p>\n'
        '    <div class="row sx-latest__cta">\n'
        f'      <a class="btn btn--light" href="sermons/{e(s["slug"])}.html"><span class="btn__roll"><span>Watch and read along</span></span></a>\n'
        f'      <a class="link-arrow" href="{e(s["youtube_url"])}" target="_blank" rel="noopener">YouTube {OUT}</a>\n'
        '    </div>\n'
        '  </div>\n'
        '</div>'
    )


def page_meta(s: dict) -> str:
    img = s["thumb_hd"] or (s["thumb"] if s["video_id"] else "../assets/img/og-image.jpg")
    return (
        f'<title>{e(s["title"])} · Sermons · ATLABO Cathedral</title>\n'
        f'<meta name="description" content="{e(s["intro"])}">\n'
        '<meta property="og:type" content="article">\n'
        f'<meta property="og:title" content="{e(s["title"])}">\n'
        f'<meta property="og:description" content="{e(s["intro"])}">\n'
        f'<meta property="og:image" content="{e(img)}">'
    )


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


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--add", metavar="SLUG", help="publish transcripts/SLUG.json as sermons/SLUG.html")
    args = ap.parse_args()

    template = TEMPLATE.read_text(encoding="utf-8")
    if args.add:
        slug = args.add.removesuffix(".json").removesuffix(".html")
        if not (TRANSCRIPTS / f"{slug}.json").exists():
            raise SystemExit(f"no transcripts/{slug}.json")
        (SERMONS / f"{slug}.html").touch()

    slugs = sorted(
        (p.stem for p in SERMONS.glob("*.html") if p.name not in TEMPLATE_NAMES and (TRANSCRIPTS / f"{p.stem}.json").exists()),
        reverse=True,
    )
    known_hd = {}
    index_path = SERMONS / "sermons.json"
    if index_path.exists():
        try:
            known_hd = {x["video_id"]: x["thumb_hd"] for x in json.loads(index_path.read_text(encoding="utf-8")) if x.get("thumb_hd")}
        except (ValueError, KeyError, TypeError):
            known_hd = {}
    items = sorted((load(s, known_hd) for s in slugs), key=lambda s: s["iso"], reverse=True)
    if not items:
        raise SystemExit("no published sermons found")

    for s in items:
        write_if_changed(SERMONS / f"{s['slug']}.html", between(template, "sermon:meta", page_meta(s), TEMPLATE))

    index = [{k: s[k] for k in ("slug", "title", "speaker", "scripture", "tag", "date", "date_short", "iso", "video_id", "minutes", "thumb", "thumb_hd", "intro")} for s in items]
    write_if_changed(index_path, json.dumps(index, ensure_ascii=False, indent=1) + "\n")

    # Every sentence of every published sermon, with its time, for "search what was preached"
    search = []
    for s in items:
        p = json.loads((TRANSCRIPTS / f"{s['slug']}.json").read_text(encoding="utf-8"))
        search.append({"slug": s["slug"], "lines": sentences(p.get("snippets") or [])})
    write_if_changed(SERMONS / "search.json", json.dumps(search, ensure_ascii=False, separators=(",", ":")) + "\n")

    archive = SERMONS / "sermons.html"
    text = archive.read_text(encoding="utf-8")
    text = between(text, "sermons:featured", featured(items[0]), archive)
    text = between(text, "sermons:filters", filters(items), archive)
    text = between(text, "sermons:cards", "\n".join(row(s) for s in items), archive)
    text = re.sub(r'(<span data-sermon-total>)\d*(</span>)', lambda m: f"{m.group(1)}{len(items)}{m.group(2)}", text)
    write_if_changed(archive, text)

    home = ROOT / "index.html"
    write_if_changed(home, between(home.read_text(encoding="utf-8"), "latest-sermon", latest_block(items[0]), home))
    print(f"done, {len(items)} sermon(s); latest is {items[0]['slug']}")


if __name__ == "__main__":
    main()

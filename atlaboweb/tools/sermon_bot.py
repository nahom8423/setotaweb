#!/usr/bin/env python3
"""Sermon bot: find this week's sermons on the cathedral's YouTube channel and draft them for the library.

  python3 tools/sermon_bot.py                 # check the channel, draft every new sermon
  python3 tools/sermon_bot.py --dry-run       # only list what it would do
  python3 tools/sermon_bot.py --video <url>   # draft one video (a sermon clip, or a livestream)
  python3 tools/sermon_bot.py --video <url> --start 9620 --end 10430   # one part of a livestream
  python3 tools/sermon_bot.py --since 2026-03-02  # catch up on older clips (needs yt-dlp)

What it does for each new sermon:
  1. Finds it. The channel's RSS feed lists the newest uploads. Clips titled like a sermon
     ("Sunday Sermon ... by Deacon ...", or an Amharic ስብከት / "በቀሲስ ...") are drafted. Mezmur, wereb
     and hymn clips are skipped. A Sunday livestream that is a week old and has no English sermon clip is
     searched for the sermon; that sermon is then stored with `start`/`end` (seconds) so the site can play
     just that part of the stream.
  2. Gets the words. YouTube's captions give the timing (when YouTube lets us read them). Gemini listens to the
     video through its YouTube link (nothing is downloaded or re-encoded), corrects the captions, writes the
     Amharic in Ge'ez script and translates it into English. Without captions, Gemini transcribes from the
     audio alone.
  3. Drafts the title, intro, scripture, tag and notes with Gemini, in the style of the published sermons.
  4. Writes sermons/transcripts/<date>-<title>.json and runs tools/build_sermons.py --add <slug>.

Nothing is committed or pushed: a person reviews the drafts (the weekly GitHub workflow puts them in a draft
pull request). Settings, speaker names and ignored videos: tools/sermon_bot.json.
Needs GEMINI_API_KEY (environment, or a GEMINI_API_KEY=... line in .env), and
`pip install google-genai youtube-transcript-api` (+ yt-dlp, optional but better).
"""
from __future__ import annotations

import argparse
import bisect
import concurrent.futures as cf
import json
import logging
import os
import re
import socket
import subprocess
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
CONFIG = json.loads((TOOLS / "sermon_bot.json").read_text(encoding="utf-8"))
socket.setdefaulttimeout(60)
logging.getLogger("google_genai").setLevel(logging.ERROR)

GEEZ = re.compile(r"[ሀ-፿]")
HYMN = re.compile(r"መዝሙር|ወረብ|ዝማሬዎች|\bmezm|\bmezem|\bhymn|\bsong\b|\bwereb|\bverb\b|\bbegena\b", re.I)
EN_SERMON = re.compile(r"\bsermon\b|\bgospel\b|\bpsalms?\b|\b(?:matthew|mark|luke|john|romans|hebrews|acts)\b\D{0,8}\d", re.I)
CLERGY_EN = re.compile(r"\b(?:deacon|decon|kesis|kessis|qesis|abba|aba|melake|megabe|liqe)\b", re.I)
AM_SERMON = re.compile(r"ስብከት|ትምህርት|በ?(?:መጋቤ|መጋቢ|መልአከ|መላከ|ቀሲስ|ዲያቆን|አባ|ሊቀ|መምህር)\s")
LIVE_DATE = re.compile(r"\(\s*([A-Z][a-z]+)\s+(\d{1,2}),\s*(\d{4})\s*\)")
MONTHS = {m: i for i, m in enumerate(["january", "february", "march", "april", "may", "june", "july", "august",
                                      "september", "october", "november", "december"], 1)}


def log(*a) -> None:
    print(*a, file=sys.stderr, flush=True)


def hms(s: float) -> str:
    s = int(round(s))
    return f"{s // 3600}:{s % 3600 // 60:02d}:{s % 60:02d}" if s >= 3600 else f"{s // 60}:{s % 60:02d}"


def slugify(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", (s or "").lower()).strip("-")


# ---------------------------------------------------------------------------------------------- the church year

def orthodox_easter(year: int) -> date:
    """Fasika (Julian computus, then +13 days to the Gregorian calendar; right for 1900-2099)."""
    a, b, c = year % 4, year % 7, year % 19
    d = (19 * c + 15) % 30
    e = (2 * a + 4 * b - d + 34) % 7
    m, day = divmod(d + e + 114, 31)
    return date(year, m, day + 1) + timedelta(days=13)


def church_season(d: date) -> str:
    """A hint for Gemini about where the date sits in the Ethiopian Orthodox year (fixed feasts can move a day)."""
    f = orthodox_easter(d.year)
    sundays = ["Zewerede", "Kidist", "Mukrab", "Metsagu", "Debre Zeit", "Gebre Her", "Nikodemos", "Hosanna"]
    if d == f:
        return "Fasika, the Feast of the Resurrection"
    if f - timedelta(days=6) <= d < f:
        return "Holy Week (Himamat)"
    if f - timedelta(days=56) <= d < f - timedelta(days=6):
        if d.weekday() == 6:
            return f"Great Lent (Abiy Tsom), the Sunday of {sundays[(d - (f - timedelta(days=56))).days // 7]}"
        return "Great Lent (Abiy Tsom)"
    if f - timedelta(days=69) <= d <= f - timedelta(days=67):
        return "Tsome Nenewe (the Fast of Nineveh)"
    if f < d <= f + timedelta(days=49):
        if d == f + timedelta(days=7):
            return "Dagim Tinsae (Thomas Sunday), in the Fasika season"
        if d == f + timedelta(days=39):
            return "Erget, the Ascension"
        if d == f + timedelta(days=49):
            return "Peraklitos, the Descent of the Holy Spirit"
        return "the Fasika season (the fifty days after the Resurrection)"
    if f + timedelta(days=49) < d < date(d.year, 7, 12):
        return "Tsome Hawaryat (the Fast of the Apostles)"
    fixed = {(1, 7): "Genna, the Nativity", (1, 19): "Timket, the Epiphany", (7, 12): "the Feast of Saints Peter and Paul",
             (8, 19): "Debre Tabor, the Transfiguration", (8, 22): "Filseta, the Dormition of St. Mary",
             (9, 11): "Enkutatash, the Ethiopian New Year", (9, 27): "Meskel, the Finding of the True Cross"}
    if (d.month, d.day) in fixed:
        return fixed[(d.month, d.day)]
    if date(d.year, 8, 7) <= d <= date(d.year, 8, 21):
        return "Tsome Filseta (the Fast of the Dormition of St. Mary)"
    if d >= date(d.year, 11, 25) or d < date(d.year, 1, 7):
        return "Tsome Nebiyat (the Fast of the Prophets, before Genna)"
    if date(d.year, 9, 11) < d < date(d.year, 9, 27):
        return "the season of St. John (Zemene Yohannes), before Meskel"
    if date(d.year, 10, 6) <= d <= date(d.year, 11, 15):
        return "Zemene Tsige (the Season of Flowers)"
    return "ordinary time"


# ------------------------------------------------------------------------------------------------- the channel

@dataclass
class Video:
    id: str
    title: str
    published: datetime | None = None          # when YouTube published it (UTC)
    duration: int | None = None
    live: bool = False
    language: str = ""                          # "en" or "am"
    kind: str = ""                              # "clip", "livestream" or "skip"
    why: str = ""
    channel: str = ""
    meta: dict = field(default_factory=dict)


def classify(v: Video) -> Video:
    t = v.title or ""
    amharic = len(GEEZ.findall(t)) > len(re.findall(r"[A-Za-z]", t))
    if not v.language:
        v.language = "am" if amharic else "en"
    if v.live or (LIVE_DATE.search(t) and (v.duration or 99999) > 5400):
        v.kind, v.why = "livestream", "livestream"
    elif HYMN.search(t) and not re.search(r"ስብከት|\bsermon\b", t, re.I):
        v.kind, v.why = "skip", "hymn / mezmur"
    elif not amharic and (EN_SERMON.search(t) or CLERGY_EN.search(t)):
        v.kind, v.why = "clip", "English sermon clip"
    elif amharic and AM_SERMON.search(t):
        v.kind, v.why = "clip", "Amharic sermon clip"
    else:
        v.kind, v.why = "skip", "not a sermon title"
    if v.kind == "clip" and v.duration and not 240 <= v.duration <= 5400:
        v.kind, v.why = "skip", f"length {hms(v.duration)} is not a sermon clip"
    return v


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (sermon-bot)", "Accept-Language": "en"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


def rss_videos() -> list[Video]:
    ns = {"a": "http://www.w3.org/2005/Atom", "yt": "http://www.youtube.com/xml/schemas/2015"}
    root = ET.fromstring(fetch(f"https://www.youtube.com/feeds/videos.xml?channel_id={CONFIG['channel_id']}"))
    out = []
    for e in root.findall("a:entry", ns):
        pub = datetime.fromisoformat(e.find("a:published", ns).text.replace("Z", "+00:00"))
        out.append(Video(id=e.find("yt:videoId", ns).text, title=e.find("a:title", ns).text or "", published=pub,
                         channel=(e.find("a:author/a:name", ns).text if e.find("a:author/a:name", ns) is not None else "")))
    return out


def yt_dlp(*args: str, timeout: int = 180) -> str | None:
    try:
        p = subprocess.run(["yt-dlp", "--no-warnings", *args], capture_output=True, text=True, timeout=timeout)
        return p.stdout if p.returncode == 0 else None
    except (OSError, subprocess.TimeoutExpired):
        return None


def video_meta(v: Video) -> Video:
    """Length, live status and language from yt-dlp. YouTube sometimes blocks it (cloud runners): then keep RSS info."""
    out = yt_dlp("-J", "--no-playlist", "--skip-download", f"https://www.youtube.com/watch?v={v.id}")
    if out:
        try:
            m = json.loads(out)
        except ValueError:
            m = {}
        v.meta = m
        v.title = m.get("title") or v.title
        v.duration = m.get("duration") or v.duration
        v.live = m.get("live_status") in ("was_live", "is_live", "post_live") or v.live
        v.channel = m.get("channel") or v.channel
        if m.get("timestamp") and not v.published:
            v.published = datetime.fromtimestamp(m["timestamp"], timezone.utc)
        elif m.get("upload_date") and not v.published:
            v.published = datetime.strptime(m["upload_date"], "%Y%m%d").replace(tzinfo=timezone.utc)
        lang = (m.get("language") or "").lower()
        if lang.startswith("am"):
            v.language = "am"
        elif lang.startswith("en"):
            v.language = "en"
    return v


def channel_listing(since: date) -> list[Video]:
    """Older uploads for --since (the RSS feed only has the newest 15). Needs yt-dlp."""
    out: list[Video] = []
    for tab in ("videos", "streams"):
        flat = yt_dlp("--flat-playlist", "--playlist-end", "200", "-J", f"https://www.youtube.com/channel/{CONFIG['channel_id']}/{tab}", timeout=300)
        if not flat:
            log(f"could not list the channel's {tab} (yt-dlp missing or blocked)")
            continue
        for e in json.loads(flat).get("entries") or []:
            v = classify(Video(id=e["id"], title=e.get("title") or "", duration=e.get("duration"), live=tab == "streams"))
            if v.kind == "skip" or (tab == "streams"):
                continue          # older livestreams: only with --video
            video_meta(v)
            if v.published and v.published.date() < since:
                break             # the tab is newest first
            out.append(v)
    return out


# -------------------------------------------------------------------------------------------------- the library

def site_paths(site: Path) -> tuple[Path, Path]:
    return site / "sermons" / "transcripts", site / "sermons"


def known_videos(site: Path) -> dict[str, list[dict]]:
    """video id -> the sermon JSONs already made from it (published or not)."""
    known: dict[str, list[dict]] = {}
    tdir, _ = site_paths(site)
    for p in tdir.glob("*.json"):
        try:
            d = json.loads(p.read_text(encoding="utf-8"))
        except ValueError:
            continue
        if d.get("video_id"):
            known.setdefault(d["video_id"], []).append({"slug": p.stem, "start": d.get("start"), "end": d.get("end")})
    return known


def style_examples(site: Path, n: int = 3) -> list[dict]:
    """The newest published sermons, so drafts match the house style."""
    tdir, sdir = site_paths(site)
    out = []
    for p in sorted(tdir.glob("*.json"), reverse=True):
        if not (sdir / f"{p.stem}.html").exists():
            continue
        d = json.loads(p.read_text(encoding="utf-8"))
        if d.get("sermon_intro") and d.get("summary_notes"):
            out.append({k: d.get(k) for k in ("sermon_title", "sermon_intro", "scripture", "hero_tag", "summary_notes", "speaker")})
        if len(out) >= n:
            break
    return out


def speaker_from_title(title: str) -> tuple[str, bool]:
    """(speaker, from_config). The config map wins; otherwise the 'by Deacon X' part of the title."""
    low = title.lower()
    for s in CONFIG.get("speakers", []):
        if any(m.lower() in low for m in s["match"]):
            return s["name"], True
    parts = [p.strip() for p in re.split(r"\|\||\||\s[-–]\s", title) if p.strip()]
    for p in reversed(parts):
        m = re.search(r"(?:\bby\s+)?\b((?:deacon|decon|kesis|kessis|qesis|abba|aba|melake|megabe|liqe)\b.*)$", p, re.I)
        if m:
            name = re.sub(r"^decon\b", "Deacon", m.group(1).strip(), flags=re.I)
            name = re.sub(r"^kessis\b", "Kesis", name, flags=re.I)
            return name[:1].upper() + name[1:], False
        m = re.search(r"በ((?:መጋቤ|መጋቢ|መልአከ|መላከ|ቀሲስ|ዲያቆን|አባ|ሊቀ|መምህር).*)$", p)
        if m:
            return m.group(1).strip(), False
    return "", False


# ------------------------------------------------------------------------------------------------------- Gemini

def api_key() -> str:
    for k in ("GEMINI_API_KEY", "GOOGLE_API_KEY"):
        if os.environ.get(k):
            return os.environ[k]
    for env in (TOOLS.parent / ".env", TOOLS.parent.parent / ".env"):
        if env.exists():
            for line in env.read_text(encoding="utf-8", errors="ignore").splitlines():
                m = re.match(r"\s*(?:export\s+)?(?:GEMINI_API_KEY|GOOGLE_API_KEY)\s*=\s*['\"]?([^'\"\s#]+)", line)
                if m:
                    return m.group(1)
    raise SystemExit("No Gemini key: set GEMINI_API_KEY (environment or a GEMINI_API_KEY=... line in .env).")


class Gemini:
    def __init__(self, models: list[str]):
        from google import genai
        from google.genai import errors, types
        self.genai, self.types, self.errors = genai, types, errors
        self.client = genai.Client(api_key=api_key(), http_options=types.HttpOptions(timeout=300_000))   # ms: never hang
        self.models = models
        self.used: set[str] = set()
        self.tokens = [0, 0]

    def youtube(self, vid: str, start: float | None = None, end: float | None = None, fps: float = 0.2):
        t = self.types
        md = t.VideoMetadata(fps=fps, start_offset=f"{int(start)}s" if start is not None else None,
                             end_offset=f"{int(end)}s" if end is not None else None)
        return t.Part(file_data=t.FileData(file_uri=f"https://www.youtube.com/watch?v={vid}"), video_metadata=md)

    def length(self, vid: str) -> int:
        """The video's length in seconds, when yt-dlp is blocked: Gemini refuses a clip that starts past the end."""
        t = self.types
        cfg = t.GenerateContentConfig(max_output_tokens=5, media_resolution=t.MediaResolution.MEDIA_RESOLUTION_LOW)

        def exists(sec: int) -> bool:
            for attempt in range(5):
                try:
                    self.client.models.generate_content(model=self.models[0], config=cfg,
                                                        contents=[self.youtube(vid, sec, sec + 1, fps=1), "ok"])
                    return True
                except self.errors.APIError as exc:
                    if getattr(exc, "code", 0) == 400:
                        return False
                except Exception:
                    pass
                time.sleep(min(60, 5 * 2 ** attempt))
            raise RuntimeError("could not measure the video's length")

        lo, hi = 0, 600
        while exists(hi):
            lo, hi = hi, hi * 2
            if hi > 48 * 3600:
                raise RuntimeError("video too long")
        while hi - lo > 5:
            mid = (lo + hi) // 2
            lo, hi = (mid, hi) if exists(mid) else (lo, mid)
        return lo + 1

    def json(self, contents: list, schema: dict, *, think: bool = True, max_out: int = 65536) -> dict:
        t, last = self.types, None
        for model in self.models:
            for attempt in range(4):
                cfg = dict(response_mime_type="application/json", response_schema=schema, temperature=0.2,
                           max_output_tokens=max_out, media_resolution=t.MediaResolution.MEDIA_RESOLUTION_LOW)
                if not think and model.startswith("gemini-2.5-flash"):
                    cfg["thinking_config"] = t.ThinkingConfig(thinking_budget=0)
                try:
                    r = self.client.models.generate_content(model=model, contents=contents, config=t.GenerateContentConfig(**cfg))
                    u = r.usage_metadata
                    if u:
                        self.tokens[0] += u.prompt_token_count or 0
                        self.tokens[1] += (u.candidates_token_count or 0) + (u.thoughts_token_count or 0)
                    fin = str(r.candidates[0].finish_reason) if r.candidates else ""
                    if "MAX_TOKENS" in fin:
                        raise OverflowError("answer too long")
                    self.used.add(model)
                    return json.loads(r.text)
                except OverflowError:
                    raise
                except self.errors.APIError as exc:
                    last = exc
                    code = getattr(exc, "code", 0) or 0
                    if code in (429, 500, 502, 503, 504) and "quota" not in str(exc).lower():
                        wait = min(90, 8 * 2 ** attempt)
                        log(f"   gemini {model}: {code}, retrying in {wait}s")
                        time.sleep(wait)
                        continue
                    log(f"   gemini {model}: {code} {str(exc)[:160]}")
                    break                                       # bad request / unknown model: next model
                except Exception as exc:                        # cut-off JSON, timeouts, dropped connections
                    last = exc
                    log(f"   gemini {model}: {type(exc).__name__}, asking again")
                    continue
            log(f"   gemini {model} gave up, trying the next model")
        raise RuntimeError(f"Gemini failed: {last}")


GLOSSARY = (
    "This is the Ethiopian Orthodox Tewahedo Church (Atlanta Mekane Hiwot Abune Gebre Menfes Kidus Cathedral). "
    "Use its words and spellings: Kesis (priest), Deacon, Abba, Abune, Megabe Haymanot, Melake Hiwot (clergy titles), "
    "Kidase / the Divine Liturgy (never 'Mass' or 'service'), Holy Communion / Qurban, Tewahedo, St. Mary / the Theotokos "
    "(Kidist Dingil Mariam), Egziabher (God), Medhane Alem, mezmur (hymn), wereb, Senkessar (Synaxarium), Gedl, "
    "Genna (Nativity, not 'Christmas'), Timket (Epiphany), Fasika (Resurrection, not 'Easter'), Abiy Tsom / Hudade (Great Lent), "
    "Tsome Nebiyat (Fast of the Prophets), Tsome Hawaryat, Filseta, Meskel, Debre Tabor; ኦሪት ዘፍጥረት = the Book of Genesis "
    "(Orit = the books of Moses), መዝሙረ ዳዊት = the Psalms of David, ወንጌል = Gospel, መቋሚያ = prayer staff. Never use Protestant or Catholic "
    "wording such as pastor, worship service, Mass, Eucharistic adoration or 'accept Jesus as your personal savior'. "
    "Write Bible references like Matthew 8:23-27."
)

SEG_FREE = {"type": "OBJECT", "properties": {"segments": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {
    "start": {"type": "STRING"}, "text": {"type": "STRING"}, "am": {"type": "STRING"}, "sermon": {"type": "BOOLEAN"}},
    "required": ["start", "text", "sermon"]}}}, "required": ["segments"]}
FOUND = {"type": "OBJECT", "properties": {"sermons": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {
    "start": {"type": "NUMBER"}, "end": {"type": "NUMBER"}, "language": {"type": "STRING", "enum": ["en", "am"]},
    "speaker": {"type": "STRING"}, "scripture": {"type": "STRING"}, "topic": {"type": "STRING"},
    "confidence": {"type": "NUMBER"}}, "required": ["start", "end", "language", "topic", "confidence"]}}},
    "required": ["sermons"]}
DRAFT = {"type": "OBJECT", "properties": {
    "sermon_title": {"type": "STRING"}, "sermon_title_am": {"type": "STRING"}, "sermon_intro": {"type": "STRING"},
    "scripture": {"type": "STRING"}, "hero_tag": {"type": "STRING"}, "speaker": {"type": "STRING"},
    "summary_notes": {"type": "ARRAY", "items": {"type": "STRING"}},
    "review_notes": {"type": "ARRAY", "items": {"type": "STRING"}}},
    "required": ["sermon_title", "sermon_intro", "scripture", "hero_tag", "speaker", "summary_notes", "review_notes"]}


# ---------------------------------------------------------------------------------------------- the transcript

def youtube_captions(vid: str, lang: str) -> tuple[list[dict], bool] | None:
    """[{text, start, duration}], is_generated -- or None when there are none or YouTube blocks us."""
    if os.environ.get("SERMON_BOT_NO_CAPTIONS"):          # to test what happens when YouTube blocks us
        return None
    try:
        from youtube_transcript_api import YouTubeTranscriptApi
        tl = YouTubeTranscriptApi().list(vid)
        codes = ["en", "en-US", "en-GB"] if lang == "en" else ["am"]
        tr = None
        for find in (tl.find_manually_created_transcript, tl.find_generated_transcript):
            try:
                tr = find(codes)
                break
            except Exception:
                continue
        if tr is None:
            return None
        rows = []
        for r in tr.fetch():
            text = re.sub(r"\[[^\]]*\]|>>", " ", r.text or "")
            text = re.sub(r"\s+", " ", text).strip()
            if text:
                rows.append({"text": text, "start": round(r.start, 2), "duration": round(r.duration, 2)})
        return (rows, tr.is_generated) if rows else None
    except Exception as exc:
        log(f"   captions unavailable ({type(exc).__name__}: {str(exc).splitlines()[0][:120]})")
        return None


def transcribe(g: Gemini, vid: str, lang: str, a: float, b: float, caps: list[dict] | None,
               *, from_stream: bool, chunk: int = 180) -> list[dict]:
    """Gemini transcript of [a, b] seconds: [{start, text, am, sermon}] in time order, English in `text`."""
    lines = [c for c in (caps or []) if a - 5 <= c["start"] < b]
    jobs: list[tuple[float, float]] = []
    x = a
    while x < b - 5:
        jobs.append((x, min(b, x + chunk)))
        x += chunk
    speech = ("an English sermon (the preacher may quote or speak some Amharic or Ge'ez)" if lang == "en"
              else "an Amharic sermon (with some Ge'ez quotations)")
    rules = (
        f"{GLOSSARY}\n\nThis clip is part of {speech}. LISTEN to the audio and write a clean, faithful transcript of what is said.\n"
        "- A segment is ONE COMPLETE SENTENCE (a long sentence may be split at a natural pause; never end a segment "
        "mid-sentence). Cover all the speech, in order; skip nothing.\n"
        "- `text`: always English, in proper sentences with punctuation and capitals. For English speech: the speaker's own "
        "words, carefully heard (names and Amharic/Ge'ez words spelled right), dropping "
        "filler (um, uh), stutters ('it it') and false starts. Do not summarize, shorten, reorder or add. For Amharic or Ge'ez "
        "speech: a faithful, natural English translation.\n"
        "- `am`: only when the segment was spoken in Amharic or Ge'ez: the original words in Ge'ez script, correctly spelled. "
        "Otherwise an empty string.\n"
        "- `sermon`: true for the preacher's sermon (including his opening and closing prayers and his own Scripture "
        "quotations); false for anything else, such as liturgical chant, hymns, readings by others, announcements.\n")
    if from_stream:
        rules += ("- This clip was cut from a long livestream around the sermon, so it may begin or end with chant, prayers "
                  "or announcements: mark those `sermon: false`.\n")

    def run(job: tuple[float, float], depth: int = 0) -> list[dict]:
        s, e = job
        try:
            prompt = (rules + "- `start`: when the segment's first word is spoken, as M:SS or H:MM:SS counted from the "
                      f"beginning of the FULL video. This clip runs from {hms(s)} to {hms(e)}, so every start is between those. "
                      "Begin with the first complete sentence after the clip starts; finish the sentence that is cut at the end.")
            data = g.json([g.youtube(vid, s, e + 3), prompt], SEG_FREE, think=False)
        except OverflowError:
            if depth >= 2:
                raise
            mid = (s + e) / 2
            return run((s, mid), depth + 1) + run((mid, e), depth + 1)
        out = []
        for seg in data.get("segments") or []:
            if (seg.get("text") or "").strip():
                out.append({"start": clock(seg.get("start")), "text": seg["text"].strip(),
                            "am": (seg.get("am") or "").strip(), "sermon": bool(seg.get("sermon", True))})
        if out and s > 0 and sum(x["start"] < s - 5 for x in out) > len(out) / 2:   # counted from the clip start
            for x in out:
                x["start"] += s
        return [x for x in out if s - 5 <= x["start"] < e + 5]

    log(f"   transcribing {hms(a)}-{hms(b)} in {len(jobs)} part(s) ({'audio, timed by the captions' if lines else 'audio only'})")
    with cf.ThreadPoolExecutor(max_workers=4) as pool:
        parts = list(pool.map(run, jobs))
    segs = sorted((s for p in parts for s in p), key=lambda s: s["start"])
    out: list[dict] = []
    for s in segs:                                   # drop repeats at the seams between parts
        if out and (s["text"] == out[-1]["text"] or (abs(s["start"] - out[-1]["start"]) < 3 and
                                                     s["text"][:40].lower() == out[-1]["text"][:40].lower())):
            continue
        out.append(s)
    # Gemini's times are good to a second or two; YouTube's caption lines start exactly when words start.
    starts = [c["start"] for c in lines]
    if starts:
        prev = -1.0
        for s in out:
            i = bisect.bisect_left(starts, s["start"])
            near = [starts[j] for j in (i - 1, i) if 0 <= j < len(starts) and abs(starts[j] - s["start"]) <= 3 and starts[j] > prev]
            if near:
                s["start"] = min(near, key=lambda c: abs(c - s["start"]))
            s["start"] = max(s["start"], prev + 0.3)
            prev = s["start"]
    return out


def clock(v) -> float:
    """'2:15', '1:02:15', '135' or 135 -> seconds."""
    if isinstance(v, (int, float)):
        return float(v)
    parts = [float(p) for p in re.findall(r"\d+(?:\.\d+)?", str(v or "0"))][-3:]
    secs = 0.0
    for p in parts:
        secs = secs * 60 + p
    return secs


def to_snippets(segs: list[dict], end: float) -> list[dict]:
    snips = []
    for i, s in enumerate(segs):
        nxt = segs[i + 1]["start"] if i + 1 < len(segs) else end
        sn = {"text": s["text"], "start": round(s["start"], 2), "duration": round(max(0.5, min(nxt - s["start"], 40)), 2)}
        if s.get("am"):
            sn["am"] = s["am"]
        snips.append(sn)
    return snips


# ------------------------------------------------------------------------------------------- livestream search

def find_sermons(g: Gemini, v: Video, caps: list[dict] | None) -> list[dict]:
    """Where the sermons are in a long livestream: [{start, end, language, speaker, scripture, topic, confidence}]."""
    when = stream_date(v)
    head = (f"{GLOSSARY}\n\nThis is a {hms(v.duration or 0)} livestream from the cathedral on {when:%A, %B %-d, %Y} "
            f"({church_season(when)}): Divine Liturgy (Kidase), chants, Scripture and Senkessar readings, prayers, "
            "announcements and usually one or more sermons.\n\nFind every sermon: one preacher speaking continuously to the "
            "people to teach or explain Scripture, usually 8 to 60 minutes. These are NOT sermons: liturgical prayers and "
            "chant, Scripture or Senkessar readings, announcements, fundraising, instructions about Holy Communion, short "
            "blessings, Sunday school children's performances. Give `start` as the preacher's first words and `end` as his "
            "last words (before chant or another speaker), in seconds from the beginning of the video; `language` en or am; "
            "the preacher's name and title if announced; the Scripture passage if mentioned; a one-line English topic; "
            "and your confidence from 0 to 1.\n")
    if caps:
        blocks, cur, t0 = [], [], None
        for c in caps:
            if t0 is None:
                t0 = c["start"]
            cur.append(c["text"])
            if c["start"] - t0 >= 15:
                blocks.append(f"[{int(t0)}] {' '.join(cur)}")
                cur, t0 = [], None
        if cur:
            blocks.append(f"[{int(t0)}] {' '.join(cur)}")
        prompt = (head + "\nBelow are YouTube's automatic captions (Amharic speech recognition), one block per ~15 seconds, "
                  "as `[seconds] text`. Recognition is poor; chant often comes out as gibberish. English speech comes out as "
                  "Ge'ez-letter spelling of the English sounds, e.g. 'ብራስ ኤን ሲስተርስ ጉድ ሞርንግ' = 'brothers and sisters, good "
                  "morning', 'ጋፕል ኦፍ ማቲው' = 'Gospel of Matthew'.\n\n" + "\n".join(blocks))
        log(f"   searching the captions of {hms(v.duration or 0)} for sermons")
        found = g.json([prompt], FOUND).get("sermons") or []
        # English speech barely shows up in Amharic captions, except for a few Latin-letter words. Listen there.
        for w0, w1 in english_hints(caps):
            if any(s["language"] == "en" and s["start"] < w1 and s["end"] > w0 for s in found):
                continue
            log(f"   English words in the captions around {hms(w0)}-{hms(w1)}: will listen to that part")
            found.append({"start": w0, "end": w1, "language": "en", "speaker": "", "scripture": "", "confidence": 0.6,
                          "topic": "English speech (found from English words in the captions; trimmed to the sermon when transcribed)"})
    else:
        found = []
        step, t = 3600, 0
        log(f"   searching {hms(v.duration or 0)} of audio for sermons (no captions)")
        while t < (v.duration or 0):
            e = min(v.duration, t + step)
            part = g.json([g.youtube(v.id, t, e, fps=0.02), head + f"\nThis clip runs from {t}s to {e}s of the video. A "
                           "sermon may continue past either edge: then give the edge as its start or end."], FOUND)
            for s in part.get("sermons") or []:
                if s["start"] < t - 30 and e - t < t:
                    s["start"] += t
                    s["end"] += t
                if found and found[-1]["language"] == s["language"] and s["start"] - found[-1]["end"] < 120:
                    found[-1]["end"] = max(found[-1]["end"], s["end"])      # one sermon across two clips
                else:
                    found.append(s)
            t = e
    found = [s for s in found if s["end"] - s["start"] >= 240 and s.get("confidence", 0) >= 0.5]
    for s in found:
        log(f"   found: {hms(s['start'])}-{hms(s['end'])} {s['language']} {s.get('speaker') or '?'}: {s['topic']}")
    return found


def english_hints(caps: list[dict]) -> list[tuple[float, float]]:
    """Stretches of a livestream where the Amharic captions contain English (Latin-letter) words."""
    per_min: dict[int, int] = {}
    for c in caps:
        per_min[int(c["start"] // 60)] = per_min.get(int(c["start"] // 60), 0) + len(re.findall(r"[A-Za-z]", c["text"]))
    hot = sorted(m for m in per_min if sum(per_min.get(m + k, 0) for k in (-1, 0, 1)) >= 12)
    runs: list[list[int]] = []
    for m in hot:
        if runs and m - runs[-1][1] <= 5:
            runs[-1][1] = m
        else:
            runs.append([m, m])
    return [(max(0, (a - 6) * 60), (b + 7) * 60) for a, b in runs if b - a >= 2]


def stream_date(v: Video) -> date:
    m = LIVE_DATE.search(v.title or "")
    if m and m.group(1).lower() in MONTHS:
        return date(int(m.group(3)), MONTHS[m.group(1).lower()], int(m.group(2)))
    if v.published:
        return (v.published - timedelta(hours=6)).date()       # Atlanta evening = next day in UTC
    return date.today()


# ------------------------------------------------------------------------------------------------- the drafting

def draft_text(g: Gemini, site: Path, v: Video, lang: str, when: date, speaker: str, segs: list[dict], hint: dict | None) -> dict:
    english = " ".join(s["text"] for s in segs if s.get("sermon", True))
    examples = json.dumps(style_examples(site), ensure_ascii=False, indent=1)
    prompt = (
        f"{GLOSSARY}\n\nDraft the sermon library entry for this sermon on the cathedral's website.\n"
        f"YouTube title: {v.title}\nPreached: {when:%A, %B %-d, %Y} ({church_season(when)})\n"
        f"Language: {'English' if lang == 'en' else 'Amharic (the transcript below is our English translation)'}\n"
        f"Speaker from the title: {speaker or 'unknown'}\n"
        + (f"Found in the livestream: {json.dumps(hint, ensure_ascii=False)}\n" if hint else "")
        + "\nWrite, in English, in the same voice as these published entries:\n" + examples + "\n\n"
        "- sermon_title: 2 to 6 words, specific to this sermon, in title case (no 'Sunday Sermon', no speaker).\n"
        "- sermon_title_am: for an Amharic sermon, its Amharic title in Ge'ez script (from the YouTube title when it has one); "
        "else empty.\n"
        "- sermon_intro: one or two sentences (at most 45 words) saying what the sermon teaches. Mention a Church season only "
        "if the sermon itself is about it, spelled exactly as given above; never invent one.\n"
        "- scripture: the main passage read or preached on, like 'Matthew 8:23-27' (the title's chapter and verse is the "
        "start; find the end from the sermon). Empty if none.\n"
        "- hero_tag: the Church season or feast when it shapes the sermon, like 'Great Lent: Mukrab', 'Tsome Nebiyat', "
        "'Fasika', 'Meskel'; otherwise the book of the passage, like 'Matthew'.\n"
        "- speaker: the preacher with his title, in English letters (keep the speaker from the title when given). If neither "
        "the title nor the transcript names him, an empty string: never guess from the examples.\n"
        "- summary_notes: 5 to 8 short notes (one sentence each, at most 30 words) that follow the sermon's points in order, "
        "in the preacher's teaching, not your own.\n"
        "- review_notes: anything a person must check before publishing (unclear names, a passage you could not confirm, "
        "doubtful audio, a sermon that is not really a sermon). Empty list if none.\n\nTranscript:\n" + english)
    return g.json([prompt], DRAFT)


def prepare(g: Gemini, site: Path, v: Video, *, start: float | None = None, end: float | None = None,
            lang: str | None = None, hint: dict | None = None, build: bool = True) -> dict:
    """Transcribe, draft and write one sermon. Returns a summary for the pull request."""
    from_stream = start is not None or v.kind == "livestream"
    lang = lang or (hint or {}).get("language") or v.language or "en"
    full = float(v.duration or 0)
    a = float(start or 0)
    b = float(end) if end is not None else (full or 0)
    if from_stream:
        a, b = max(0.0, a - 20), (b + 20 if not full else min(full, b + 20))

    caps_info = youtube_captions(v.id, "am" if (from_stream or lang == "am") else "en")
    caps, generated = (caps_info if caps_info else (None, True))
    if not b:
        b = (caps[-1]["start"] + caps[-1]["duration"]) if caps else 0
        if not b:
            log("   measuring the video's length (yt-dlp blocked, no captions)")
            b = full = float(g.length(v.id))
            v.duration = int(full)
    segs = transcribe(g, v.id, lang, a, b, caps, from_stream=from_stream)
    if from_stream:
        if os.environ.get("SERMON_BOT_DEBUG"):
            Path(os.environ["SERMON_BOT_DEBUG"]).write_text(json.dumps(segs, ensure_ascii=False, indent=0), encoding="utf-8")
        # The sermon is the longest unbroken run of sermon lines (a pause over a minute, or chant, ends a run).
        flags = [s["sermon"] for s in segs]
        for i in range(len(segs)):                 # a short quotation or response inside the sermon still belongs to it
            if not flags[i]:
                j = i
                while j < len(segs) and not segs[j]["sermon"]:
                    j += 1
                if 0 < i and j < len(segs) and segs[j]["start"] - segs[i - 1]["start"] <= 90:
                    for k in range(i, j):
                        flags[k] = True
        for s, f in zip(segs, flags):
            s["sermon"] = f
        runs, cur = [], []
        for i, s in enumerate(segs):
            if s["sermon"] and (not cur or s["start"] - segs[cur[-1]]["start"] <= 90):
                cur.append(i)
            else:
                if cur:
                    runs.append(cur)
                cur = [i] if s["sermon"] else []
        if cur:
            runs.append(cur)
        if not runs:
            raise RuntimeError("Gemini found no sermon speech in that part of the stream")
        run = max(runs, key=lambda r: sum(len(segs[i]["text"].split()) for i in r))
        last = segs[run[-1]]
        guess = last["start"] + len(last["text"].split()) / 2.2 + 3
        nxt = segs[run[-1] + 1]["start"] if run[-1] + 1 < len(segs) else b
        segs = segs[run[0]: run[-1] + 1]
        a, b = segs[0]["start"], min(nxt, guess, b)
    if not segs:
        raise RuntimeError("empty transcript")

    if from_stream:
        when = stream_date(v)
    else:
        pub = (v.published or datetime.now(timezone.utc)) - timedelta(hours=6)
        when = pub.date()
        # A "Sunday Sermon" clip posted Monday to Wednesday belongs to the Sunday before.
        if lang == "en" and when.weekday() in (0, 1, 2) and re.search(r"sunday", v.title, re.I):
            when -= timedelta(days=when.weekday() + 1)

    speaker, mapped = speaker_from_title(v.title if not from_stream else (hint or {}).get("speaker") or "")
    d = draft_text(g, site, v, lang, when, speaker, segs, hint)
    if mapped or (speaker and not GEEZ.search(speaker)):
        d["speaker"] = speaker
    elif not speaker:
        guess = (d.get("speaker") or "").strip()
        said = " ".join(s["text"] for s in segs).lower()
        names = [w for w in re.findall(r"[A-Za-z]{4,}", guess) if w.lower() not in
                 {"deacon", "kesis", "kessis", "abba", "megabe", "melake", "haymanot", "hiwot", "liqe", "priest", "father"}]
        if names and any(n.lower() in said for n in names):
            d["speaker"] = speaker_from_title(guess)[0] or guess
            d.setdefault("review_notes", []).insert(0, f"Speaker '{d['speaker']}' was taken from what is said in the sermon: check it.")
        else:
            d["speaker"] = ""                     # a guess, not something said in the sermon
        mapped = True
    review = list(d.get("review_notes") or [])
    if not d.get("speaker"):
        review.insert(0, "Speaker unknown: neither the title nor the sermon names one. Fill in `speaker`.")
    elif not mapped:
        review.insert(0, f"Speaker name '{d.get('speaker')}' is not in tools/sermon_bot.json yet: check the spelling and add it.")
    if not caps:
        review.insert(0, "No YouTube captions could be read, so the timing of each line comes from Gemini (less exact).")
    if from_stream:
        review.insert(0, f"Cut from the livestream at {hms(a)}-{hms(b)}: check the start and end on YouTube. The site must "
                         "support `start`/`end` to play only this part.")
    if lang == "am":
        review.insert(0, "Amharic sermon: the transcript is Gemini's English translation (original Amharic in each "
                         "snippet's `am`). Have an Amharic speaker check it.")

    title = (d.get("sermon_title") or "Sunday Sermon").strip()
    tdir, sdir = site_paths(site)
    slug = f"{when:%Y-%m-%d}-{slugify(title)[:60].strip('-')}"
    n = 2
    while (tdir / f"{slug}.json").exists():
        slug = f"{when:%Y-%m-%d}-{slugify(title)[:56].strip('-')}-{n}"
        n += 1
    snippets = to_snippets(segs, b)
    seconds = int(round(b - a)) if from_stream else int(full or round(b))
    url = f"https://www.youtube.com/watch?v={v.id}" + (f"&t={int(a)}s" if from_stream else "")
    payload = {
        "video_id": v.id,
        "slug": slug,
        "youtube_url": url,
        "youtube_title": v.title,
        "channel": v.channel or "Atlanta MH Abune Gebre Menfes Kidus Cathedral EOTC",
        "upload_date": when.strftime("%Y%m%d"),
        "duration_seconds": seconds,
        "language": "English" if lang == "en" else "Amharic (English translation)",
        "language_code": lang,
        "is_generated": True,
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "sermon_title": title,
        "summary_notes": [x.strip() for x in d.get("summary_notes") or [] if x.strip()],
        "speaker": (d.get("speaker") or "").strip(),
        "scripture": (d.get("scripture") or "").strip(),
        "hero_tag": (d.get("hero_tag") or "").strip(),
        "sermon_intro": (d.get("sermon_intro") or "").strip(),
        "display_date": f"{when:%B} {when.day}, {when.year}",
    }
    if from_stream:
        payload.update({"start": int(a), "end": int(round(b)), "source": "livestream", "video_duration_seconds": int(full) or None})
    else:
        payload["source"] = "clip"
    if v.published:
        payload["youtube_published"] = v.published.isoformat(timespec="minutes")
    if lang == "am":
        payload["sermon_title_am"] = (d.get("sermon_title_am") or "").strip()
        payload["text_am"] = "\n".join(s["am"] for s in segs if s.get("am"))
    payload["bot"] = {
        "status": "draft: check before publishing",
        "transcript": ("YouTube captions (timing) + Gemini (words)" if caps else "Gemini from the audio") +
                      (", translated from Amharic" if lang == "am" else ""),
        "models": sorted(g.used),
        "review": review,
    }
    payload["text"] = "\n".join(s["text"] for s in segs)
    payload["snippets"] = snippets
    (tdir / f"{slug}.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    log(f"   wrote sermons/transcripts/{slug}.json ({len(snippets)} lines)")
    if build:
        subprocess.run([sys.executable, str(site / "tools" / "build_sermons.py"), "--add", slug], check=True)
    return payload


# ---------------------------------------------------------------------------------------------------- the plan

def plan(site: Path, since: date | None, now: datetime) -> list[tuple[Video, str]]:
    """What to draft this run: [(video, why)]."""
    known = known_videos(site)
    ignore = set(CONFIG.get("ignore") or [])
    vids = rss_videos()
    if since:
        have = {v.id for v in vids}
        vids += [v for v in channel_listing(since) if v.id not in have]
    for v in vids:
        classify(v)
    todo: list[tuple[Video, str]] = []
    clip_from = since or (now - timedelta(days=CONFIG.get("clip_days", 21))).date()
    english_clips = []
    for v in vids:
        if v.kind == "skip" or v.id in ignore:
            continue
        if v.kind == "clip":
            if v.published and v.published.date() < clip_from:
                continue
            if v.language == "en":
                english_clips.append(v)
            if v.id in known:
                continue
            video_meta(v)
            classify(v)
            if v.kind == "clip":
                todo.append((v, v.why))
    # A Sunday livestream that is a week old with no English sermon clip from that week: look inside it.
    wait = CONFIG.get("livestream_wait_days", 7)
    for v in vids:
        if v.kind != "livestream" or v.id in ignore or v.id in known:
            continue
        d = stream_date(v)
        age = (now.date() - d).days
        if d.weekday() != 6 or not wait <= age < wait + 7:
            continue
        covered = [c for c in english_clips if c.published and d <= (c.published - timedelta(hours=6)).date() <= d + timedelta(days=6)]
        if covered:
            continue
        todo.append((video_meta(v), f"no English sermon clip for {d:%b %-d}: search the livestream"))
    return todo


def describe(site: Path, slugs: list[str]) -> str:
    """Markdown for the pull request: one block per drafted sermon."""
    tdir, sdir = site_paths(site)
    out = []
    for slug in slugs:
        slug = Path(slug).stem
        p = tdir / f"{slug}.json"
        if not p.exists():
            continue
        d = json.loads(p.read_text(encoding="utf-8"))
        bot = d.get("bot") or {}
        page = (sdir / f"{slug}.html").exists()
        mins = round((d.get("duration_seconds") or 0) / 60)
        out.append(
            f"### {d.get('display_date')} · {d.get('sermon_title')}\n"
            f"{d.get('speaker') or 'speaker?'} · {d.get('scripture') or 'scripture?'} · {d.get('hero_tag')} · "
            f"{d.get('language')} · {mins} min · [YouTube]({d.get('youtube_url')})"
            + ("" if page else " · **not published (no page)**") + "\n\n"
            f"> {d.get('sermon_intro')}\n\n"
            f"- File: `sermons/transcripts/{slug}.json` ({bot.get('transcript', 'by hand')})\n"
            + "".join(f"- [ ] {r}\n" for r in bot.get("review") or []))
    return "\n".join(out)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--video", help="draft this one video (URL or id) instead of checking the channel")
    ap.add_argument("--start", type=float, help="with --video: where the sermon starts, in seconds (livestreams)")
    ap.add_argument("--end", type=float, help="with --video: where the sermon ends, in seconds")
    ap.add_argument("--lang", choices=["en", "am"], help="with --video: the sermon's language (default: guessed)")
    ap.add_argument("--since", help="also draft older sermon clips published since this date (YYYY-MM-DD; needs yt-dlp)")
    ap.add_argument("--dry-run", action="store_true", help="only list what would be drafted")
    ap.add_argument("--no-build", action="store_true", help="write the JSON but don't run build_sermons.py --add")
    ap.add_argument("--max", type=int, default=CONFIG.get("max_per_run", 6), help="draft at most this many sermons")
    ap.add_argument("--summary", help="also write a Markdown summary of the run to this file (for the pull request)")
    ap.add_argument("--describe", nargs="*", metavar="SLUG", help="print the pull request text for these sermon JSONs")
    ap.add_argument("--site", default=str(TOOLS.parent), help=argparse.SUPPRESS)
    args = ap.parse_args()
    site = Path(args.site).resolve()

    if args.describe is not None:
        print(describe(site, args.describe))
        return 0

    now = datetime.now(timezone.utc)
    if args.video:
        m = re.search(r"(?:v=|youtu\.be/|live/|shorts/)([\w-]{11})", args.video)
        vid = m.group(1) if m else args.video.strip()
        v = classify(video_meta(Video(id=vid, title="")))
        if not v.title:
            hit = [x for x in rss_videos() if x.id == vid]
            v = classify(hit[0]) if hit else v
        todo = [(v, "asked for")]
    else:
        todo = plan(site, date.fromisoformat(args.since) if args.since else None, now)

    if not todo:
        log("Nothing new on the channel.")
    for v, why in todo:
        log(f"- {v.id} [{v.kind}/{v.language}] {v.title[:90]}  <- {why}")
    if args.dry_run or not todo:
        return 0

    g = Gemini(([os.environ["GEMINI_MODEL"]] if os.environ.get("GEMINI_MODEL") else []) + CONFIG["models"])
    done, failed = [], []
    for v, why in todo[: args.max]:
        log(f"\n== {v.title}")
        try:
            if v.kind == "livestream" and args.start is None:
                caps = youtube_captions(v.id, "am")
                if not v.duration:
                    v.duration = (int(caps[0][-1]["start"] + caps[0][-1]["duration"]) if caps else g.length(v.id))
                found = find_sermons(g, v, caps[0] if caps else None)
                want = args.lang or ("en" if not args.video else None)
                found = [s for s in found if not want or s["language"] == want]
                if not found:
                    log("   no sermon found in this stream")
                for s in found:
                    done.append(prepare(g, site, v, start=s["start"], end=s["end"], hint=s, build=not args.no_build))
            else:
                done.append(prepare(g, site, v, start=args.start, end=args.end, lang=args.lang, build=not args.no_build))
        except Exception as exc:
            failed.append((v, f"{type(exc).__name__}: {exc}"))
            log(f"   FAILED: {type(exc).__name__}: {exc}")
    if len(todo) > args.max:
        log(f"\n{len(todo) - args.max} more left for the next run (--max {args.max}).")

    log(f"\nGemini tokens: {g.tokens[0]:,} in, {g.tokens[1]:,} out ({', '.join(sorted(g.used)) or 'none'})")
    summary = describe(site, [d["slug"] for d in done])
    if failed:
        summary += "\n### Could not draft\n" + "".join(f"- [{v.title}](https://www.youtube.com/watch?v={v.id}): {e}\n" for v, e in failed)
    if args.summary:
        Path(args.summary).write_text(summary + "\n", encoding="utf-8")
    print(summary)
    return 1 if failed and not done else 0


if __name__ == "__main__":
    raise SystemExit(main())

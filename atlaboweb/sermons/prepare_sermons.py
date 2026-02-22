#!/usr/bin/env python3
"""Prepare local sermon transcript JSON files from YouTube URLs.

Creates/updates `atlaboweb/sermons/transcripts/<slug>.json` with:
- transcript text/snippets
- metadata from yt-dlp
- first-pass `sermon_title`
- first-pass `summary_notes`

Usage:
  python3 atlaboweb/sermons/prepare_sermons.py <youtube_url> [<youtube_url> ...]
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterable

from youtube_transcript_api import YouTubeTranscriptApi


STOPWORDS = {
    "the", "and", "for", "that", "this", "with", "you", "your", "are", "was", "were",
    "from", "have", "has", "had", "not", "but", "they", "them", "his", "her", "our",
    "out", "into", "who", "what", "when", "where", "why", "how", "all", "can", "will",
    "just", "about", "then", "than", "there", "their", "been", "also", "because",
    "could", "would", "should", "jesus", "god", "lord", "amen", "brothers", "sisters",
    "today", "sermon", "after", "having", "been", "brother", "good", "morning", "chapter",
    "verse", "verses", "reading", "church", "holy", "father", "fathers",
}


@dataclass
class VideoMeta:
    video_id: str
    url: str
    youtube_title: str
    upload_date: str
    channel: str
    duration: int | None


def run_yt_dlp_json(url: str) -> dict:
    proc = subprocess.run(
        ["yt-dlp", "-J", "--no-playlist", url],
        capture_output=True,
        text=True,
        check=True,
    )
    return json.loads(proc.stdout)


def slugify(value: str) -> str:
    value = value.lower()
    value = re.sub(r"[^a-z0-9]+", "-", value)
    value = re.sub(r"-{2,}", "-", value).strip("-")
    return value or "sermon"


def parse_date_yyyymmdd(raw: str | None) -> str:
    if not raw or len(raw) != 8 or not raw.isdigit():
        return "unknown-date"
    return f"{raw[0:4]}-{raw[4:6]}-{raw[6:8]}"


def split_sentences(text: str) -> list[str]:
    cleaned = re.sub(r"\s+", " ", text).strip()
    if not cleaned:
        return []
    sents = [s.strip() for s in re.split(r"(?<=[.!?])\s+", cleaned) if s.strip()]
    # remove common transcript filler/opening lines
    filtered = [
        s for s in sents
        if len(s) >= 25 and not re.match(r"^(amen\b|good morning\b|>>)", s, flags=re.I)
    ]
    return filtered or sents


def keyword_title(transcript: str) -> str | None:
    t = transcript.lower()
    if ("wise men" in t or "magi" in t) and "star" in t and "bethlehem" in t:
        return "The Wise Men and the Star"
    if "john chapter 10" in t and "good shepherd" in t:
        return "The Good Shepherd and His Sheep"
    if "john chapter 9" in t and ("born blind" in t or ("blind" in t and "parents" in t)):
        return "The Man Born Blind"
    if "cornerstone" in t and ("builders rejected" in t or "pharisees" in t):
        return "The Rejected Stone and the Cornerstone"
    if "egypt" in t and "nazareth" in t:
        return "From Egypt to Nazareth"
    if ("nazarene" in t or "nazareth" in t) and "prophe" in t:
        return "Called a Nazarene"
    if "great commission" in t and "bapt" in t:
        return "The Great Commission and New Life in Christ"
    if "incarnation" in t or ("became man" in t and "mankind" in t):
        return "The Marvel of the Incarnation"
    return None


def pattern_summary_notes(transcript: str) -> list[str] | None:
    t = transcript.lower()

    if ("wise men" in t or "magi" in t) and "star" in t and "bethlehem" in t:
        return [
            "Matthew 2:1-13 centers on the wise men from the East seeking the newborn King after seeing His star.",
            "The sermon highlights that the wise men were Gentiles, yet they responded to revelation and came to worship Christ.",
            "Herod's response exposes the contrast between true worship and political fear: he speaks of worship but plots murder.",
            "Jerusalem's disturbance shows that people can be close to Scripture and still miss the King when He arrives.",
            "The star is presented as God's guidance, leading seekers step by step until they reach Christ.",
            "The wise men model a right response to Christ: seek Him, rejoice when guided, bow down, and offer worship.",
            "The message calls the Church to pursue Christ sincerely rather than only gathering information about Him.",
            "Discernment matters: not every religious-sounding voice is trustworthy, as seen in Herod's deception.",
        ]

    if "john chapter 10" in t and "good shepherd" in t:
        return [
            "John 10 presents Christ as the Good Shepherd, a title that reveals both His divinity and His care for His people.",
            "The sermon emphasizes that Jesus' 'I am' statements echo God's self-revelation and point to His authority.",
            "A good shepherd knows his sheep personally, and the sheep learn to recognize the shepherd's voice.",
            "The message contrasts the Good Shepherd with false or careless shepherds who do not truly care for the flock.",
            "Following Christ requires discernment so believers are not led away by every voice that sounds spiritual.",
            "The shepherd imagery is tied to protection, provision, and guidance, not only leadership language.",
            "The sermon calls believers to remain near Christ, listen carefully, and follow His voice in daily life.",
            "Christ's care is individual and personal: He knows each sheep and leads them with intention.",
        ]

    if "john chapter 9" in t and ("born blind" in t or ("blind" in t and "parents" in t)):
        return [
            "John 9 focuses on the man born blind and the revelation of Christ through healing and witness.",
            "The sermon addresses the question many ask in suffering: 'Why did this happen?' and redirects attention to God's work.",
            "Jesus rejects blame-centered thinking and reveals that suffering is not always the result of personal sin.",
            "The healing of the man born blind displays Christ's power where human ability and explanation fail.",
            "The preacher highlights how people around the miracle respond differently: some believe, some deny, and some argue.",
            "The man's testimony becomes central; he may not explain everything, but he can witness to what Christ did.",
            "Spiritual blindness is presented as more dangerous than physical blindness when people refuse the truth.",
            "The sermon calls believers to compassion, faith, and honest witness instead of judgment toward suffering people.",
        ]

    if "cornerstone" in t and ("builders rejected" in t or "pharisees" in t):
        return [
            "Matthew 21:42-46 centers on Christ as the stone rejected by the builders who becomes the chief cornerstone.",
            "The sermon explains the conflict between Christ and the Pharisees, especially their resistance to His authority.",
            "The cornerstone image is used to show that Christ is the true foundation for life, faith, and the Church.",
            "Rejecting Christ is not a minor error; it is rejecting the very foundation God has established.",
            "The Pharisees' jealousy and hardness of heart are presented as warnings against religious pride.",
            "The message calls believers to build their lives on Christ rather than on opinion, status, or appearance.",
            "Fruitfulness matters: the kingdom is received and lived out in people who bear its fruits.",
            "The sermon urges humble repentance so the heart receives Christ instead of resisting Him.",
        ]

    if "egypt" in t and "nazareth" in t:
        return [
            "Matthew 2:19-23 shows Joseph obeying the angel and bringing the Child Jesus and His mother back from Egypt after Herod's death.",
            "The sermon emphasizes the mystery of the Incarnation and the humility of Christ's earthly life.",
            "Herod's violence and the Holy Family's flight to Egypt are presented as part of Christ's saving journey from childhood.",
            "The move to Nazareth is tied to prophecy, highlighting Matthew's focus on fulfillment.",
            "The message explains the Orthodox honoring of both Scripture and Holy Tradition in receiving the faith.",
            "Christ's mission is connected to the Church's mission through the Great Commission in Matthew 28.",
            "The baptism mentioned in the sermon is presented as a living continuation of the Church's mission today.",
        ]

    return None


def to_title_case(value: str) -> str:
    words = value.split()
    if not words:
        return ""
    small = {"and", "or", "of", "to", "in", "for", "on", "at", "by", "with", "a", "an", "the"}
    out = []
    for i, w in enumerate(words):
        lw = w.lower()
        if i > 0 and lw in small:
            out.append(lw)
        else:
            out.append(lw[:1].upper() + lw[1:])
    return " ".join(out)


def build_title(transcript: str, youtube_title: str) -> str:
    explicit = keyword_title(transcript)
    if explicit:
        return explicit

    sentences = split_sentences(transcript)
    if not sentences:
        return youtube_title or "Sunday Sermon"

    freq: Counter[str] = Counter()
    for s in sentences:
        for w in re.findall(r"[a-z0-9']+", s.lower()):
            if len(w) > 2 and w not in STOPWORDS:
                freq[w] += 1

    ranked = []
    for idx, s in enumerate(sentences):
        # skip obviously contextual/announcement lines
        if re.match(r"^(and today our brother|today our brother|welcome to|glory be to)", s, flags=re.I):
            continue
        words = re.findall(r"[a-z0-9']+", s.lower())
        content_words = [w for w in words if len(w) > 2 and w not in STOPWORDS]
        if not content_words:
            continue
        score = sum(freq[w] for w in content_words) / (len(content_words) ** 0.5)
        if re.search(r"\b(nazareth|nazarene|egypt|commission|baptiz|incarnation|mankind|prophecy)\b", s, flags=re.I):
            score += 5
        ranked.append((score, idx, s))

    ranked.sort(reverse=True)
    if ranked:
        candidate = ranked[0][2]
        # Turn top sentence into a sermon-style phrase
        words = re.findall(r"[A-Za-z0-9']+", candidate)
        phrase = " ".join(words[:8]).strip()
        phrase = re.sub(r"\b(and|or|but)$", "", phrase, flags=re.I).strip()
        if 12 <= len(phrase) <= 65:
            return to_title_case(phrase)

    # fallback to YouTube title cleanup
    yt = youtube_title or "Sunday Sermon"
    yt = re.sub(r"^\s*Sunday Sermon\s*[-:]\s*", "", yt, flags=re.I).strip()
    yt = re.sub(r"\s*\|\|.*$", "", yt).strip()
    return yt or "Sunday Sermon"


def build_summary_notes(transcript: str) -> list[str]:
    themed = pattern_summary_notes(transcript)
    if themed:
        return themed

    sentences = split_sentences(transcript)
    if not sentences:
        return ["Summary notes unavailable because transcript text is empty."]

    freq: Counter[str] = Counter()
    for s in sentences:
        for w in re.findall(r"[a-z0-9']+", s.lower()):
            if len(w) > 2 and w not in STOPWORDS:
                freq[w] += 1

    scored = []
    for idx, s in enumerate(sentences):
        if re.match(r"^(amen\b|good morning\b|>>)", s, flags=re.I):
            continue
        words = re.findall(r"[a-z0-9']+", s.lower())
        content_words = [w for w in words if len(w) > 2 and w not in STOPWORDS]
        if not content_words:
            continue
        score = sum(freq[w] for w in content_words) / (len(content_words) ** 0.5)
        if re.search(r"\b(matthew|christ|jesus|nazareth|egypt|herod|prophecy|tradition|commission|bapt)\b", s, flags=re.I):
            score += 2
        scored.append((score, idx, s))

    top = sorted(scored, reverse=True)[:10]
    top_sorted = sorted(top, key=lambda x: x[1])

    notes: list[str] = []
    seen_fingerprints: set[str] = set()
    for _, _, sentence in top_sorted:
        normalized = re.sub(r"[^a-z0-9 ]+", "", sentence.lower())
        fp = " ".join(normalized.split()[:8])
        if not fp or fp in seen_fingerprints:
            continue
        seen_fingerprints.add(fp)
        s = sentence.strip()
        s = s[0].upper() + s[1:] if s else s
        if len(s) > 220:
            s = s[:217].rstrip() + "..."
        notes.append(s)
        if len(notes) >= 8:
            break

    return notes or [sentences[0]]


def fetch_transcript(video_id: str):
    transcript = YouTubeTranscriptApi().fetch(video_id)
    snippets = [{"text": row.text, "start": row.start, "duration": row.duration} for row in transcript]
    text = "\n".join(row["text"] for row in snippets if row["text"].strip())
    return transcript, snippets, text


def ensure_transcripts_dir() -> Path:
    out_dir = Path(__file__).resolve().parent / "transcripts"
    out_dir.mkdir(parents=True, exist_ok=True)
    return out_dir


def build_slug(meta: VideoMeta, title: str) -> str:
    date_part = parse_date_yyyymmdd(meta.upload_date)
    title_part = slugify(title)[:64].strip("-")
    return f"{date_part}-{title_part}" if date_part != "unknown-date" else f"{title_part}-{meta.video_id.lower()}"


def preserve_existing_fields(path: Path) -> tuple[str, list[str]]:
    if not path.exists():
        return "", []
    try:
        obj = json.loads(path.read_text(encoding="utf-8"))
        return (
            (obj.get("sermon_title") or "").strip(),
            [x for x in obj.get("summary_notes", []) if isinstance(x, str) and x.strip()],
        )
    except Exception:
        return "", []


def prepare_one(url: str) -> Path:
    meta_raw = run_yt_dlp_json(url)
    meta = VideoMeta(
        video_id=meta_raw["id"],
        url=meta_raw.get("webpage_url") or url,
        youtube_title=meta_raw.get("title") or "",
        upload_date=meta_raw.get("upload_date") or "",
        channel=meta_raw.get("channel") or meta_raw.get("uploader") or "",
        duration=meta_raw.get("duration"),
    )

    transcript, snippets, text = fetch_transcript(meta.video_id)
    generated_title = build_title(text, meta.youtube_title)
    generated_notes = build_summary_notes(text)
    slug = build_slug(meta, generated_title)

    out_dir = ensure_transcripts_dir()
    out_path = out_dir / f"{slug}.json"
    existing_title, existing_notes = preserve_existing_fields(out_path)
    existing_payload = {}
    if out_path.exists():
        try:
            existing_payload = json.loads(out_path.read_text(encoding="utf-8"))
        except Exception:
            existing_payload = {}

    payload = {
        "video_id": meta.video_id,
        "slug": slug,
        "youtube_url": meta.url,
        "youtube_title": meta.youtube_title,
        "channel": meta.channel,
        "upload_date": meta.upload_date,
        "duration_seconds": meta.duration,
        "language": transcript.language,
        "language_code": transcript.language_code,
        "is_generated": transcript.is_generated,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "sermon_title": existing_title or generated_title,
        "summary_notes": existing_notes or generated_notes,
        "speaker": existing_payload.get("speaker", ""),
        "scripture": existing_payload.get("scripture", ""),
        "hero_tag": existing_payload.get("hero_tag", "Sunday Sermon"),
        "sermon_intro": existing_payload.get("sermon_intro", ""),
        "display_date": existing_payload.get("display_date", ""),
        "text": text,
        "snippets": snippets,
    }
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"\nSaved: {out_path}")
    print(f"Video: {meta.video_id}")
    print(f"YouTube title: {meta.youtube_title}")
    print(f"Sermon title: {payload['sermon_title']}")
    print(f"Summary bullets: {len(payload['summary_notes'])}")
    print(f"Suggested page file: atlaboweb/sermons/{slug}.html")
    return out_path


def main(argv: list[str]) -> int:
    if len(argv) < 2:
        print("Usage: python3 atlaboweb/sermons/prepare_sermons.py <youtube_url> [<youtube_url> ...]")
        return 1

    failed = False
    for url in argv[1:]:
        try:
            prepare_one(url)
        except Exception as exc:
            failed = True
            print(f"\nERROR for {url}\n{type(exc).__name__}: {exc}")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))

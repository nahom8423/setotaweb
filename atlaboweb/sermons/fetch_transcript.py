#!/usr/bin/env python3
"""Fetch a YouTube transcript and save it as local JSON for sermon pages.

Usage:
  python3 atlaboweb/sermons/fetch_transcript.py <video_id> <slug>

Example:
  python3 atlaboweb/sermons/fetch_transcript.py CIBX8-ZjaFM 2026-01-18-matthew-2-19
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

from youtube_transcript_api import YouTubeTranscriptApi


def main() -> int:
    if len(sys.argv) != 3:
        print("Usage: python3 fetch_transcript.py <video_id> <slug>")
        return 1

    video_id = sys.argv[1].strip()
    slug = sys.argv[2].strip()
    if not video_id or not slug:
        print("Both <video_id> and <slug> are required.")
        return 1

    transcript = YouTubeTranscriptApi().fetch(video_id)
    snippets = [
        {"text": row.text, "start": row.start, "duration": row.duration}
        for row in transcript
    ]
    text = "\n".join(row["text"] for row in snippets if row["text"].strip())

    out_dir = Path(__file__).resolve().parent / "transcripts"
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / f"{slug}.json"

    existing = {}
    if out_path.exists():
        try:
            existing = json.loads(out_path.read_text(encoding="utf-8"))
        except Exception:
            existing = {}

    payload = {
        "video_id": video_id,
        "slug": slug,
        "language": transcript.language,
        "language_code": transcript.language_code,
        "is_generated": transcript.is_generated,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "text": text,
        "snippets": snippets,
        # Preserve or initialize editable fields for the sermon page UI.
        "sermon_title": existing.get("sermon_title", ""),
        "summary_notes": existing.get("summary_notes", []),
        "speaker": existing.get("speaker", ""),
        "scripture": existing.get("scripture", ""),
        "hero_tag": existing.get("hero_tag", "Sunday Sermon"),
        "sermon_intro": existing.get("sermon_intro", ""),
        "display_date": existing.get("display_date", ""),
        "youtube_url": existing.get("youtube_url", ""),
        "youtube_title": existing.get("youtube_title", ""),
        "channel": existing.get("channel", ""),
        "upload_date": existing.get("upload_date", ""),
        "duration_seconds": existing.get("duration_seconds"),
    }
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"Wrote transcript: {out_path}")
    print(f"Lines: {len(snippets)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

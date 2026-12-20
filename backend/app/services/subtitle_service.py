"""Subtitle parsing, priority selection, OpenCC s2twp conversion, and transcript export."""
from __future__ import annotations

import json
import re
from typing import Any

from .chapter_service import format_timestamp

YT_ID_RE = re.compile(
    r"(?:youtube\.com/(?:watch\?.*v=|embed/|shorts/)|youtu\.be/)([A-Za-z0-9_-]{11})"
)
SRT_TIME_RE = re.compile(
    r"(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})"
)
VTT_TIME_RE = re.compile(
    r"(?:(\d{1,2}):)?(\d{2}):(\d{2})\.(\d{1,3})\s*-->\s*(?:(\d{1,2}):)?(\d{2}):(\d{2})\.(\d{1,3})"
)
HTML_TAG_RE = re.compile(r"<[^>]+>")

_converter = None


def to_traditional_tw(text: str) -> str:
    """Convert Simplified Chinese to Traditional Chinese (Taiwan phrases) using OpenCC."""
    global _converter
    if not text:
        return text
    try:
        if _converter is None:
            from opencc import OpenCC
            _converter = OpenCC("s2twp")
        return _converter.convert(text)
    except Exception:
        return text


def extract_youtube_id(url_or_id: str) -> str | None:
    s = (url_or_id or "").strip()
    if re.fullmatch(r"[A-Za-z0-9_-]{11}", s):
        return s
    m = YT_ID_RE.search(s)
    return m.group(1) if m else None


# Priority order: zh-TW manual > zh-Hant manual > zh-CN/zh-Hans manual > zh auto > en manual > en auto
SUBTITLE_PRIORITY: list[tuple[str, bool]] = [
    ("zh-TW", False),
    ("zh-Hant", False),
    ("zh-HK", False),
    ("zh-CN", False),
    ("zh-Hans", False),
    ("zh", False),
    ("zh-TW", True),
    ("zh-Hant", True),
    ("zh-Hans", True),
    ("zh", True),
    ("en", False),
    ("en-US", False),
    ("en", True),
]


def pick_best_subtitle(manual_langs: list[str], auto_langs: list[str]) -> tuple[str, bool] | None:
    """Return (lang_code, is_auto) following the subtitle priority rule."""
    m_set = {x.lower(): x for x in manual_langs}
    a_set = {x.lower(): x for x in auto_langs}
    for lang, is_auto in SUBTITLE_PRIORITY:
        pool = a_set if is_auto else m_set
        if lang.lower() in pool:
            return pool[lang.lower()], is_auto
    return None


def _to_sec(h: str | None, m: str, s: str, ms: str) -> float:
    return int(h or 0) * 3600 + int(m) * 60 + int(s) + int(ms.ljust(3, "0")[:3]) / 1000.0


def parse_srt_or_vtt(content: str, *, convert_tw: bool = False) -> list[dict[str, Any]]:
    """Parse .srt or .vtt text into normalized segment dicts."""
    lines = content.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    segs: list[dict[str, Any]] = []
    i = 0
    while i < len(lines):
        line = lines[i].strip()
        m = SRT_TIME_RE.search(line) or VTT_TIME_RE.search(line)
        if not m:
            i += 1
            continue
        start = _to_sec(m.group(1), m.group(2), m.group(3), m.group(4))
        end = _to_sec(m.group(5), m.group(6), m.group(7), m.group(8))
        i += 1
        buf: list[str] = []
        while i < len(lines) and lines[i].strip():
            buf.append(HTML_TAG_RE.sub("", lines[i]).strip())
            i += 1
        text = " ".join(x for x in buf if x).strip()
        if text:
            if convert_tw:
                text = to_traditional_tw(text)
            segs.append({"seg_index": len(segs), "start_sec": start, "end_sec": max(end, start + 0.5), "text_raw": text})
    return segs


def parse_plain_text(content: str, *, seconds_per_line: float = 8.0, convert_tw: bool = False) -> list[dict[str, Any]]:
    """Parse timestamped or plain text lines into transcript segments."""
    time_line = re.compile(r"^[\[\(]?((?:\d{1,2}:)?\d{1,2}:\d{2})[\]\)]?\s*(.+)$")
    segs: list[dict[str, Any]] = []
    t = 0.0
    for raw in content.splitlines():
        line = raw.strip()
        if not line:
            continue
        m = time_line.match(line)
        if m:
            parts = [int(x) for x in m.group(1).split(":")]
            t = float(parts[0] * 3600 + parts[1] * 60 + parts[2]) if len(parts) == 3 else float(parts[0] * 60 + parts[1])
            text = m.group(2).strip()
        else:
            text = line
        if convert_tw:
            text = to_traditional_tw(text)
        segs.append({"seg_index": len(segs), "start_sec": t, "end_sec": t + seconds_per_line, "text_raw": text})
        t += seconds_per_line
    for k in range(len(segs) - 1):
        if segs[k + 1]["start_sec"] > segs[k]["start_sec"]:
            segs[k]["end_sec"] = segs[k + 1]["start_sec"]
    return segs


def export_transcript(segments: list[dict[str, Any]], fmt: str, title: str = "逐字稿") -> tuple[str, str]:
    """Return (content, media_type) for txt | srt | md | json."""
    fmt = fmt.lower()
    if fmt == "json":
        return json.dumps({"title": title, "segments": segments}, ensure_ascii=False, indent=2), "application/json; charset=utf-8"
    if fmt == "srt":
        out = []
        for idx, s in enumerate(segments, 1):
            st = _srt_ts(s["start_sec"])
            ed = _srt_ts(s["end_sec"])
            txt = s.get("text_edited") or s.get("text_clean") or s.get("text_raw") or ""
            out.append(f"{idx}\n{st} --> {ed}\n{txt}\n")
        return "\n".join(out), "text/plain; charset=utf-8"
    if fmt == "md":
        lines = [f"# {title}\n"]
        for s in segments:
            txt = s.get("text_edited") or s.get("text_clean") or s.get("text_raw") or ""
            lines.append(f"- **[{format_timestamp(s['start_sec'])}]** {txt}")
        return "\n".join(lines), "text/markdown; charset=utf-8"
    lines = []
    for s in segments:
        txt = s.get("text_edited") or s.get("text_clean") or s.get("text_raw") or ""
        lines.append(f"[{format_timestamp(s['start_sec'])}] {txt}")
    return "\n".join(lines), "text/plain; charset=utf-8"


def _srt_ts(sec: float) -> str:
    ms = int(round((sec - int(sec)) * 1000))
    total = int(sec)
    return f"{total // 3600:02d}:{total % 3600 // 60:02d}:{total % 60:02d},{ms:03d}"

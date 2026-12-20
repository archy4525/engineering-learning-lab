"""Chapter parsing, presets and transcript splitting.

Priority of chapter sources: user supplied > YouTube chapters > description timeline > AI inferred > fixed length.
"""
from __future__ import annotations

import json
import re
from functools import lru_cache
from typing import Any

from ..config import PROJECT_ROOT

TIME_RE = re.compile(r"(?<!\d)(\d{1,2}:)?(\d{1,2}):(\d{2})(?!\d)")
LINE_RE = re.compile(r"^\s*[\[\(]?((?:\d{1,2}:)?\d{1,2}:\d{2})[\]\)]?\s*[-–—:：|]?\s*(.+?)\s*$")


def parse_timestamp(s: str) -> float:
    s = s.strip()
    parts = [p for p in s.split(":")]
    if not 2 <= len(parts) <= 3 or not all(p.strip().isdigit() for p in parts):
        raise ValueError(f"invalid timestamp: {s!r}")
    nums = [int(p) for p in parts]
    if len(nums) == 2:
        nums = [0] + nums
    h, m, sec = nums
    if m >= 60 or sec >= 60:
        raise ValueError(f"invalid timestamp: {s!r}")
    return float(h * 3600 + m * 60 + sec)


def format_timestamp(sec: float) -> str:
    sec = int(round(sec))
    return f"{sec // 3600:02d}:{sec % 3600 // 60:02d}:{sec % 60:02d}"


@lru_cache
def load_preset(name: str = "electrical_engineering") -> dict[str, Any]:
    data = json.loads((PROJECT_ROOT / "presets" / f"{name}.json").read_text(encoding="utf-8"))
    return {**data, "chapters": build_chapters_from_preset(data)}


def build_chapters_from_preset(data: dict[str, Any]) -> list[dict[str, Any]]:
    raw = data["chapters"]
    end_total = parse_timestamp(data["video_end"])
    out = []
    teach_no = 0
    for i, c in enumerate(raw):
        start = parse_timestamp(c["time"])
        end = parse_timestamp(raw[i + 1]["time"]) if i + 1 < len(raw) else end_total
        if c.get("teaching"):
            teach_no += 1
            code = f"CH-{teach_no:03d}"
        else:
            code = "CH-OPEN" if i == 0 else "CH-END"
        out.append({"order": i, "code": code, "title": c["title"], "section": c.get("section"),
                    "teaching": bool(c.get("teaching")), "start_sec": start, "end_sec": end})
    return out


def parse_description_timeline(description: str, duration: float | None = None) -> list[dict[str, Any]]:
    """Parse '00:00 Intro' style lines from a video description. Needs >=3 increasing timestamps starting at 0."""
    items: list[tuple[float, str]] = []
    section = None
    for line in (description or "").splitlines():
        line = line.strip()
        if not line:
            continue
        m = LINE_RE.match(line)
        if m:
            try:
                t = parse_timestamp(m.group(1))
            except ValueError:
                continue
            items.append((t, m.group(2)))
        elif re.fullmatch(r"[【\[].+[】\]]", line):
            section = line.strip("【】[]")
    if len(items) < 3 or items[0][0] != 0 or any(b[0] <= a[0] for a, b in zip(items, items[1:])):
        return []
    out = []
    for i, (t, title) in enumerate(items):
        end = items[i + 1][0] if i + 1 < len(items) else (duration or t)
        out.append({"order": i, "title": title, "start_sec": t, "end_sec": end, "section": section,
                    "teaching": True, "code": f"CH-{i + 1:03d}"})
    return out


def from_youtube_chapters(chapters: list[dict[str, Any]], duration: float | None) -> list[dict[str, Any]]:
    out = []
    for i, c in enumerate(chapters or []):
        start = float(c.get("start_time", 0))
        end = float(c.get("end_time") or (chapters[i + 1]["start_time"] if i + 1 < len(chapters) else duration or start))
        out.append({"order": i, "title": c.get("title") or f"章節 {i + 1}", "start_sec": start, "end_sec": end,
                    "section": None, "teaching": True, "code": f"CH-{i + 1:03d}"})
    return out


def fixed_length_chapters(duration: float, minutes: float = 10) -> list[dict[str, Any]]:
    step = minutes * 60
    out = []
    t = 0.0
    i = 0
    while t < duration:
        end = min(duration, t + step)
        out.append({"order": i, "title": f"第 {i + 1} 段（{format_timestamp(t)}–{format_timestamp(end)}）",
                    "start_sec": t, "end_sec": end, "section": None, "teaching": True, "code": f"CH-{i + 1:03d}"})
        t = end
        i += 1
    return out


def assign_segments(segments: list[dict[str, Any]], chapters: list[dict[str, Any]]) -> dict[int, list[int]]:
    """Map chapter order -> segment indexes. A segment spanning a boundary goes to the chapter holding its midpoint."""
    result: dict[int, list[int]] = {c["order"]: [] for c in chapters}
    for i, s in enumerate(segments):
        mid = (s["start_sec"] + s["end_sec"]) / 2
        for c in chapters:
            if c["start_sec"] <= mid < c["end_sec"] or (c is chapters[-1] and mid >= c["start_sec"]):
                result[c["order"]].append(i)
                break
    return result


def semantic_blocks(segments: list[dict[str, Any]], max_chars: int = 3500, overlap_segments: int = 2) -> list[dict[str, Any]]:
    """Split a chapter's segments into blocks <= max_chars, repeating a few segments as context between blocks."""
    blocks: list[dict[str, Any]] = []
    cur: list[int] = []
    size = 0
    for i, s in enumerate(segments):
        t = s.get("text") or ""
        if cur and size + len(t) > max_chars:
            blocks.append({"segment_indexes": cur})
            ctx = cur[-overlap_segments:] if overlap_segments else []
            cur = list(ctx)
            size = sum(len(segments[j].get("text") or "") for j in cur)
        cur.append(i)
        size += len(t)
    if cur:
        blocks.append({"segment_indexes": cur})
    for b in blocks:
        idx = b["segment_indexes"]
        b["start_sec"] = segments[idx[0]]["start_sec"]
        b["end_sec"] = segments[idx[-1]]["end_sec"]
        b["text"] = "\n".join(f"[{segments[j].get('id', j)}|{format_timestamp(segments[j]['start_sec'])}] {segments[j].get('text', '')}" for j in idx)
    return blocks

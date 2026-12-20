"""Recognise circuit schematics drawn as PDF vector graphics and convert them to Circuit JSON.

Works on the native vector paths (PyMuPDF page.get_drawings()) and text spans, so nothing is
guessed from pixels. Every result carries a confidence score and a list of problems; results are
stored as UNCONFIRMED until a human confirms them in the Figure Studio.
"""
from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from typing import Any

from . import circuit_solver as cs

DARK_MAX = 0.45  # stroke colours darker than this (per channel avg) are schematic ink
TOL = 2.0


def _is_dark(color) -> bool:  # noqa: ANN001
    return bool(color) and sum(color) / 3 < DARK_MAX


def _is_white(color) -> bool:  # noqa: ANN001
    return bool(color) and min(color) > 0.95


def _pt(p) -> tuple[float, float]:  # noqa: ANN001
    return (float(p.x), float(p.y))


def _dist(a, b) -> float:  # noqa: ANN001
    return math.hypot(a[0] - b[0], a[1] - b[1])


@dataclass
class Seg:
    a: tuple[float, float]
    b: tuple[float, float]
    width: float

    @property
    def horizontal(self) -> bool:
        return abs(self.a[1] - self.b[1]) < 0.6

    @property
    def vertical(self) -> bool:
        return abs(self.a[0] - self.b[0]) < 0.6

    @property
    def length(self) -> float:
        return _dist(self.a, self.b)

    @property
    def mid(self) -> tuple[float, float]:
        return ((self.a[0] + self.b[0]) / 2, (self.a[1] + self.b[1]) / 2)


@dataclass
class Comp:
    type: str
    terminals: dict[str, tuple[float, float]]
    bbox: list[float]
    label: str | None = None
    value: float | None = None
    value_text: str | None = None
    notes: list[str] = field(default_factory=list)

    @property
    def center(self) -> tuple[float, float]:
        return ((self.bbox[0] + self.bbox[2]) / 2, (self.bbox[1] + self.bbox[3]) / 2)


def _bbox_of(points) -> list[float]:  # noqa: ANN001
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    return [min(xs), min(ys), max(xs), max(ys)]


def _path_points(d: dict) -> list[tuple[float, float]]:
    pts: list[tuple[float, float]] = []
    for it in d["items"]:
        if it[0] == "l":
            pts += [_pt(it[1]), _pt(it[2])]
        elif it[0] == "c":
            pts += [_pt(it[1]), _pt(it[4])]
    return pts


def _is_zigzag(d: dict) -> tuple[bool, tuple[float, float] | None, tuple[float, float] | None]:
    lines = [it for it in d["items"] if it[0] == "l"]
    if len(lines) < 6 or len(lines) != len(d["items"]):
        return False, None, None
    pts = [_pt(lines[0][1])] + [_pt(it[2]) for it in lines]
    start, end = pts[0], pts[-1]
    axis_len = _dist(start, end)
    if not 15 <= axis_len <= 90:
        return False, None, None
    # count direction changes perpendicular to the axis
    ux, uy = (end[0] - start[0]) / axis_len, (end[1] - start[1]) / axis_len
    offs = [((p[0] - start[0]) * -uy + (p[1] - start[1]) * ux) for p in pts]
    peaks = sum(1 for i in range(1, len(offs) - 1) if (offs[i] - offs[i - 1]) * (offs[i + 1] - offs[i]) < 0)
    amp = max(abs(o) for o in offs)
    if peaks >= 4 and 2.5 <= amp <= 10:
        return True, start, end
    return False, None, None


def _circle_like(d: dict) -> tuple[tuple[float, float], float] | None:
    items = d["items"]
    if not items or any(it[0] != "c" for it in items) or len(items) < 4:
        return None
    r = d["rect"]
    w, h = r.width, r.height
    if w <= 0 or abs(w - h) > 1.0:
        return None
    return ((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2), w / 2


def _coil(d: dict) -> tuple[tuple[float, float], tuple[float, float]] | None:
    items = d["items"]
    cs_ = [it for it in items if it[0] == "c"]
    if len(cs_) < 3 or len(cs_) != len(items):
        return None
    pts = _path_points(d)
    start, end = pts[0], pts[-1]
    if _dist(start, end) < 18:
        return None
    return start, end


@dataclass
class Recognition:
    components: list[Comp]
    segments: list[Seg]
    dots: list[tuple[float, float]]
    ports: list[tuple[tuple[float, float], float]]
    unknown_paths: int


def extract_primitives(drawings: list[dict]) -> Recognition:
    comps: list[Comp] = []
    segs: list[Seg] = []
    dots: list[tuple[float, float]] = []
    ports: list[tuple[tuple[float, float], float]] = []
    circles: list[tuple[tuple[float, float], float, dict]] = []
    diamonds: list[dict] = []
    unknown = 0
    triangles: list[list[tuple[float, float]]] = []
    filled_white_diamonds: list[list[float]] = []
    for d in drawings:
        stroke, fill = d.get("color"), d.get("fill")
        r = d["rect"]
        if r.width > 400 and r.height > 400:
            continue  # page backgrounds
        dtype = d.get("type")
        circ = _circle_like(d)
        if circ and dtype in ("f",) and _is_dark(fill) and circ[1] <= 3.6:
            dots.append(circ[0])
            continue
        if circ and dtype == "fs" and _is_dark(stroke) and _is_white(fill) and circ[1] <= 4.5:
            ports.append((circ[0], circ[1]))
            continue
        if circ and _is_dark(stroke) and 7 <= circ[1] <= 22:
            circles.append((circ[0], circ[1], d))
            continue
        if dtype == "f" and _is_dark(fill) and len(d["items"]) == 3 and all(it[0] == "l" for it in d["items"]):
            triangles.append([_pt(it[1]) for it in d["items"]])
            continue
        if dtype == "f" and fill and _is_white(fill) and len(d["items"]) == 4 and all(it[0] == "l" for it in d["items"]):
            filled_white_diamonds.append([r.x0, r.y0, r.x1, r.y1])
            continue
        if dtype == "s" and any(it[0] == "qu" for it in d["items"]) and _is_dark(stroke):
            diamonds.append(d)
            continue
        if dtype not in ("s", "fs") or not _is_dark(stroke):
            continue
        zz, a, b = _is_zigzag(d)
        if zz:
            comps.append(Comp("resistor", {"a": a, "b": b}, _bbox_of(_path_points(d))))
            continue
        coil = _coil(d)
        if coil:
            comps.append(Comp("inductor", {"a": coil[0], "b": coil[1]}, _bbox_of(_path_points(d))))
            continue
        lines = [it for it in d["items"] if it[0] == "l"]
        if lines and len(lines) == len(d["items"]):
            for it in lines:
                segs.append(Seg(_pt(it[1]), _pt(it[2]), float(d.get("width") or 1.0)))
        else:
            unknown += 1

    # Two-plate symbols (battery / dc source / capacitor): short parallel segments perpendicular to leads
    plates = [s for s in segs if (s.horizontal or s.vertical) and 6 <= s.length <= 32]
    used: set[int] = set()
    for i, p in enumerate(plates):
        if id(p) in used:
            continue
        for q in plates[i + 1:]:
            if id(q) in used or p.horizontal != q.horizontal:
                continue
            if p.horizontal:
                gap = abs(p.a[1] - q.a[1])
                aligned = abs(p.mid[0] - q.mid[0]) < 1.0
            else:
                gap = abs(p.a[0] - q.a[0])
                aligned = abs(p.mid[1] - q.mid[1]) < 1.0
            if not (3.0 <= gap <= 12.0 and aligned):
                continue
            # leads must attach to the plate centres from outside
            same_len = abs(p.length - q.length) < 1.5
            if same_len and abs(p.width - q.width) < 0.3:
                ctype, ta, tb = "capacitor", p, q
                terms = {"a": ta.mid, "b": tb.mid}
            else:
                pos, neg = (p, q) if p.length > q.length else (q, p)
                ctype = "battery"
                terms = {"pos": pos.mid, "neg": neg.mid}
            has_leads = sum(1 for s in segs if s not in (p, q) and any(_dist(e, t) < TOL for e in (s.a, s.b) for t in terms.values()))
            if has_leads < 1:
                continue
            comps.append(Comp(ctype, terms, _bbox_of([p.a, p.b, q.a, q.b])))
            used.add(id(p))
            used.add(id(q))
            break
    segs = [s for s in segs if id(s) not in used]

    # Ground symbol: 3 stacked horizontal segments with decreasing length
    hs = sorted([s for s in segs if s.horizontal and s.length <= 30], key=lambda s: s.a[1])
    gused: set[int] = set()
    for s in hs:
        if id(s) in gused:
            continue
        stack = [s]
        for t in hs:
            if t is s or id(t) in gused:
                continue
            if abs(t.mid[0] - s.mid[0]) < 1.0 and 0 < t.a[1] - stack[-1].a[1] <= 6 and t.length < stack[-1].length:
                stack.append(t)
        if len(stack) >= 3:
            for t in stack:
                gused.add(id(t))
            top = s.mid
            comps.append(Comp("ground", {"g": top}, _bbox_of([x for t in stack for x in (t.a, t.b)])))
    segs = [s for s in segs if id(s) not in gused]

    # Circle sources: decide current/voltage/ac by inner marks; diamonds -> dependent sources
    for center, radius, d in circles:
        inner = [s for s in segs if _dist(s.mid, center) < radius * 0.8]
        kind = "current_source" if inner else "dc_source"
        comps.append(Comp(kind, {}, [center[0] - radius, center[1] - radius, center[0] + radius, center[1] + radius],
                          notes=["circle_source"]))
        for s in inner:
            segs.remove(s)
    for d in diamonds:
        r = d["rect"]
        comps.append(Comp("dependent_source", {}, [r.x0, r.y0, r.x1, r.y1], notes=["dependent source (phase 2)"]))
        inner = [s for s in segs if r.x0 < s.mid[0] < r.x1 and r.y0 < s.mid[1] < r.y1]
        for s in inner:
            segs.remove(s)

    # Assign terminals of circle/diamond symbols from touching leads
    for c in comps:
        if c.terminals:
            continue
        cx, cy = c.center
        rad = (c.bbox[2] - c.bbox[0]) / 2
        touching = []
        for s in segs:
            for e in (s.a, s.b):
                if abs(_dist(e, (cx, cy)) - rad) < TOL + 0.5:
                    touching.append(e)
        touching.sort(key=lambda e: (e[1], e[0]))
        if len(touching) >= 2:
            t1, t2 = touching[0], touching[-1]
            tip = None
            for tri in triangles:
                tc = (sum(p[0] for p in tri) / 3, sum(p[1] for p in tri) / 3)
                if _dist(tc, (cx, cy)) < rad:
                    # the arrow tip is the vertex farthest from the other two
                    tip = max(tri, key=lambda p: sum(_dist(p, q) for q in tri))
                    break
            if tip is not None:
                pos, neg = (t1, t2) if _dist(tip, t1) < _dist(tip, t2) else (t2, t1)
                c.terminals = {"pos": pos, "neg": neg}
                c.notes.append("polarity_from_arrow")
            else:
                c.terminals = {"pos": t1, "neg": t2}
                c.notes.append("polarity_unknown")

    return Recognition(comps, segs, dots, ports, unknown)


# ----------------------------------------------------------------------------- labels
VALUE_RE = re.compile(r"^\s*(-?\d+(?:\.\d+)?)\s*(k|K|M|m|μ|u|n|p)?\s*(Ω|V|A|F|H|W)\s*$")
PREFIX = {None: 1.0, "k": 1e3, "K": 1e3, "M": 1e6, "m": 1e-3, "μ": 1e-6, "u": 1e-6, "n": 1e-9, "p": 1e-12}
UNIT_FOR = {"resistor": "Ω", "battery": "V", "dc_source": "V", "current_source": "A", "capacitor": "F", "inductor": "H"}
LETTER_FOR = {"resistor": "R", "battery": "V", "dc_source": "V", "current_source": "I", "capacitor": "C", "inductor": "L"}


def merge_label_spans(spans: list[dict]) -> list[dict]:
    """Join a letter span with a following subscript span: 'R' + '1' -> 'R1'; '4' + 'Ω' -> '4 Ω'."""
    uniq: list[dict] = []
    for s in spans:
        if any(u["text"].strip() == s["text"].strip() and abs(u["bbox"][0] - s["bbox"][0]) < 1.5
               and abs(u["bbox"][1] - s["bbox"][1]) < 3 for u in uniq):
            continue  # the PDF renderer emits some glyphs twice
        uniq.append(s)
    spans = sorted(uniq, key=lambda s: (round(((s["bbox"][1] + s["bbox"][3]) / 2) / 6), s["bbox"][0]))
    out: list[dict] = []
    for s in spans:
        t = s["text"].strip()
        if not t:
            continue
        if out:
            prev = out[-1]
            px1, py0, py1 = prev["bbox"][2], prev["bbox"][1], prev["bbox"][3]
            close = -0.5 <= s["bbox"][0] - px1 <= 6.0 and s["bbox"][1] < py1 and s["bbox"][3] > py0
            if close:
                joiner = " " if (VALUE_RE.match(prev["text"] + " " + t) and not prev["text"][-1:].isalpha()) else ""
                prev["text"] = prev["text"] + joiner + t
                prev["bbox"] = [prev["bbox"][0], min(py0, s["bbox"][1]), s["bbox"][2], max(py1, s["bbox"][3])]
                continue
        out.append({"text": t, "bbox": list(s["bbox"]), "size": s.get("size", 10)})
    return out


def assign_labels(comps: list[Comp], spans: list[dict]) -> None:
    labels = merge_label_spans(spans)
    taken: set[int] = set()
    for c in comps:
        best = None
        for i, lab in enumerate(labels):
            if i in taken:
                continue
            t = lab["text"].replace(" ", "")
            letter = LETTER_FOR.get(c.type)
            cx = (lab["bbox"][0] + lab["bbox"][2]) / 2
            cy = (lab["bbox"][1] + lab["bbox"][3]) / 2
            dist = _dist((cx, cy), c.center)
            if dist > 45:
                continue
            if letter and re.fullmatch(rf"{letter}[A-Za-z0-9]{{0,3}}", t) and (best is None or dist < best[0]):
                best = (dist, i, "label")
        if best:
            c.label = labels[best[1]]["text"].replace(" ", "")
            taken.add(best[1])
    for c in comps:
        best = None
        for i, lab in enumerate(labels):
            if i in taken:
                continue
            m = VALUE_RE.match(lab["text"])
            if not m or m.group(3) != UNIT_FOR.get(c.type):
                continue
            cx = (lab["bbox"][0] + lab["bbox"][2]) / 2
            cy = (lab["bbox"][1] + lab["bbox"][3]) / 2
            dist = _dist((cx, cy), c.center)
            if dist <= 50 and (best is None or dist < best[0]):
                best = (dist, i, m)
        if best:
            m = best[2]
            c.value = float(m.group(1)) * PREFIX[m.group(2)]
            c.value_text = labels[best[1]]["text"]
            taken.add(best[1])


# ----------------------------------------------------------------------------- figures
def cluster_figures(rec: Recognition, gap: float = 22.0) -> list[dict[str, Any]]:
    items: list[tuple[str, Any, list[float]]] = []
    for c in rec.components:
        items.append(("comp", c, c.bbox))
    for s in rec.segments:
        items.append(("seg", s, _bbox_of([s.a, s.b])))
    for d in rec.dots:
        items.append(("dot", d, [d[0] - 3, d[1] - 3, d[0] + 3, d[1] + 3]))
    for p, r in rec.ports:
        items.append(("port", (p, r), [p[0] - r, p[1] - r, p[0] + r, p[1] + r]))
    n = len(items)
    parent = list(range(n))

    def find(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    def near(b1, b2) -> bool:  # noqa: ANN001
        return not (b1[2] + gap < b2[0] or b2[2] + gap < b1[0] or b1[3] + gap < b2[1] or b2[3] + gap < b1[1])

    for i in range(n):
        for j in range(i + 1, n):
            if (items[i][0] == "comp" or items[j][0] == "comp" or items[i][0] == "seg") and near(items[i][2], items[j][2]):
                if items[i][0] == "seg" and items[j][0] == "seg":
                    # wires join a figure only when they actually touch
                    if not near(items[i][2], items[j][2]) or not _touch(items[i][1], items[j][1]):
                        continue
                ri, rj = find(i), find(j)
                if ri != rj:
                    parent[rj] = ri
    groups: dict[int, list[int]] = {}
    for i in range(n):
        groups.setdefault(find(i), []).append(i)
    figs = []
    for idxs in groups.values():
        comps = [items[i][1] for i in idxs if items[i][0] == "comp"]
        segs = [items[i][1] for i in idxs if items[i][0] == "seg"]
        if not comps or len(segs) < 2 or len(segs) > 250:
            continue  # >250 straight segments: a plot/grid, not a schematic
        boxes = [items[i][2] for i in idxs]
        bbox = [min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes)]
        figs.append({
            "bbox": bbox, "components": comps, "segments": segs,
            "dots": [items[i][1] for i in idxs if items[i][0] == "dot"],
            "ports": [items[i][1] for i in idxs if items[i][0] == "port"],
        })
    figs.sort(key=lambda f: (f["bbox"][1], f["bbox"][0]))
    return figs


def _touch(s1: Seg, s2: Seg) -> bool:
    for e in (s1.a, s1.b):
        if _on_segment(e, s2) or min(_dist(e, s2.a), _dist(e, s2.b)) < TOL:
            return True
    for e in (s2.a, s2.b):
        if _on_segment(e, s1):
            return True
    return False


def _on_segment(p, s: Seg, tol: float = TOL) -> bool:  # noqa: ANN001
    ax, ay = s.a
    bx, by = s.b
    L = s.length
    if L < 1e-6:
        return _dist(p, s.a) < tol
    t = ((p[0] - ax) * (bx - ax) + (p[1] - ay) * (by - ay)) / (L * L)
    if t * L < -0.5 or t * L > L + 0.5:
        return False
    proj = (ax + t * (bx - ax), ay + t * (by - ay))
    return _dist(p, proj) < tol


# ----------------------------------------------------------------------------- netlist
SUPPORTED_EDITOR = {"resistor", "battery", "dc_source", "current_source", "capacitor", "inductor", "ground"}


def build_circuit(fig: dict[str, Any], figure_key: str) -> dict[str, Any]:
    comps: list[Comp] = fig["components"]
    segs: list[Seg] = fig["segments"]
    problems: list[str] = []
    confidence = 1.0

    # Point graph: vertices are clustered endpoints
    pts: list[tuple[float, float]] = []

    def vid(p) -> int:  # noqa: ANN001
        for i, q in enumerate(pts):
            if _dist(p, q) < TOL:
                return i
        pts.append(p)
        return len(pts) - 1

    edges: list[tuple[int, int]] = []
    for s in segs:
        a, b = vid(s.a), vid(s.b)
        if a != b:
            edges.append((a, b))
    # T-junctions: an endpoint on another segment's interior splits that segment
    new_edges: list[tuple[int, int]] = []
    for a, b in edges:
        sa, sb = pts[a], pts[b]
        seg = Seg(sa, sb, 1)
        inner = [(_dist(p, sa), v) for v, p in enumerate(pts)
                 if v not in (a, b) and _on_segment(p, seg) and _dist(p, sa) > TOL and _dist(p, sb) > TOL]
        if not inner:
            new_edges.append((a, b))
            continue
        chain = [a] + [v for _, v in sorted(inner)] + [b]
        for v in chain[1:-1]:
            p = pts[v]
            if not any(_dist(p, d) < 4 for d in fig["dots"]):
                problems.append(f"T 形接點 ({p[0]:.0f},{p[1]:.0f}) 沒有接點圓點，已視為相連")
                confidence -= 0.03
        new_edges.extend(zip(chain[:-1], chain[1:]))
    edges = list(dict.fromkeys((min(a, b), max(a, b)) for a, b in new_edges if a != b))

    # attach terminals / ports / dots to vertices
    attach: dict[int, list[tuple[str, str]]] = {}
    out_components: list[dict[str, Any]] = []
    counters: dict[str, int] = {}
    id_of: dict[int, str] = {}
    for ci, c in enumerate(comps):
        if c.type == "dependent_source":
            problems.append("包含相依電源（第二階段元件），互動電路暫不支援")
            confidence -= 0.3
            continue
        letter = LETTER_FOR.get(c.type, "X") if c.type != "ground" else "GND"
        counters[letter] = counters.get(letter, 0) + 1
        cid = f"{letter}{counters[letter]}" if c.type != "ground" else f"GND{counters[letter]}"
        id_of[ci] = cid
        if not c.terminals:
            problems.append(f"{c.label or cid} 找不到端子連接")
            confidence -= 0.2
            continue
        for tname, tp in c.terminals.items():
            best = None
            for v, p in enumerate(pts):
                d = _dist(p, tp)
                if d < TOL + 1.5 and (best is None or d < best[0]):
                    best = (d, v)
            if best is None:
                # terminal may lie on a wire's interior
                for k, (a, b) in enumerate(edges):
                    if _on_segment(tp, Seg(pts[a], pts[b], 1)):
                        v = vid(tp)
                        edges[k] = (a, v)
                        edges.append((v, b))
                        best = (0, v)
                        break
            if best is None:
                if c.type in ("resistor", "inductor"):
                    # two components drawn touching each other: create a vertex at the terminal
                    v = vid(tp)
                    best = (0, v)
                else:
                    problems.append(f"{c.label or cid} 的端子 {tname} 沒有接到導線")
                    confidence -= 0.15
                    continue
            attach.setdefault(best[1], []).append((cid, tname))
    port_ids: dict[int, str] = {}
    for pi, (p, r) in enumerate(fig["ports"]):
        for v, q in enumerate(pts):
            if abs(_dist(p, q) - r) < TOL + 0.8 or _dist(p, q) < TOL:
                pid = f"P{pi + 1}"
                port_ids[v] = pid
                attach.setdefault(v, []).append((pid, "t"))
                break

    degree: dict[int, int] = {}
    for a, b in edges:
        degree[a] = degree.get(a, 0) + 1
        degree[b] = degree.get(b, 0) + 1

    # scale PDF points into editor pixels: typical two-terminal length -> 80 px
    lens = [_dist(*list(c.terminals.values())[:2]) for c in comps if len(c.terminals) == 2]
    lens = [x for x in lens if x > 1]
    scale = 80.0 / (sorted(lens)[len(lens) // 2]) if lens else 2.0
    ox, oy = fig["bbox"][0], fig["bbox"][1]

    def to_editor(p) -> dict[str, float]:  # noqa: ANN001
        return {"x": round((p[0] - ox) * scale / 20) * 20 + 80, "y": round((p[1] - oy) * scale / 20) * 20 + 80}

    for ci, c in enumerate(comps):
        if ci not in id_of or c.type == "dependent_source":
            continue
        cid = id_of[ci]
        tv = list(c.terminals.values())
        if c.type == "ground":
            pos = to_editor(tv[0]) if tv else to_editor(c.center)
            rot = 0
            pos = {"x": pos["x"], "y": pos["y"] + 20}
        else:
            if len(tv) == 2:
                mid = ((tv[0][0] + tv[1][0]) / 2, (tv[0][1] + tv[1][1]) / 2)
                dx, dy = tv[1][0] - tv[0][0], tv[1][1] - tv[0][1]
            else:
                mid, dx, dy = c.center, 1, 0
            pos = to_editor(mid)
            # editor orientation: first terminal at -x (rotation 0). For sources first terminal is pos.
            ang = math.degrees(math.atan2(dy, dx))
            rot = int(round(ang / 90.0)) * 90 % 360
        params: dict[str, Any] = {}
        if c.type == "resistor":
            params = {"resistance": c.value}
        elif c.type in ("battery", "dc_source"):
            params = {"voltage": c.value, "internalResistance": 0}
        elif c.type == "current_source":
            params = {"current": c.value}
        elif c.type == "capacitor":
            params = {"capacitance": c.value}
        elif c.type == "inductor":
            params = {"inductance": c.value}
        ctype = "dc_source" if c.type == "dc_source" else c.type
        out_components.append({
            "id": cid, "type": ctype, "label": c.label or cid, "x": pos["x"], "y": pos["y"], "rotation": rot,
            "params": params, "fault": "none", "valueText": c.value_text, "recognized": True,
            "pdfTerminals": {k: [round(v[0], 1), round(v[1], 1)] for k, v in c.terminals.items()},
        })
        if c.type != "ground" and c.value is None:
            problems.append(f"{c.label or cid} 沒有辨識到數值（需人工補上）")
            confidence -= 0.05
        if c.type != "ground" and not c.label:
            confidence -= 0.03
        if "polarity_unknown" in c.notes:
            problems.append(f"{c.label or cid} 的極性無法從圖上判斷，暫定上方為正（需人工確認）")
            confidence -= 0.1

    # Junction components at branch vertices or where several terminals meet
    junction_of: dict[int, str] = {}
    jn = 0
    for v in range(len(pts)):
        att = attach.get(v, [])
        if degree.get(v, 0) + len(att) >= 3 or len(att) >= 2:
            if v in port_ids and degree.get(v, 0) <= 1 and len(att) == 1:
                continue
            jn += 1
            jid = f"J{jn}"
            junction_of[v] = jid
            pos = to_editor(pts[v])
            out_components.append({"id": jid, "type": "junction", "label": jid, "x": pos["x"], "y": pos["y"],
                                   "rotation": 0, "params": {}, "fault": "none", "recognized": True})
    for v, pid in port_ids.items():
        pos = to_editor(pts[v])
        out_components.append({"id": pid, "type": "testpoint", "label": pid, "x": pos["x"], "y": pos["y"],
                               "rotation": 0, "params": {}, "fault": "none", "recognized": True})

    def anchor_end(v: int) -> dict[str, str] | None:
        if v in junction_of:
            return {"componentId": junction_of[v], "terminal": "j"}
        att = attach.get(v)
        if att:
            return {"componentId": att[0][0], "terminal": att[0][1]}
        return None

    wires: list[dict[str, Any]] = []
    wn = 0
    # terminals that share a junction vertex connect to the junction with a zero-length wire
    for v, jid in junction_of.items():
        for cid, t in attach.get(v, []):
            wn += 1
            wires.append({"id": f"W{wn}", "a": {"componentId": cid, "terminal": t},
                          "b": {"componentId": jid, "terminal": "j"}, "bends": []})
    adj: dict[int, list[int]] = {}
    for k, (a, b) in enumerate(edges):
        adj.setdefault(a, []).append(k)
        adj.setdefault(b, []).append(k)
    used_edges: set[int] = set()
    for start in range(len(pts)):
        if anchor_end(start) is None:
            continue
        for k in adj.get(start, []):
            if k in used_edges:
                continue
            bends: list[dict[str, float]] = []
            cur, edge = start, k
            while True:
                used_edges.add(edge)
                a, b = edges[edge]
                nxt = b if a == cur else a
                if anchor_end(nxt) is not None:
                    wn += 1
                    wires.append({"id": f"W{wn}", "a": anchor_end(start), "b": anchor_end(nxt), "bends": bends})
                    break
                nexts = [e for e in adj.get(nxt, []) if e not in used_edges]
                if not nexts:
                    wn += 1
                    pe = to_editor(pts[nxt])
                    wires.append({"id": f"W{wn}", "a": anchor_end(start), "b": {"x": pe["x"], "y": pe["y"]}, "bends": bends})
                    problems.append(f"導線在 ({pts[nxt][0]:.0f},{pts[nxt][1]:.0f}) 懸空，未接到任何元件")
                    confidence -= 0.05
                    break
                bends.append(to_editor(pts[nxt]))
                cur, edge = nxt, nexts[0]
    orphan = [k for k in range(len(edges)) if k not in used_edges]
    if orphan:
        problems.append(f"{len(orphan)} 段導線未連到任何元件（可能是標註線或箭頭）")
        confidence -= min(0.2, 0.02 * len(orphan))

    circuit = {"id": figure_key, "name": figure_key, "version": 1, "components": out_components, "wires": wires,
               "meta": {"source": "pdf_vector", "scale": scale}}
    confidence = max(0.0, min(1.0, confidence))
    return {"circuit": circuit, "problems": problems, "confidence": round(confidence, 3)}


def validate_with_solver(circuit: dict[str, Any]) -> dict[str, Any]:
    comps = circuit["components"]
    missing = [c["label"] for c in comps if c["type"] in ("resistor", "battery", "dc_source", "current_source")
               and any(v is None for v in (c.get("params") or {}).values())]
    unsupported = [c["label"] for c in comps if c["type"] not in cs.SUPPORTED_V1]
    if unsupported:
        return {"status": "unsupported", "message": f"含不支援元件：{', '.join(unsupported)}"}
    if missing:
        return {"status": "missing_values", "message": f"以下元件缺少數值，無法驗算：{', '.join(missing)}"}
    has_source = any(c["type"] in ("battery", "dc_source", "current_source") for c in comps)
    if not has_source:
        return {"status": "no_source", "message": "電路沒有電源，只能做拓撲檢查（等效電阻）。"}
    res = cs.solve(circuit)
    return {"status": res.status, "issues": res.issues, "closed": res.closed,
            "components": {k: {kk: round(vv, 6) for kk, vv in v.items()} for k, v in res.components.items()},
            "kcl_residual": res.kcl_residual}


def recognize_page(page) -> list[dict[str, Any]]:  # noqa: ANN001
    """Return recognised circuit figures for a PyMuPDF page."""
    drawings = page.get_drawings()
    rec = extract_primitives(drawings)
    if not rec.components:
        return []
    spans = []
    for b in page.get_text("dict")["blocks"]:
        for line in b.get("lines", []):
            for s in line["spans"]:
                if s["text"].strip():
                    spans.append({"text": s["text"], "bbox": s["bbox"], "size": s["size"]})
    figs = cluster_figures(rec)
    results = []
    for i, fig in enumerate(figs):
        x0, y0, x1, y1 = fig["bbox"]
        near_spans = [s for s in spans if s["bbox"][0] > x0 - 40 and s["bbox"][2] < x1 + 40
                      and s["bbox"][1] > y0 - 30 and s["bbox"][3] < y1 + 30 and len(s["text"].strip()) <= 12]
        assign_labels(fig["components"], near_spans)
        for c in fig["components"]:
            if "polarity_unknown" in c.notes and len(c.terminals) == 2:
                plus = [s for s in near_spans if s["text"].strip() == "+"
                        and c.bbox[0] - 2 <= (s["bbox"][0] + s["bbox"][2]) / 2 <= c.bbox[2] + 2
                        and c.bbox[1] - 2 <= (s["bbox"][1] + s["bbox"][3]) / 2 <= c.bbox[3] + 2]
                if plus:
                    pc = ((plus[0]["bbox"][0] + plus[0]["bbox"][2]) / 2, (plus[0]["bbox"][1] + plus[0]["bbox"][3]) / 2)
                    t1, t2 = c.terminals["pos"], c.terminals["neg"]
                    if _dist(pc, t2) < _dist(pc, t1):
                        c.terminals = {"pos": t2, "neg": t1}
                    c.notes = [n for n in c.notes if n != "polarity_unknown"] + ["polarity_from_plus_sign"]
        built = build_circuit(fig, f"p{page.number + 1}_f{i + 1}")
        caption = None
        below = [s for s in spans if y1 < s["bbox"][1] < y1 + 80 and s["bbox"][0] < x1 + 40 and s["bbox"][2] > x0 - 40
                 and len(s["text"].strip()) > 4]
        if below:
            caption = below[0]["text"].strip()
        types = sorted({c.type for c in fig["components"]})
        results.append({
            "index": i + 1, "bbox": [round(v, 1) for v in fig["bbox"]], "caption": caption,
            "component_types": types,
            "component_list": [{"type": c.type, "label": c.label, "value": c.value, "value_text": c.value_text}
                               for c in fig["components"]],
            "wire_segments": len(fig["segments"]), "junction_dots": len(fig["dots"]), "ports": len(fig["ports"]),
            **built,
        })
    return results

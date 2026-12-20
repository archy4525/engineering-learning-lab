"""DC circuit solver using Modified Nodal Analysis (MNA).

Circuit JSON (shared with the frontend editor, see frontend/src/circuit/model.ts):
{
  "components": [{"id","type","label","x","y","rotation","params":{...},"fault":"none|open|short"}],
  "wires": [{"id","a":End,"b":End,"bends":[...]}]   End = {"componentId","terminal"} | {"x","y"}
}
Electrical connectivity comes only from wires and terminals, never from screen positions.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any

import numpy as np

GMIN = 1e-12
AMMETER_R = 0.01
VOLTMETER_R = 10e6
SHORT_RESISTANCE = 0.1  # source sees less than this -> short circuit warning
OL_RESISTANCE = 40e6

TERMINALS: dict[str, list[str]] = {
    "dc_source": ["pos", "neg"], "battery": ["pos", "neg"], "current_source": ["pos", "neg"],
    "resistor": ["a", "b"], "variable_resistor": ["a", "b"], "switch": ["a", "b"], "lamp": ["a", "b"],
    "ground": ["g"], "junction": ["j"], "testpoint": ["t"], "voltmeter": ["pos", "neg"],
    "ammeter": ["pos", "neg"], "capacitor": ["a", "b"], "inductor": ["a", "b"], "fuse": ["a", "b"],
}
SUPPORTED_V1 = set(TERMINALS)


def terminal_key(cid: str, term: str) -> str:
    return f"{cid}:{term}"


class UnionFind:
    def __init__(self) -> None:
        self.parent: dict[str, str] = {}

    def add(self, x: str) -> None:
        self.parent.setdefault(x, x)

    def find(self, x: str) -> str:
        self.add(x)
        root = x
        while self.parent[root] != root:
            root = self.parent[root]
        while self.parent[x] != root:
            self.parent[x], x = root, self.parent[x]
        return root

    def union(self, a: str, b: str) -> None:
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            if ra < rb:
                self.parent[rb] = ra
            else:
                self.parent[ra] = rb


@dataclass
class Element:
    kind: str  # R | V | I
    cid: str
    n1: str  # terminal key (a / pos)
    n2: str  # terminal key (b / neg)
    value: float


@dataclass
class SolveResult:
    status: str  # ok | open | short_circuit | source_shorted | conflicting_sources | unsolvable | empty
    node_of: dict[str, str] = field(default_factory=dict)  # terminal key -> node id
    node_voltage: dict[str, float] = field(default_factory=dict)
    components: dict[str, dict[str, float]] = field(default_factory=dict)
    issues: list[dict[str, Any]] = field(default_factory=list)
    closed: bool = False
    kcl_residual: float = 0.0
    reference_node: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "status": self.status, "node_of": self.node_of, "node_voltage": self.node_voltage,
            "components": self.components, "issues": self.issues, "closed": self.closed,
            "kcl_residual": self.kcl_residual, "reference_node": self.reference_node,
        }


def _num(params: dict[str, Any], key: str, default: float) -> float:
    try:
        v = float(params.get(key, default))
        return v if math.isfinite(v) else default
    except (TypeError, ValueError):
        return default


def _end_key(end: dict[str, Any], wire_id: str, side: str) -> str:
    if end and end.get("componentId") and end.get("terminal"):
        return terminal_key(end["componentId"], end["terminal"])
    return f"wire:{wire_id}:{side}"


def build_connectivity(circuit: dict[str, Any], *, powered: bool = True, extra_shorts: list[tuple[str, str]] | None = None):
    """Return (uf, elements, ideal_conductor_components, terminals)."""
    uf = UnionFind()
    elements: list[Element] = []
    comps = circuit.get("components", [])
    all_terms: list[str] = []
    for c in comps:
        for t in TERMINALS.get(c.get("type", ""), []):
            k = terminal_key(c["id"], t)
            uf.add(k)
            all_terms.append(k)
    for w in circuit.get("wires", []):
        ka = _end_key(w.get("a") or {}, w["id"], "a")
        kb = _end_key(w.get("b") or {}, w["id"], "b")
        uf.add(ka)
        uf.add(kb)
        uf.union(ka, kb)
        all_terms.extend([ka, kb])
    for a, b in extra_shorts or []:
        uf.union(a, b)

    for c in comps:
        ctype = c.get("type")
        cid = c["id"]
        p = c.get("params") or {}
        fault = c.get("fault") or "none"
        terms = TERMINALS.get(ctype, [])
        if len(terms) != 2:
            continue
        k1, k2 = terminal_key(cid, terms[0]), terminal_key(cid, terms[1])
        if fault == "open":
            continue
        if fault == "short":
            uf.union(k1, k2)
            continue
        if ctype in ("resistor", "variable_resistor"):
            elements.append(Element("R", cid, k1, k2, max(_num(p, "resistance", 100.0), 1e-6)))
        elif ctype == "lamp":
            elements.append(Element("R", cid, k1, k2, max(_num(p, "resistance", 24.0), 1e-6)))
        elif ctype in ("switch",):
            if bool(p.get("closed", False)):
                uf.union(k1, k2)
        elif ctype == "fuse":
            if not bool(p.get("blown", False)):
                uf.union(k1, k2)
        elif ctype == "inductor":  # DC steady state: ideal conductor
            uf.union(k1, k2)
        elif ctype == "capacitor":  # DC steady state: open
            continue
        elif ctype == "ammeter":
            elements.append(Element("R", cid, k1, k2, AMMETER_R))
        elif ctype == "voltmeter":
            elements.append(Element("R", cid, k1, k2, VOLTMETER_R))
        elif ctype in ("dc_source", "battery"):
            if not powered or not bool(p.get("on", True)):
                continue
            v = _num(p, "voltage", 12.0)
            rint = _num(p, "internalResistance", 0.0)
            if rint > 0:
                mid = f"{cid}:__int"
                uf.add(mid)
                elements.append(Element("V", cid, mid, k2, v))
                elements.append(Element("R", cid + "#rint", k1, mid, rint))
            else:
                elements.append(Element("V", cid, k1, k2, v))
        elif ctype == "current_source":
            if not powered:
                continue
            elements.append(Element("I", cid, k1, k2, _num(p, "current", 0.01)))
    return uf, elements, all_terms


def solve(circuit: dict[str, Any], *, powered: bool = True, meter_elements: list[Element] | None = None,
          extra_shorts: list[tuple[str, str]] | None = None) -> SolveResult:
    comps = circuit.get("components", [])
    if not comps:
        return SolveResult(status="empty")
    uf, elements, all_terms = build_connectivity(circuit, powered=powered, extra_shorts=extra_shorts)
    for m in meter_elements or []:
        uf.add(m.n1)
        uf.add(m.n2)
        elements.append(m)

    node_of = {t: uf.find(t) for t in set(all_terms) | {e.n1 for e in elements} | {e.n2 for e in elements}}
    res = SolveResult(status="ok", node_of=node_of)

    # ground / reference
    grounds = [uf.find(terminal_key(c["id"], "g")) for c in comps if c.get("type") == "ground"]
    vsrcs = [e for e in elements if e.kind == "V"]
    ref: str | None = grounds[0] if grounds else None
    if len(set(grounds)) > 1:
        for g in set(grounds[1:]):
            # all grounds are the same node electrically
            uf.union(grounds[0], g)
        node_of = {t: uf.find(t) for t in node_of}
        res.node_of = node_of
        ref = uf.find(grounds[0])
    if ref is None:
        if vsrcs:
            ref = uf.find(vsrcs[0].n2)
        elif elements:
            ref = uf.find(elements[0].n2)
        else:
            ref = next(iter(node_of.values()))
        res.issues.append({"code": "no_reference", "severity": "info",
                           "message": "電路沒有接地，已自動以電源負極作為 0 V 參考點。"})
    res.reference_node = ref

    # ideal source shorted
    for e in vsrcs:
        if uf.find(e.n1) == uf.find(e.n2):
            res.status = "source_shorted"
            res.issues.append({"code": "source_shorted", "severity": "error", "componentId": e.cid,
                               "message": "理想電壓源兩端被導線直接短路，電流理論上為無限大，無有限解。"})
    if res.status == "source_shorted":
        return res

    nodes = sorted({uf.find(e.n1) for e in elements} | {uf.find(e.n2) for e in elements} | {ref})
    idx = {n: i for i, n in enumerate([n for n in nodes if n != ref])}
    n = len(idx)
    m = len(vsrcs)
    size = n + m
    if size == 0:
        res.status = "open"
        return res
    A = np.zeros((size, size))
    z = np.zeros(size)

    def stamp_g(a: str, b: str, g: float) -> None:
        ia, ib = idx.get(uf.find(a)), idx.get(uf.find(b))
        if ia is not None:
            A[ia, ia] += g
        if ib is not None:
            A[ib, ib] += g
        if ia is not None and ib is not None:
            A[ia, ib] -= g
            A[ib, ia] -= g

    for i in range(n):
        A[i, i] += GMIN
    vi = 0
    vindex: dict[int, int] = {}
    for k, e in enumerate(elements):
        if e.kind == "R":
            stamp_g(e.n1, e.n2, 1.0 / e.value)
        elif e.kind == "I":
            # current e.value flows out of the source's pos terminal into the circuit
            ip, ineg = idx.get(uf.find(e.n1)), idx.get(uf.find(e.n2))
            if ip is not None:
                z[ip] += e.value
            if ineg is not None:
                z[ineg] -= e.value
        elif e.kind == "V":
            row = n + vi
            vindex[k] = row
            ip, ineg = idx.get(uf.find(e.n1)), idx.get(uf.find(e.n2))
            if ip is not None:
                A[ip, row] += 1
                A[row, ip] += 1
            if ineg is not None:
                A[ineg, row] -= 1
                A[row, ineg] -= 1
            z[row] = e.value
            vi += 1

    try:
        cond = np.linalg.cond(A)
        if not math.isfinite(cond) or cond > 1e18:
            raise np.linalg.LinAlgError("singular")
        x = np.linalg.solve(A, z)
    except np.linalg.LinAlgError:
        # parallel voltage sources / source loops
        res.status = "conflicting_sources" if m > 1 else "unsolvable"
        res.issues.append({"code": res.status, "severity": "error",
                           "message": "理想電壓源形成迴路或互相並聯，方程式無唯一解。" if m > 1 else "電路方程式無法求解。"})
        return res

    def volt(key: str) -> float:
        r = uf.find(key)
        i = idx.get(r)
        return 0.0 if i is None else float(x[i])

    for node in nodes:
        res.node_voltage[node] = volt(node)

    # element currents (positive = from n1 to n2 through element; for V: current leaving pos into circuit)
    branch: dict[str, dict[str, float]] = {}
    for k, e in enumerate(elements):
        v1, v2 = volt(e.n1), volt(e.n2)
        if e.kind == "R":
            i = (v1 - v2) / e.value
            branch[e.cid] = {"voltage": v1 - v2, "current": i, "power": (v1 - v2) * i}
        elif e.kind == "V":
            i_into_pos = float(x[vindex[k]])  # MNA unknown = current entering + terminal from circuit... sign below
            i_out = -i_into_pos
            branch[e.cid] = {"voltage": v1 - v2, "current": i_out, "power": (v1 - v2) * i_out}
        elif e.kind == "I":
            branch[e.cid] = {"voltage": v1 - v2, "current": e.value, "power": (v1 - v2) * e.value}
            if abs(v1 - v2) > 1e6:
                res.issues.append({"code": "current_source_open", "severity": "error", "componentId": e.cid,
                                   "message": "電流源沒有形成閉合迴路（開路）。"})
                res.status = "unsolvable"
    # KCL residual (on non-reference nodes)
    inj = {nd: 0.0 for nd in nodes}
    for e in elements:
        cur = branch.get(e.cid, {}).get("current")
        if cur is None:
            continue
        sign = 1.0 if e.kind in ("V", "I") else -1.0
        inj[uf.find(e.n1)] += sign * cur
        inj[uf.find(e.n2)] -= sign * cur
    res.kcl_residual = max((abs(v) for nd, v in inj.items() if nd != ref), default=0.0)

    branch_all = {k: dict(v) for k, v in branch.items()}
    # merge internal resistance into the battery result
    for cid in list(branch):
        if cid.endswith("#rint"):
            base = cid[:-5]
            if base in branch:
                c = next(c for c in comps if c["id"] == base)
                t = TERMINALS[c["type"]]
                vt = volt(terminal_key(base, t[0])) - volt(terminal_key(base, t[1]))
                branch[base]["voltage"] = vt
                branch[base]["power"] = vt * branch[base]["current"]
            del branch[cid]

    # report all two-terminal components (including ideal conductors / open ones)
    for c in comps:
        cid, ctype = c["id"], c.get("type")
        terms = TERMINALS.get(ctype, [])
        if len(terms) != 2:
            continue
        v = volt(terminal_key(cid, terms[0])) - volt(terminal_key(cid, terms[1]))
        if cid in branch:
            res.components[cid] = branch[cid]
        else:
            res.components[cid] = {"voltage": v, "current": 0.0, "power": 0.0}
            if ctype == "switch" and c.get("params", {}).get("closed") and (c.get("fault") or "none") == "none":
                res.components[cid]["current"] = float("nan")  # ideal conductor: current from KCL below

    _fill_ideal_currents(circuit, elements, res, branch_all)
    for cid, d in res.components.items():
        if math.isnan(d["current"]):
            d["current"] = 0.0

    # closed / short detection
    src_currents = [abs(res.components[e.cid]["current"]) for e in vsrcs if e.cid in res.components]
    res.closed = any(i > 1e-9 for i in src_currents) or (
        any(e.kind == "I" for e in elements) and res.status == "ok")
    for e in vsrcs:
        cur = abs(res.components[e.cid]["current"])
        if cur > 1e-12 and abs(e.value) / cur < SHORT_RESISTANCE:
            res.status = "short_circuit"
            res.issues.append({"code": "short_circuit", "severity": "error", "componentId": e.cid,
                               "message": f"電源外部電阻小於 {SHORT_RESISTANCE} Ω，形成短路（電流 {cur:.1f} A）。"})
    if res.status == "ok" and vsrcs and not res.closed:
        res.status = "open"
        res.issues.append({"code": "open_circuit", "severity": "warning", "message": "電路沒有形成閉合迴路，電源沒有輸出電流。"})

    # overpower
    for c in comps:
        if c.get("type") in ("resistor", "variable_resistor", "lamp") and c["id"] in res.components:
            raw = (c.get("params") or {}).get("ratedPower")
            if raw is None:
                continue  # textbook circuits are ideal: no power rating given
            rated = _num(c.get("params") or {}, "ratedPower", 0.25)
            pw = abs(res.components[c["id"]]["power"])
            res.components[c["id"]]["ratedPower"] = rated
            if pw > rated * 1.0001:
                res.issues.append({"code": "over_power", "severity": "warning", "componentId": c["id"],
                                   "message": f"{c.get('label') or c['id']} 功率 {pw:.3g} W 超過額定 {rated:g} W。"})

    # floating islands / dangling terminals
    degree: dict[str, int] = {}
    for e in elements:
        for t in (e.n1, e.n2):
            degree[uf.find(t)] = degree.get(uf.find(t), 0) + 1
    for c in comps:
        for t in TERMINALS.get(c.get("type", ""), []):
            r = uf.find(terminal_key(c["id"], t))
            if c.get("type") in ("resistor", "variable_resistor", "lamp", "dc_source", "battery") and degree.get(r, 0) <= 1:
                group = [k for k, v in node_of.items() if v == r]
                if len([g for g in group if not g.startswith("wire:")]) <= 1:
                    res.issues.append({"code": "dangling_terminal", "severity": "info", "componentId": c["id"],
                                       "terminal": t, "message": f"{c.get('label') or c['id']} 的端子 {t} 沒有連接。"})
    return res


def _fill_ideal_currents(circuit, elements, res, branch_all) -> None:  # noqa: ANN001
    """Currents through closed switches cannot come from Ohm's law (zero resistance).
    For a switch whose two terminals are joined only through itself, compute current via KCL on one side."""
    for c in circuit.get("components", []):
        if c.get("type") != "switch" or c["id"] not in res.components:
            continue
        if not math.isnan(res.components[c["id"]]["current"]):
            continue
        # Build the set of terminals connected to side 'a' without passing through this switch.
        sub = {**circuit, "components": [x for x in circuit["components"] if x["id"] != c["id"]]}
        uf2, _, _ = build_connectivity(sub)
        side_a = uf2.find(terminal_key(c["id"], "a"))
        side_b = uf2.find(terminal_key(c["id"], "b"))
        if side_a == side_b:
            res.components[c["id"]]["current"] = 0.0  # bypassed by a parallel wire
            res.components[c["id"]]["ambiguous"] = 1.0
            continue
        total = 0.0
        for e in elements:
            cur = branch_all.get(e.cid, {}).get("current")
            if cur is None or math.isnan(cur):
                continue
            a_in, b_in = uf2.find(e.n1) == side_a, uf2.find(e.n2) == side_a
            if e.kind in ("V", "I"):
                total += (cur if a_in else 0.0) - (cur if b_in else 0.0)
            else:
                total += (-cur if a_in else 0.0) + (cur if b_in else 0.0)
        # net current injected into side a by elements must leave through the switch a->b
        res.components[c["id"]]["current"] = total


def node_between(res: SolveResult, key_a: str, key_b: str) -> tuple[str | None, str | None]:
    return res.node_of.get(key_a), res.node_of.get(key_b)


def voltage_between(circuit: dict[str, Any], key_a: str, key_b: str, powered: bool = True) -> float | None:
    res = solve(circuit, powered=powered)
    if res.status in ("source_shorted", "conflicting_sources", "unsolvable", "empty"):
        return None
    na, nb = res.node_of.get(key_a), res.node_of.get(key_b)
    if na is None or nb is None:
        return None
    return res.node_voltage.get(na, 0.0) - res.node_voltage.get(nb, 0.0)


def equivalent_resistance(circuit: dict[str, Any], key_a: str, key_b: str) -> float:
    """Resistance between two terminal keys with every independent source deactivated
    (ideal voltage sources shorted, current sources opened, voltmeters removed, ammeters shorted).
    Returns math.inf when there is no conducting path."""
    uf = UnionFind()
    resistors: list[tuple[str, str, float]] = []
    for c in circuit.get("components", []):
        for t in TERMINALS.get(c.get("type", ""), []):
            uf.add(terminal_key(c["id"], t))
    for w in circuit.get("wires", []):
        uf.union(_end_key(w.get("a") or {}, w["id"], "a"), _end_key(w.get("b") or {}, w["id"], "b"))
    for c in circuit.get("components", []):
        t, cid, p = c.get("type"), c["id"], c.get("params") or {}
        terms = TERMINALS.get(t, [])
        if len(terms) != 2:
            continue
        k1, k2 = terminal_key(cid, terms[0]), terminal_key(cid, terms[1])
        fault = c.get("fault") or "none"
        if fault == "open":
            continue
        if fault == "short":
            uf.union(k1, k2)
            continue
        if t in ("resistor", "variable_resistor"):
            resistors.append((k1, k2, max(_num(p, "resistance", 100.0), 1e-6)))
        elif t == "lamp":
            resistors.append((k1, k2, max(_num(p, "resistance", 24.0), 1e-6)))
        elif t == "switch":
            if bool(p.get("closed", False)):
                uf.union(k1, k2)
        elif t == "fuse":
            if not bool(p.get("blown", False)):
                uf.union(k1, k2)
        elif t in ("inductor", "ammeter"):
            uf.union(k1, k2)
        elif t in ("dc_source", "battery"):
            rint = _num(p, "internalResistance", 0.0)
            if rint > 0:
                resistors.append((k1, k2, rint))
            else:
                uf.union(k1, k2)
        # capacitor, current_source, voltmeter: open
    uf.add(key_a)
    uf.add(key_b)
    ra, rb = uf.find(key_a), uf.find(key_b)
    if ra == rb:
        return 0.0
    nodes = sorted({uf.find(a) for a, _, _ in resistors} | {uf.find(b) for _, b, _ in resistors} | {ra, rb})
    idx = {nd: i for i, nd in enumerate([x for x in nodes if x != rb])}
    A = np.zeros((len(idx), len(idx)))
    z = np.zeros(len(idx))
    for i in range(len(idx)):
        A[i, i] += GMIN
    for a, b, r in resistors:
        g = 1.0 / r
        ia, ib = idx.get(uf.find(a)), idx.get(uf.find(b))
        if ia is not None:
            A[ia, ia] += g
        if ib is not None:
            A[ib, ib] += g
        if ia is not None and ib is not None:
            A[ia, ib] -= g
            A[ib, ia] -= g
    z[idx[ra]] = 1.0  # 1 A test current into node a, returning through node b
    x = np.linalg.solve(A, z)
    r = float(x[idx[ra]])
    return math.inf if r > OL_RESISTANCE * 10 else r


def resistance_seen_by_source(circuit: dict[str, Any], source_id: str) -> float:
    """Equivalent resistance of the network connected across a source (the source itself removed)."""
    sub = {**circuit, "components": [
        ({**c, "fault": "open"} if c["id"] == source_id else c) for c in circuit.get("components", [])
    ]}
    return equivalent_resistance(sub, terminal_key(source_id, "pos"), terminal_key(source_id, "neg"))


def series_resistance(values: list[float]) -> float:
    return float(sum(values))


def parallel_resistance(values: list[float]) -> float:
    return float(1.0 / sum(1.0 / v for v in values))


def components_in_series(circuit: dict[str, Any], ids: list[str]) -> bool:
    """True when the components form a chain where every shared node joins exactly two element terminals."""
    uf, elements, _ = build_connectivity(circuit)
    deg: dict[str, int] = {}
    for e in elements:
        for t in (e.n1, e.n2):
            r = uf.find(t)
            deg[r] = deg.get(r, 0) + 1
    comp_nodes = {}
    for c in circuit["components"]:
        if c["id"] in ids:
            t = TERMINALS[c["type"]]
            comp_nodes[c["id"]] = (uf.find(terminal_key(c["id"], t[0])), uf.find(terminal_key(c["id"], t[1])))
    if len(comp_nodes) != len(ids):
        return False
    # chain check: build graph among the given components
    adj: dict[str, set[str]] = {i: set() for i in ids}
    for i in ids:
        for j in ids:
            if i < j:
                shared = set(comp_nodes[i]) & set(comp_nodes[j])
                for s in shared:
                    if deg.get(s, 0) == 2:
                        adj[i].add(j)
                        adj[j].add(i)
    ends = [i for i in ids if len(adj[i]) == 1]
    if len(ids) == 1:
        return True
    if len(ends) != 2 or any(len(adj[i]) > 2 for i in ids):
        return False
    seen = {ends[0]}
    stack = [ends[0]]
    while stack:
        cur = stack.pop()
        for nb in adj[cur]:
            if nb not in seen:
                seen.add(nb)
                stack.append(nb)
    return len(seen) == len(ids)


def components_in_parallel(circuit: dict[str, Any], ids: list[str]) -> bool:
    uf, _, _ = build_connectivity(circuit)
    pairs = set()
    for c in circuit["components"]:
        if c["id"] in ids:
            t = TERMINALS[c["type"]]
            pairs.add(frozenset((uf.find(terminal_key(c["id"], t[0])), uf.find(terminal_key(c["id"], t[1])))))
    return len(pairs) == 1 and len(next(iter(pairs))) == 2 and len(ids) >= 2

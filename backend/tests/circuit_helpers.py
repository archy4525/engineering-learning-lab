"""Small builder for test circuits in the shared Circuit JSON format."""
from __future__ import annotations

import itertools

_ids = itertools.count(1)


class CB:
    def __init__(self) -> None:
        self.components: list[dict] = []
        self.wires: list[dict] = []

    def add(self, ctype: str, cid: str, x: float = 0, y: float = 0, **params) -> str:
        fault = params.pop("fault", "none")
        self.components.append({"id": cid, "type": ctype, "label": cid, "x": x, "y": y, "rotation": 0,
                                "params": params, "fault": fault})
        return cid

    def wire(self, a: str, b: str, wid: str | None = None, bends: list | None = None) -> str:
        wid = wid or f"w{next(_ids)}"
        ca, ta = a.split(".")
        cb, tb = b.split(".")
        self.wires.append({"id": wid, "a": {"componentId": ca, "terminal": ta},
                           "b": {"componentId": cb, "terminal": tb}, "bends": bends or []})
        return wid

    def dangling(self, a: str, x: float, y: float, wid: str | None = None) -> str:
        wid = wid or f"w{next(_ids)}"
        ca, ta = a.split(".")
        self.wires.append({"id": wid, "a": {"componentId": ca, "terminal": ta}, "b": {"x": x, "y": y}, "bends": []})
        return wid

    @property
    def circuit(self) -> dict:
        return {"components": self.components, "wires": self.wires}


def simple_loop(v: float = 12, r: float = 4) -> CB:
    b = CB()
    b.add("battery", "B1", voltage=v)
    b.add("resistor", "R1", resistance=r)
    b.wire("B1.pos", "R1.a")
    b.wire("R1.b", "B1.neg")
    return b

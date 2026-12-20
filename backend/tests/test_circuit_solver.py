import math

import pytest

from app.services import circuit_solver as cs

from .circuit_helpers import CB, simple_loop


def test_ohms_law_12v_4ohm_gives_3a():
    res = cs.solve(simple_loop(12, 4).circuit)
    assert res.status == "ok"
    assert res.closed
    assert res.components["R1"]["current"] == pytest.approx(3.0)
    assert res.components["B1"]["current"] == pytest.approx(3.0)
    assert res.components["R1"]["power"] == pytest.approx(36.0)
    assert res.kcl_residual < 1e-9


def test_series_20_plus_30_is_50():
    b = CB()
    b.add("battery", "B1", voltage=10)
    b.add("resistor", "R1", resistance=20)
    b.add("resistor", "R2", resistance=30)
    b.wire("B1.pos", "R1.a")
    b.wire("R1.b", "R2.a")
    b.wire("R2.b", "B1.neg")
    assert cs.equivalent_resistance(b.circuit, "B1.pos".replace(".", ":"), "B1.neg".replace(".", ":")) == 0.0
    assert cs.resistance_seen_by_source(b.circuit, "B1") == pytest.approx(50.0)
    res = cs.solve(b.circuit)
    assert res.components["R1"]["current"] == pytest.approx(0.2)
    # KVL: drops sum to source voltage
    assert res.components["R1"]["voltage"] + res.components["R2"]["voltage"] == pytest.approx(10.0)
    assert cs.components_in_series(b.circuit, ["R1", "R2"])
    assert not cs.components_in_parallel(b.circuit, ["R1", "R2"])


def test_parallel_10_and_10_is_5():
    b = CB()
    b.add("battery", "B1", voltage=10)
    b.add("resistor", "R1", resistance=10)
    b.add("resistor", "R2", resistance=10)
    b.add("junction", "J1")
    b.add("junction", "J2")
    b.wire("B1.pos", "J1.j")
    b.wire("J1.j", "R1.a")
    b.wire("J1.j", "R2.a")
    b.wire("R1.b", "J2.j")
    b.wire("R2.b", "J2.j")
    b.wire("J2.j", "B1.neg")
    res = cs.solve(b.circuit)
    assert res.components["B1"]["current"] == pytest.approx(2.0)
    assert res.components["R1"]["current"] + res.components["R2"]["current"] == pytest.approx(2.0)
    assert cs.components_in_parallel(b.circuit, ["R1", "R2"])
    assert not cs.components_in_series(b.circuit, ["R1", "R2"])
    # with sources deactivated, the battery shorts the two nodes; measure across R1 with battery removed
    b2 = CB()
    b2.add("resistor", "R1", resistance=10)
    b2.add("resistor", "R2", resistance=10)
    b2.wire("R1.a", "R2.a")
    b2.wire("R1.b", "R2.b")
    assert cs.equivalent_resistance(b2.circuit, "R1:a", "R1:b") == pytest.approx(5.0)


def test_unloaded_divider_12v_gives_6v():
    b = CB()
    b.add("battery", "B1", voltage=12)
    b.add("resistor", "R1", resistance=1000)
    b.add("resistor", "R2", resistance=1000)
    b.add("ground", "G")
    b.wire("B1.pos", "R1.a")
    b.wire("R1.b", "R2.a")
    b.wire("R2.b", "B1.neg")
    b.wire("B1.neg", "G.g")
    v = cs.voltage_between(b.circuit, "R2:a", "G:g")
    assert v == pytest.approx(6.0)


def test_switch_open_stops_current_and_closed_reports_current():
    b = CB()
    b.add("battery", "B1", voltage=12)
    b.add("switch", "S1", closed=False)
    b.add("lamp", "L1", resistance=24)
    b.wire("B1.pos", "S1.a")
    b.wire("S1.b", "L1.a")
    b.wire("L1.b", "B1.neg")
    res = cs.solve(b.circuit)
    assert res.status == "open"
    assert res.components["L1"]["current"] == pytest.approx(0.0)
    b.components[1]["params"]["closed"] = True
    res = cs.solve(b.circuit)
    assert res.status == "ok"
    assert res.components["L1"]["current"] == pytest.approx(0.5)
    assert res.components["S1"]["current"] == pytest.approx(0.5)


def test_ideal_source_short_has_no_finite_solution():
    b = CB()
    b.add("battery", "B1", voltage=12)
    b.wire("B1.pos", "B1.neg")
    res = cs.solve(b.circuit)
    assert res.status == "source_shorted"
    assert "B1" not in res.components or not res.closed


def test_short_through_ammeter_detected():
    b = CB()
    b.add("battery", "B1", voltage=12)
    b.add("ammeter", "A1")
    b.wire("B1.pos", "A1.pos")
    b.wire("A1.neg", "B1.neg")
    res = cs.solve(b.circuit)
    assert res.status == "short_circuit"


def test_crossing_wires_without_junction_do_not_connect():
    # Two independent loops drawn so that wires visually cross: no shared terminal -> independent
    b = CB()
    b.add("battery", "B1", x=0, y=0, voltage=10)
    b.add("resistor", "R1", x=100, y=0, resistance=10)
    b.add("battery", "B2", x=50, y=-50, voltage=5)
    b.add("resistor", "R2", x=50, y=50, resistance=5)
    b.wire("B1.pos", "R1.a", bends=[{"x": 50, "y": 0}])
    b.wire("R1.b", "B1.neg")
    b.wire("B2.pos", "R2.a", bends=[{"x": 50, "y": 0}])  # passes through the same point
    b.wire("R2.b", "B2.neg")
    res = cs.solve(b.circuit)
    assert res.components["R1"]["current"] == pytest.approx(1.0)
    assert res.components["R2"]["current"] == pytest.approx(1.0)


def test_layout_change_does_not_change_result():
    b = simple_loop(9, 3)
    r1 = cs.solve(b.circuit).components["R1"]["current"]
    for c in b.components:
        c["x"] += 300
        c["y"] -= 77
        c["rotation"] = 90
    r2 = cs.solve(b.circuit).components["R1"]["current"]
    assert r1 == pytest.approx(r2) == pytest.approx(3.0)


def test_open_fault_and_dangling_wire():
    b = simple_loop(12, 4)
    b.components[1]["fault"] = "open"
    res = cs.solve(b.circuit)
    assert res.status == "open"
    b = CB()
    b.add("battery", "B1", voltage=12)
    b.add("resistor", "R1", resistance=4)
    b.wire("B1.pos", "R1.a")
    b.dangling("R1.b", 10, 10)
    res = cs.solve(b.circuit)
    assert res.status == "open"
    assert any(i["code"] == "dangling_terminal" for i in res.issues)


def test_conflicting_parallel_sources():
    b = CB()
    b.add("battery", "B1", voltage=12)
    b.add("battery", "B2", voltage=9)
    b.wire("B1.pos", "B2.pos")
    b.wire("B1.neg", "B2.neg")
    res = cs.solve(b.circuit)
    assert res.status == "conflicting_sources"


def test_over_power_warning_only_with_rating():
    b = simple_loop(12, 4)
    assert not any(i["code"] == "over_power" for i in cs.solve(b.circuit).issues)
    b.components[1]["params"]["ratedPower"] = 0.25
    assert any(i["code"] == "over_power" for i in cs.solve(b.circuit).issues)


def test_internal_resistance_and_open_path_resistance():
    b = CB()
    b.add("battery", "B1", voltage=12, internalResistance=2)
    b.add("resistor", "R1", resistance=4)
    b.wire("B1.pos", "R1.a")
    b.wire("R1.b", "B1.neg")
    res = cs.solve(b.circuit)
    assert res.components["R1"]["current"] == pytest.approx(2.0)
    assert res.components["B1"]["voltage"] == pytest.approx(8.0)
    b2 = CB()
    b2.add("resistor", "R1", resistance=4)
    assert math.isinf(cs.equivalent_resistance(b2.circuit, "R1:a", "R1:b")) is False
    b3 = CB()
    b3.add("resistor", "R1", resistance=4, fault="open")
    assert math.isinf(cs.equivalent_resistance(b3.circuit, "R1:a", "R1:b"))

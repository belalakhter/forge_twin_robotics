import asyncio
import sqlite3
from itertools import pairwise

import pytest
from pydantic import ValidationError

from data.generate import simulate
from forgetwin import analytics
from forgetwin.database import Database
from forgetwin.messages import Command
from forgetwin.opc import TAGS, OpcServer
from forgetwin.plant import GAP, Plant

NOW = 1_800_000_000_000


@pytest.fixture
def database(tmp_path):
    return Database(tmp_path / "test.db")


def sample(station, second, state="processing", vibration=1.0):
    return {
        "station": station,
        "ts": NOW - second * 1000,
        "state": state,
        "temperature": 40,
        "vibration": vibration,
        "current": 5,
        "speed": 0.9,
    }


def test_line_produces_parts_in_order():
    telemetry, inspections, _ = simulate(900)
    serials = [serial for _, serial, _, _ in inspections]
    assert serials == sorted(serials)
    assert 55 <= len(serials) <= 70
    assert max(row[3] for row in telemetry) < 85


def test_parts_never_overlap():
    plant = Plant(1)
    for machine in plant.machines:
        machine.conveyor, machine.setpoint = True, 1.0
    for _ in range(2000):
        plant.step(0.05)
        positions = [part.position for part in plant.parts]
        assert all(a - b >= GAP - 1e-6 for a, b in pairwise(positions))


def test_lost_field_signal_reads_as_unsafe():
    plant = Plant(1)
    plant.disturb("S2", "guard_open", True)
    inputs = plant.discrete_inputs(plant.by_id["S2"])
    assert inputs[2] is False and inputs[3] is True


def test_service_restores_worn_bearing():
    plant = Plant(1)
    mill = plant.by_id["S2"]
    mill.wear = 1.0
    plant.disturb("S2", "service", True)
    assert mill.wear == 0


def test_oee_multiplies_its_three_factors(database):
    rows = [sample("S1", s) for s in range(100)] + [sample("S2", s, "faulted" if s < 20 else "processing") for s in range(100)]
    database.add_telemetry(rows)
    for serial in range(5):
        database.add_inspection({"serial": serial, "ts": NOW - 1000 * serial, "diameter": 50, "ok": serial > 0})
    result = analytics.oee(database, NOW, 60)
    assert result["availability"] == 0.8
    assert result["quality"] == 0.8
    assert result["performance"] == round(5 * 12.25 / 80, 4)
    assert result["oee"] == pytest.approx(0.8 * 0.8 * result["performance"], abs=1e-4)


def test_empty_history_gives_zero_not_an_error(database):
    assert analytics.oee(database, NOW, 60)["oee"] == 0
    assert all(item["health"] is None for item in analytics.maintenance(database, NOW))


def test_forecast_finds_the_time_to_the_limit():
    points = [(i * 60_000, 2 + i / 60) for i in range(60)]
    result = analytics.forecast(points, 5)
    assert result["slope_per_hour"] == pytest.approx(1, abs=0.01)
    assert result["hours_to_limit"] == pytest.approx(2.02, abs=0.02)


def test_forecast_ignores_flat_and_noisy_data():
    flat = [(i * 60_000, 2.0) for i in range(60)]
    noisy = [(i * 60_000, 2 + (i % 2)) for i in range(60)]
    assert analytics.forecast(flat, 5)["hours_to_limit"] is None
    assert analytics.forecast(noisy, 5)["hours_to_limit"] is None


def test_alarm_is_raised_once_and_cleared(database):
    for ts in (1, 2, 3):
        database.raise_alarm("S1", "fault_4", "critical", "Conveyor jam", ts)
    assert len(database.query("SELECT * FROM alarms")) == 1
    database.clear_alarms("S1", "fault_", "fault_0", 9)
    database.raise_alarm("S1", "fault_4", "critical", "Conveyor jam", 10)
    assert [row["cleared_at"] for row in database.query("SELECT * FROM alarms ORDER BY id")] == [9, None]


def test_opcua_tags_turn_bad_when_the_plc_is_lost():
    async def run():
        written = {}

        class Node:
            def __init__(self, key):
                self.key = key

            async def write_value(self, data):
                written[self.key] = data

        server = OpcServer(None)
        server.tags = {("S1", key): Node(key) for key, _ in TAGS.values()}
        await server.update("S1", {"temperature": 41.5, "state": "processing"}, True)
        assert written["temperature"].StatusCode.is_good()
        await server.update("S1", {"state": "offline"}, False)
        return written

    written = asyncio.run(run())
    assert not any(data.StatusCode.is_good() for data in written.values())
    assert written["temperature"].Value.Value == 41.5


def test_migrations_run_once(tmp_path):
    Database(tmp_path / "test.db")
    again = Database(tmp_path / "test.db")
    assert again.query("PRAGMA user_version")[0]["user_version"] == 2


def test_rollup_keeps_minutes_after_raw_rows_expire(database):
    old = [sample("S1", 25 * 3600 + s) for s in range(120)]
    database.add_telemetry(old + [sample("S1", 1)])
    database.maintain(NOW)
    assert database.query("SELECT count(*) AS n FROM telemetry")[0]["n"] == 1
    assert database.query("SELECT sum(samples) AS n FROM telemetry_minute")[0]["n"] >= 120


def test_failed_write_rolls_back(database):
    with pytest.raises(sqlite3.Error):
        database.add_telemetry([sample("S1", 1), sample("S2", 1) | {"state": None}])
    assert database.query("SELECT count(*) AS n FROM telemetry")[0]["n"] == 0


def test_speed_outside_limits_is_rejected():
    with pytest.raises(ValidationError):
        Command(id="x", action="speed", value=2000)

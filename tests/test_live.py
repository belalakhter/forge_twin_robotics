import asyncio
import re
import time

import aiomqtt
import httpx
import pytest
from asyncua import Client, ua
from pymodbus.client import ModbusTcpClient

from forgetwin.config import OPCUA_NAMESPACE, PLC_HOSTS, TOPIC
from forgetwin.messages import TOPICS

API = "http://api:8000/api"


def get(path):
    return httpx.get(f"{API}/{path}", timeout=10).raise_for_status().json()


def post(path, body=None):
    return httpx.post(f"{API}/{path}", json=body, timeout=10)


def wait_for(check, seconds=20):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if result := check():
            return result
        time.sleep(0.2)
    pytest.fail("condition was not met in time")


def station(name):
    return get("live")["stations"][name]


@pytest.fixture(autouse=True)
def running_line():
    wait_for(lambda: get("health")["status"] == "ok", 60)
    yield
    for name in ("S1", "S2"):
        live = get("live")["disturbances"].get(name, [])
        for kind in live:
            post("simulation", {"station": name, "kind": kind, "active": False})
    time.sleep(0.5)
    post("commands", {"action": "start"})
    post("commands", {"action": "speed", "value": 900})
    post("commands", {"action": "reset"})


def test_every_plc_scans():
    for host in PLC_HOSTS.values():
        with ModbusTcpClient(host, port=502) as client:
            first = client.read_holding_registers(18, count=1).registers[0]
            time.sleep(0.5)
            assert client.read_holding_registers(18, count=1).registers[0] != first


def test_speed_command_reaches_plc_and_belt():
    ack = post("commands", {"action": "speed", "value": 600}).json()
    assert ack["ok"] and ack["detail"] == "Confirmed by PLC1, PLC2, PLC3"
    with ModbusTcpClient("plc1", port=502) as client:
        assert client.read_holding_registers(33, count=1).registers == [600]
    wait_for(lambda: any(0.58 < s["speed"] < 0.62 for s in get("live")["stations"].values()))


def test_stop_and_start():
    assert post("commands", {"action": "stop"}).json()["ok"]
    wait_for(lambda: all(s["state"] == "stopped" for s in get("live")["stations"].values()))
    assert post("commands", {"action": "start"}).json()["ok"]
    wait_for(lambda: all(s["state"] != "stopped" for s in get("live")["stations"].values()))


def test_fault_alarm_and_reset():
    post("simulation", {"station": "S2", "kind": "guard_open"})
    wait_for(lambda: station("S2")["fault"] == 2)
    alarm = wait_for(lambda: [a for a in get("alarms?active=true") if a["station"] == "S2"])[0]
    assert alarm["message"] == "Guard door open"
    assert post(f"alarms/{alarm['id']}/acknowledge").status_code == 200

    post("commands", {"action": "reset"})
    time.sleep(1)
    assert station("S2")["fault"] == 2

    post("simulation", {"station": "S2", "kind": "guard_open", "active": False})
    time.sleep(1)
    assert station("S2")["fault"] == 2
    post("commands", {"action": "reset"})
    wait_for(lambda: station("S2")["fault"] == 0)
    wait_for(lambda: not [a for a in get("alarms?active=true") if a["code"] == "fault_2"])


def test_jam_is_detected_from_belt_speed():
    post("simulation", {"station": "S1", "kind": "jam"})
    wait_for(lambda: station("S1")["fault"] == 4, 30)


def test_invalid_commands_are_rejected():
    assert post("commands", {"action": "speed"}).status_code == 422
    assert post("commands", {"action": "speed", "value": 5000}).status_code == 422
    assert post("commands", {"action": "explode"}).status_code == 422


def test_opcua_reads_and_writes():
    async def run():
        async with Client("opc.tcp://gateway:4840/forgetwin") as client:
            space = await client.get_namespace_index(OPCUA_NAMESPACE)
            temperature = client.get_node(ua.NodeId("Line1.S2.Temperature", space))
            assert 10 < await temperature.read_value() < 100
            speed = client.get_node(ua.NodeId("Line1.SpeedSetpoint", space))
            await speed.write_value(700, ua.VariantType.Int32)

    asyncio.run(run())
    wait_for(lambda: get("live")["speed"] == 700)
    assert get("commands?limit=1")[0]["source"] == "opcua"


def test_mqtt_messages_match_their_schemas():
    patterns = {re.compile("^" + re.sub(r"\\\{\w+\\\}", "[^/]+", re.escape(t)) + "$"): m for t, m in TOPICS.items()}

    async def run():
        seen = set()
        async with aiomqtt.Client("mosquitto") as client:
            await client.subscribe(f"{TOPIC}/#")
            async with asyncio.timeout(30):
                async for message in client.messages:
                    topic = str(message.topic).removeprefix(f"{TOPIC}/")
                    model = next(m for p, m in patterns.items() if p.match(topic))
                    model.model_validate_json(message.payload)
                    seen.add(model.__name__)
                    if {"Telemetry", "StationState", "PlcLink", "Twin", "ServiceStatus"} <= seen:
                        return

    asyncio.run(run())


def test_bad_messages_do_not_stop_the_api():
    async def run():
        async with aiomqtt.Client("mosquitto") as client:
            for topic, payload in (("S1/telemetry", "broken"), ("S9/telemetry", "{}"), ("other/state", "{}")):
                await client.publish(f"{TOPIC}/{topic}", payload, 1)

    asyncio.run(run())
    before = station("S1")["ts"]
    wait_for(lambda: station("S1")["ts"] > before)


def test_history_is_stored():
    assert get("telemetry?station=S2&minutes=5")
    result = get("oee?minutes=60")
    assert 0 <= result["oee"] <= 1 and result["observed_seconds"] > 0

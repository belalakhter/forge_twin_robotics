import asyncio
import json
import statistics
import tempfile
import time
from pathlib import Path

import aiomqtt
import httpx
import websockets
from asyncua import Client, ua
from pymodbus.client import AsyncModbusTcpClient

from forgetwin.config import MQTT_HOST, OPCUA_NAMESPACE, STATIONS, TOPIC
from forgetwin.database import Database

API = "http://api:8000/api"


def row(name, samples):
    cuts = statistics.quantiles(samples, n=100)
    print(f"| {name} | {len(samples)} | {cuts[49]:.1f} | {cuts[94]:.1f} | {cuts[98]:.1f} |", flush=True)


async def timed(count, call, pause=0.0):
    samples = []
    for _ in range(count):
        start = time.perf_counter()
        await call()
        samples.append((time.perf_counter() - start) * 1000)
        await asyncio.sleep(pause)
    return samples


async def modbus():
    async with AsyncModbusTcpClient("plc1", port=502) as client:
        async def poll():
            await client.read_input_registers(0, count=8)
            await client.read_holding_registers(10, count=9)

        row("Modbus TCP poll of one PLC, 17 registers", await timed(1000, poll))

        first = (await client.read_holding_registers(18, count=1)).registers[0]
        start = time.perf_counter()
        await asyncio.sleep(10)
        last = (await client.read_holding_registers(18, count=1)).registers[0]
        return (time.perf_counter() - start) * 1000 / (last - first)


async def opcua():
    async with Client("opc.tcp://gateway:4840/forgetwin") as client:
        space = await client.get_namespace_index(OPCUA_NAMESPACE)
        node = client.get_node(ua.NodeId("Line1.S2.Temperature", space))
        row("OPC UA read of one tag", await timed(500, node.read_value))


async def rest():
    async with httpx.AsyncClient(base_url=API, timeout=10) as client:
        for path in ("live", "oee?minutes=60", "telemetry?station=S2&minutes=60"):
            row(f"GET /api/{path.split('?')[0]}", await timed(300, lambda p=path: client.get(f"/{p}")))
        speeds = iter([850, 900] * 30)

        async def command():
            response = await client.post("/commands", json={"action": "speed", "value": next(speeds)})
            response.raise_for_status()

        row("Speed command, API to PLC and confirmed back", await timed(60, command, 0.1))


async def fault_detection():
    samples = []
    async with aiomqtt.Client(MQTT_HOST) as client, httpx.AsyncClient(base_url=API, timeout=10) as api:
        await client.subscribe(f"{TOPIC}/S6/state")
        messages = aiter(client.messages)

        async def until(fault):
            async with asyncio.timeout(10):
                while json.loads((await anext(messages)).payload)["fault"] != fault:
                    pass

        for _ in range(30):
            await asyncio.sleep(0.3)
            start = time.perf_counter()
            await api.post("/simulation", json={"station": "S6", "kind": "emergency_stop", "active": True})
            await until(1)
            samples.append((time.perf_counter() - start) * 1000)
            await api.post("/simulation", json={"station": "S6", "kind": "emergency_stop", "active": False})
            await asyncio.sleep(0.5)
            await api.post("/commands", json={"action": "reset"})
            await until(0)
    row("Emergency stop input to fault message on MQTT", samples)


async def stream():
    gaps = []
    async with websockets.connect("ws://api:8000/ws") as socket:
        await socket.recv()
        previous = time.perf_counter()
        for _ in range(100):
            await socket.recv()
            now = time.perf_counter()
            gaps.append((now - previous) * 1000)
            previous = now
    row("WebSocket gap between frames, target 200", gaps)


async def broker():
    count = 10_000
    async with aiomqtt.Client(MQTT_HOST) as receiver, aiomqtt.Client(MQTT_HOST) as sender:
        await receiver.subscribe("benchmark", 1)

        async def receive():
            received = 0
            async for _ in receiver.messages:
                received += 1
                if received == count:
                    return

        task = asyncio.create_task(receive())
        start = time.perf_counter()
        for _ in range(count):
            await sender.publish("benchmark", b"x" * 120, 1)
        await task
        return count / (time.perf_counter() - start)


def storage():
    with tempfile.TemporaryDirectory() as folder:
        database = Database(Path(folder) / "benchmark.db")
        batches = 2000
        start = time.perf_counter()
        for second in range(batches):
            database.add_telemetry(
                [
                    {"station": s.id, "ts": second * 1000, "state": "idle", "temperature": 1, "vibration": 1, "current": 1, "speed": 1}
                    for s in STATIONS
                ]
            )
        return batches * len(STATIONS) / (time.perf_counter() - start)


async def main():
    print("| Latency in ms | Samples | p50 | p95 | p99 |\n| --- | ---: | ---: | ---: | ---: |")
    scan = await modbus()
    await opcua()
    await rest()
    await fault_detection()
    await stream()
    print("\n| Throughput | Result |\n| --- | ---: |")
    print(f"| PLC scan interval, target 20 ms | {scan:.2f} ms |")
    print(f"| MQTT QoS 1 publish and receive | {await broker():,.0f} messages/s |")
    print(f"| SQLite telemetry insert in batches of 6 | {storage():,.0f} rows/s |")


if __name__ == "__main__":
    asyncio.run(main())

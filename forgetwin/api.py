import asyncio
import logging
import re
import sqlite3
from contextlib import asynccontextmanager
from dataclasses import asdict
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from . import analytics
from .bus import Bus, now_ms
from .config import (
    DIAMETER_NOMINAL,
    DIAMETER_TOLERANCE,
    FAULTS,
    IDEAL_TAKT_SECONDS,
    POLL_SECONDS,
    SAMPLE_SECONDS,
    SPEED_DEFAULT,
    SPEED_MAX,
    SPEED_MIN,
    STATIONS,
    VIBRATION_TRIP,
    VIBRATION_WARNING,
    setup_logging,
)
from .database import Database
from .messages import TOPICS, Command, CommandAck, Simulation

log = logging.getLogger("api")

ACK_TIMEOUT_SECONDS = 5
STALE_MS = 3000
VIBRATION_CLEAR = VIBRATION_WARNING * 0.9
SUBSCRIPTIONS = {
    "+/telemetry": 0,
    "+/state": 1,
    "S5/inspection": 1,
    "plc/+/link": 1,
    "twin": 0,
    "command/ack": 1,
    "service/+/status": 1,
}
Minutes = Annotated[int, Query(ge=1, le=1440)]


class CommandRequest(BaseModel):
    action: Literal["start", "stop", "reset", "speed"]
    value: int | None = Field(default=None, ge=SPEED_MIN, le=SPEED_MAX, description="Belt speed in mm/s")


class Hub:
    def __init__(self):
        self.bus = Bus("api", persistent=True)
        self.database = None
        self.sockets = set()
        self.waiting = {}
        self.vibration = {}
        self.live = {
            "ts": 0,
            "running": True,
            "speed": SPEED_DEFAULT,
            "stations": {
                s.id: {"ts": 0, "state": "offline", "fault": 0, "cycles": 0, "rejects": 0,
                       "temperature": 0, "vibration": 0, "current": 0, "speed": 0}
                for s in STATIONS
            },
            "plcs": {},
            "services": {},
            "parts": [],
            "disturbances": {},
        }

    async def on_message(self, topic, payload):
        pattern = re.sub(r"^S\d/(telemetry|state)$", r"{station}/\1", topic)
        pattern = re.sub(r"^plc/[^/]+/", "plc/{plc}/", pattern)
        pattern = re.sub(r"^service/[^/]+/", "service/{name}/", pattern)
        message = TOPICS[pattern].model_validate_json(payload)
        name = topic.split("/")[-2] if "/" in topic else topic
        data = message.model_dump()

        if pattern == "{station}/telemetry":
            self.live["stations"][name].update(data)
            self.vibration[name] = self.vibration.get(name, 0) * 0.9 + data["vibration"] * 0.1
        elif pattern == "{station}/state":
            ts = data.pop("ts")
            self.live["stations"][name].update(data)
            await asyncio.to_thread(self.update_fault, name, data, ts)
        elif pattern == "plc/{plc}/link":
            self.live["plcs"][name] = data
        elif pattern == "service/{name}/status":
            self.live["services"][name] = data["online"]
        elif pattern == "twin":
            self.live["parts"] = data["parts"]
            self.live["disturbances"] = data["disturbances"]
        elif pattern == "S5/inspection":
            await asyncio.to_thread(self.database.add_inspection, data)
        elif pattern == "command/ack":
            await self.on_ack(message)

    async def on_ack(self, ack):
        if ack.action == "speed":
            self.live["speed"] = ack.value
        elif ack.action in ("start", "stop"):
            self.live["running"] = ack.action == "start"
        await asyncio.to_thread(self.database.add_command, ack.model_dump())
        future = self.waiting.pop(ack.id, None)
        if future and not future.done():
            future.set_result(ack)

    def update_fault(self, station, data, ts):
        if data["state"] == "offline":
            self.database.raise_alarm(station, "fault_offline", "critical", "PLC link lost", ts)
            return
        code = f"fault_{data['fault']}"
        self.database.clear_alarms(station, "fault_", code, ts)
        if data["fault"]:
            self.database.raise_alarm(station, code, "critical", FAULTS[data["fault"]], ts)

    def check_vibration(self, ts):
        for station, value in list(self.vibration.items()):
            if value > VIBRATION_WARNING:
                message = f"Vibration above {VIBRATION_WARNING} mm/s, plan bearing service"
                self.database.raise_alarm(station, "vibration", "warning", message, ts)
            elif value < VIBRATION_CLEAR:
                self.database.clear_alarms(station, "vibration", "", ts)

    def sample(self):
        ts = now_ms()
        rows = [
            {"station": station, **values, "ts": ts // 1000 * 1000}
            for station, values in self.live["stations"].items()
            if values["ts"] and (values["state"] == "offline" or ts - values["ts"] < STALE_MS)
        ]
        self.database.add_telemetry(rows)
        self.check_vibration(ts)

    async def record(self):
        ticks = 0
        while True:
            await asyncio.sleep(SAMPLE_SECONDS)
            try:
                await asyncio.to_thread(self.sample)
                ticks += 1
                if ticks % 60 == 0:
                    await asyncio.to_thread(self.database.maintain, now_ms())
            except sqlite3.Error as error:
                log.error("storage failed: %s", error)

    async def broadcast(self):
        while True:
            await asyncio.sleep(POLL_SECONDS)
            self.live["ts"] = now_ms()
            for socket in list(self.sockets):
                try:
                    await asyncio.wait_for(socket.send_json(self.live), 1)
                except (RuntimeError, WebSocketDisconnect, TimeoutError):
                    self.sockets.discard(socket)

    async def send_command(self, request):
        command = Command(id=uuid4().hex, **request.model_dump())
        future = self.waiting[command.id] = asyncio.get_running_loop().create_future()
        try:
            if not await self.bus.publish("command", command, 1):
                raise HTTPException(503, "Message broker is not connected")
            return await asyncio.wait_for(future, ACK_TIMEOUT_SECONDS)
        except TimeoutError:
            raise HTTPException(504, "Gateway did not confirm the command")
        finally:
            self.waiting.pop(command.id, None)


hub = Hub()


@asynccontextmanager
async def lifespan(app):
    setup_logging()
    hub.database = Database()
    tasks = [
        asyncio.create_task(hub.bus.run(SUBSCRIPTIONS, hub.on_message)),
        asyncio.create_task(hub.record()),
        asyncio.create_task(hub.broadcast()),
    ]
    yield
    for task in tasks:
        task.cancel()


app = FastAPI(title="ForgeTwin API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware, allow_origins=["http://localhost:3000"], allow_methods=["*"], allow_headers=["*"]
)


@app.get("/api/health")
def health():
    plcs = {name: link["online"] for name, link in hub.live["plcs"].items()}
    broker = hub.bus.client is not None
    healthy = broker and len(plcs) == 3 and all(plcs.values())
    return {
        "status": "ok" if healthy else "degraded",
        "broker": broker,
        "plcs": plcs,
        "services": hub.live["services"],
    }


@app.get("/api/line")
def line():
    return {
        "stations": [asdict(s) for s in STATIONS],
        "faults": FAULTS,
        "ideal_takt_seconds": IDEAL_TAKT_SECONDS,
        "speed": {"min": SPEED_MIN, "max": SPEED_MAX, "default": SPEED_DEFAULT},
        "vibration": {"warning": VIBRATION_WARNING, "trip": VIBRATION_TRIP},
        "diameter": {"nominal": DIAMETER_NOMINAL, "tolerance": DIAMETER_TOLERANCE},
    }


@app.get("/api/live")
def live():
    return hub.live


@app.get("/api/telemetry")
def telemetry(station: Literal["S1", "S2", "S3", "S4", "S5", "S6"], minutes: Minutes = 15):
    bucket = max(minutes * 60_000 // 180, 1000)
    now = now_ms()
    return hub.database.query(
        """
        SELECT ts / :bucket * :bucket AS ts, round(avg(temperature), 2) AS temperature,
          round(max(vibration), 3) AS vibration, round(avg(current), 2) AS current, round(avg(speed), 3) AS speed
        FROM telemetry WHERE station = :station AND ts >= :since AND ts < :until AND state <> 'offline'
        GROUP BY ts / :bucket ORDER BY ts
        """,
        {
            "bucket": bucket,
            "station": station,
            "since": now - minutes * 60_000,
            "until": now // bucket * bucket,
        },
    )


@app.get("/api/oee")
def oee(minutes: Minutes = 60):
    return analytics.oee(hub.database, now_ms(), minutes)


@app.get("/api/states")
def states(minutes: Minutes = 60):
    return analytics.state_time(hub.database, now_ms(), minutes)


@app.get("/api/production")
def production(minutes: Minutes = 60):
    bucket = max(minutes // 12, 1) * 60_000
    return hub.database.query(
        """
        SELECT ts / :bucket * :bucket AS ts, sum(ok) AS good, sum(1 - ok) AS rejected
        FROM inspections WHERE ts >= :since GROUP BY ts / :bucket ORDER BY ts
        """,
        {"bucket": bucket, "since": now_ms() - minutes * 60_000},
    )


@app.get("/api/maintenance")
def maintenance():
    return analytics.maintenance(hub.database, now_ms())


@app.get("/api/inspections")
def inspections(limit: Annotated[int, Query(ge=1, le=500)] = 50):
    return hub.database.query("SELECT * FROM inspections ORDER BY ts DESC LIMIT ?", (limit,))


@app.get("/api/alarms")
def alarms(active: bool = False, limit: Annotated[int, Query(ge=1, le=500)] = 50):
    where = "WHERE cleared_at IS NULL" if active else ""
    return hub.database.query(f"SELECT * FROM alarms {where} ORDER BY raised_at DESC, id DESC LIMIT ?", (limit,))


@app.post("/api/alarms/{alarm_id}/acknowledge")
def acknowledge(alarm_id: int):
    if not hub.database.acknowledge(alarm_id, now_ms()):
        raise HTTPException(404, "No alarm with this id is waiting for acknowledgement")
    return {"id": alarm_id, "acknowledged": True}


@app.get("/api/commands")
def commands(limit: Annotated[int, Query(ge=1, le=500)] = 50):
    return hub.database.query("SELECT * FROM commands ORDER BY ts DESC LIMIT ?", (limit,))


@app.post("/api/commands")
async def send_command(request: CommandRequest) -> CommandAck:
    if request.action == "speed" and request.value is None:
        raise HTTPException(422, "Speed needs a value")
    ack = await hub.send_command(request)
    if not ack.ok:
        raise HTTPException(502, ack.detail)
    return ack


@app.post("/api/simulation", status_code=202)
async def simulate(request: Simulation):
    if not await hub.bus.publish("simulation", request, 1):
        raise HTTPException(503, "Message broker is not connected")
    return request


@app.websocket("/ws")
async def stream(socket: WebSocket):
    await socket.accept()
    hub.sockets.add(socket)
    try:
        while True:
            await socket.receive_text()
    except WebSocketDisconnect:
        hub.sockets.discard(socket)

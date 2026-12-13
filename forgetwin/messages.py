from typing import Literal

from pydantic import BaseModel, Field

StationId = Literal["S1", "S2", "S3", "S4", "S5", "S6"]
Disturbances = Literal["jam", "guard_open", "emergency_stop", "motor_trip", "overheat", "bearing_wear"]


class Telemetry(BaseModel):
    ts: int = Field(description="UTC time in milliseconds")
    temperature: float = Field(description="Degrees Celsius")
    vibration: float = Field(description="RMS velocity in mm/s")
    current: float = Field(description="Motor current in amperes")
    speed: float = Field(description="Belt speed in m/s")


class StationState(BaseModel):
    ts: int
    state: Literal["stopped", "idle", "processing", "blocked", "faulted", "offline"]
    fault: int = Field(ge=0, le=7)
    cycles: int
    rejects: int


class PlcLink(BaseModel):
    ts: int
    online: bool
    latency_ms: float
    heartbeat: int


class Inspection(BaseModel):
    ts: int
    serial: int
    diameter: float = Field(description="Measured diameter in millimetres")
    ok: bool


class Part(BaseModel):
    serial: int
    position: float = Field(ge=0, le=24, description="Metres from the start of the line")
    ok: bool | None = Field(description="Null until inspected")


class Twin(BaseModel):
    ts: int
    parts: list[Part]
    disturbances: dict[StationId, list[Disturbances]]


class Command(BaseModel):
    id: str
    action: Literal["start", "stop", "reset", "speed"]
    value: int | None = Field(default=None, ge=400, le=1000, description="Belt speed in mm/s")


class CommandAck(BaseModel):
    ts: int
    id: str
    source: Literal["mqtt", "opcua"]
    action: Literal["start", "stop", "reset", "speed"]
    value: int | None = None
    ok: bool
    detail: str
    latency_ms: float


class Simulation(BaseModel):
    station: StationId
    kind: Literal[Disturbances, "service"]
    active: bool = True


class ServiceStatus(BaseModel):
    online: bool


TOPICS = {
    "{station}/telemetry": Telemetry,
    "{station}/state": StationState,
    "S5/inspection": Inspection,
    "plc/{plc}/link": PlcLink,
    "twin": Twin,
    "command": Command,
    "command/ack": CommandAck,
    "simulation": Simulation,
    "service/{name}/status": ServiceStatus,
}

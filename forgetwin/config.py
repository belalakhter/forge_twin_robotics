import logging
from dataclasses import dataclass
from pathlib import Path

MQTT_HOST = "mosquitto"
MQTT_PORT = 1883
TOPIC = "forgetwin/line1"

FIELD_PORT = 5020
PLC_PORT = 502
PLC_HOSTS = {"PLC1": "plc1", "PLC2": "plc2", "PLC3": "plc3"}

OPCUA_ENDPOINT = "opc.tcp://0.0.0.0:4840/forgetwin"
OPCUA_NAMESPACE = "urn:forgetwin:line1"

DATABASE = Path("/data/forgetwin.db")
MIGRATIONS = Path(__file__).parent.parent / "migrations"

POLL_SECONDS = 0.2
PHYSICS_SECONDS = 0.05
SAMPLE_SECONDS = 1.0
BACKOFF_MAX_SECONDS = 30
RAW_RETENTION_HOURS = 24
ROLLUP_RETENTION_DAYS = 90

SPEED_DEFAULT = 900
SPEED_MIN = 400
SPEED_MAX = 1000
IDEAL_TAKT_SECONDS = 12.25

VIBRATION_WARNING = 7.1
VIBRATION_TRIP = 11.0
DIAMETER_NOMINAL = 50.0
DIAMETER_TOLERANCE = 0.025


@dataclass(frozen=True)
class Station:
    id: str
    name: str
    plc: str
    index: int
    cycle_seconds: float
    temperature_trip: float
    machine_amps: float
    heat_rise: float
    base_vibration: float
    wear_hours: float


STATIONS = [
    Station("S1", "Loader", "PLC1", 0, 3, 70, 4.0, 12, 1.0, 60),
    Station("S2", "CNC mill", "PLC1", 1, 8, 85, 14.0, 34, 1.6, 6),
    Station("S3", "Washer", "PLC2", 0, 6, 80, 9.0, 0, 1.1, 60),
    Station("S4", "Assembly robot", "PLC2", 1, 7, 70, 6.0, 18, 0.9, 40),
    Station("S5", "Vision inspection", "PLC3", 0, 3, 70, 1.5, 8, 0.4, 90),
    Station("S6", "Palletiser", "PLC3", 1, 4, 70, 7.0, 15, 1.2, 50),
]

STATES = ["stopped", "idle", "processing", "blocked", "faulted"]

FAULTS = {
    1: "Emergency stop pressed",
    2: "Guard door open",
    3: "Motor overload tripped",
    4: "Conveyor jam",
    5: "Temperature above trip limit",
    6: "Vibration above trip limit",
    7: "Field I/O link lost",
}


def setup_logging():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    for noisy in ("asyncua", "pymodbus", "httpx"):
        logging.getLogger(noisy).setLevel(logging.ERROR)

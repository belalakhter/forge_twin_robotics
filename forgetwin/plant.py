import random
from dataclasses import dataclass, field

from .config import DIAMETER_NOMINAL, DIAMETER_TOLERANCE, STATIONS, Station

ZONE = 4.0
LENGTH = ZONE * len(STATIONS)
WINDOW = 0.25
GAP = 0.8
AMBIENT = 22.0
CAMERA_SECONDS = 1.0
WEAR_ACCELERATION = 60


@dataclass
class Part:
    serial: int
    position: float = 0.0
    diameter: float = DIAMETER_NOMINAL
    ok: bool | None = None


@dataclass
class Machine:
    spec: Station
    centre: float
    conveyor: bool = False
    machine: bool = False
    auxiliary: bool = False
    setpoint: float = 0.0
    speed: float = 0.0
    temperature: float = AMBIENT
    current: float = 0.0
    vibration: float = 0.0
    wear: float = 0.0
    running_seconds: float = 0.0
    disturbances: set = field(default_factory=set)


def approach(value, target, dt, tau):
    return value + (target - value) * min(dt / tau, 1)


class Plant:
    def __init__(self, seed=None):
        self.random = random.Random(seed)
        self.machines = [Machine(spec, ZONE * (i + 0.5)) for i, spec in enumerate(STATIONS)]
        self.by_id = {m.spec.id: m for m in self.machines}
        self.parts = []
        self.serial = 1000
        self.inspections = []
        self.shipped = 0

    def step(self, dt):
        self.move_parts(dt)
        for machine in self.machines:
            self.update_sensors(machine, dt)
        self.mill_part()
        self.inspect_part()

    def part_at(self, machine):
        return next((p for p in self.parts if abs(p.position - machine.centre) <= WINDOW), None)

    def occupied(self, start, end):
        return any(start < p.position <= end for p in self.parts)

    def move_parts(self, dt):
        ahead = LENGTH + GAP * 2
        for part in self.parts:
            belt = self.machines[min(int(part.position // ZONE), len(self.machines) - 1)]
            part.position = max(part.position, min(part.position + belt.speed * dt, ahead - GAP))
            ahead = part.position
        vision = self.by_id["S5"]
        if vision.auxiliary:
            exit_start = vision.centre + WINDOW
            self.parts = [p for p in self.parts if not exit_start < p.position < exit_start + ZONE / 2]
        before = len(self.parts)
        self.parts = [p for p in self.parts if p.position < LENGTH]
        self.shipped += before - len(self.parts)
        first = self.machines[0]
        if first.conveyor and not self.occupied(-1, first.centre + WINDOW):
            self.serial += 1
            self.parts.append(Part(self.serial))

    def update_sensors(self, machine, dt):
        spec, active = machine.spec, machine.disturbances
        jammed = "jam" in active
        target_speed = machine.setpoint if machine.conveyor and not jammed else 0
        machine.speed = approach(machine.speed, target_speed, dt, 0.1)
        machine.running_seconds = machine.running_seconds + dt if machine.machine else 0

        if machine.machine:
            rate = WEAR_ACCELERATION if "bearing_wear" in active else 1
            machine.wear = min(machine.wear + dt * rate / (spec.wear_hours * 3600), 1.2)

        amps = 0.4 + 1.2 * machine.conveyor * (4 if jammed else 1) + spec.machine_amps * machine.machine
        heating = spec.id == "S3" and (machine.auxiliary or "overheat" in active)
        amps += 12 * heating
        machine.current = approach(machine.current, amps, dt, 0.3)

        target = AMBIENT + spec.heat_rise * (1 if machine.machine else 0.5)
        if heating:
            target = 95
        elif "overheat" in active:
            target = spec.temperature_trip + 25
        machine.temperature = approach(machine.temperature, target, dt, 40)

        load = 1 if machine.machine else 0.45 if machine.conveyor else 0.05
        machine.vibration = approach(
            machine.vibration, spec.base_vibration * load * (1 + 6 * machine.wear), dt, 0.5
        )

    def mill_part(self):
        mill = self.by_id["S2"]
        part = self.part_at(mill)
        if part and mill.machine and part.diameter == DIAMETER_NOMINAL:
            part.diameter += self.random.gauss(0, 0.01 * (1 + 3 * mill.wear))

    def inspect_part(self):
        vision = self.by_id["S5"]
        part = self.part_at(vision)
        if part and part.ok is None and vision.running_seconds >= CAMERA_SECONDS:
            part.ok = abs(part.diameter - DIAMETER_NOMINAL) <= DIAMETER_TOLERANCE
            self.inspections.append(part)

    def disturb(self, station, kind, active):
        machine = self.by_id[station]
        if kind == "service":
            machine.disturbances.clear()
            machine.wear = 0
        elif active:
            machine.disturbances.add(kind)
        else:
            machine.disturbances.discard(kind)

    def discrete_inputs(self, machine):
        active = machine.disturbances
        following = machine.centre + ZONE + WINDOW
        part = self.part_at(machine)
        return [
            part is not None,
            not self.occupied(machine.centre + WINDOW, following),
            "guard_open" not in active,
            "motor_trip" not in active,
            "emergency_stop" not in active,
            bool(part and part.ok),
            False,
            False,
        ]

    def analog_inputs(self, machine):
        noise = self.random.gauss
        return [
            max(0, round((machine.temperature + noise(0, 0.15)) * 10)),
            max(0, round((machine.vibration * (1 + noise(0, 0.04))) * 100)),
            max(0, round((machine.current + noise(0, 0.05)) * 100)),
            max(0, round(machine.speed * 1000)),
        ]

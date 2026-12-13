import csv
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

from forgetwin.config import FAULTS, SPEED_DEFAULT
from forgetwin.plant import Plant

SEED = 7
DT = 0.05
HOURS = 2
START = datetime(2026, 1, 5, 6, 0, tzinfo=UTC)
DISTURBANCES = [(1500, "S4", "guard_open", 90), (3300, "S1", "jam", 120), (5400, "S3", "motor_trip", 180)]
FAULT_CODES = {"emergency_stop": 1, "guard_open": 2, "motor_trip": 3, "jam": 4}


class OfflineController:
    def __init__(self, machine):
        self.machine = machine
        self.elapsed = 0.0
        self.processed = False
        self.fault = 0
        self.cycles = 0
        self.state = "idle"

    def scan(self, plant, dt):
        machine = self.machine
        present, exit_clear, guard, motor, estop, quality, *_ = plant.discrete_inputs(machine)
        if not present:
            self.processed = False
            self.elapsed = 0.0
        ready = machine.spec.id != "S3" or machine.temperature >= 55
        working = not self.fault and present and ready and not self.processed
        if working:
            self.elapsed += dt
            if self.elapsed >= machine.spec.cycle_seconds:
                self.processed = True
                self.cycles += 1
                working = False
                if machine.spec.id == "S5":
                    machine.auxiliary = not quality
        if machine.spec.id == "S3":
            machine.auxiliary = machine.temperature < (62 if machine.auxiliary else 58)
        if machine.spec.id == "S5" and not present:
            machine.auxiliary = False
        machine.setpoint = SPEED_DEFAULT / 1000
        machine.machine = working
        machine.conveyor = not self.fault and (not present or (self.processed and exit_clear))
        if self.fault:
            self.state = "faulted"
        elif working:
            self.state = "processing"
        elif self.processed and not exit_clear:
            self.state = "blocked"
        else:
            self.state = "idle"


def simulate(seconds, seed=SEED, disturbances=()):
    plant = Plant(seed)
    controllers = [OfflineController(m) for m in plant.machines]
    telemetry, inspections, alarms = [], [], []
    for tick in range(int(seconds / DT)):
        now = tick * DT
        second = round(now) if tick % int(1 / DT) == 0 else None
        for start, station, kind, duration in disturbances:
            code = FAULT_CODES[kind]
            controller = next(c for c in controllers if c.machine.spec.id == station)
            if second == start:
                plant.disturb(station, kind, True)
                controller.fault = code
                alarms.append((start, start + duration, station, code, FAULTS[code]))
            elif second == start + duration:
                plant.disturb(station, kind, False)
                controller.fault = 0
        plant.step(DT)
        for controller in controllers:
            controller.scan(plant, DT)
        while plant.inspections:
            part = plant.inspections.pop(0)
            inspections.append((now, part.serial, round(part.diameter, 4), int(part.ok)))
        if second is not None and second % 10 == 0:
            for c in controllers:
                t, v, a, s = plant.analog_inputs(c.machine)
                telemetry.append((now, c.machine.spec.id, c.state, t / 10, v / 100, a / 100, s / 1000, c.cycles))
    return telemetry, inspections, alarms


def stamp(seconds):
    return (START + timedelta(seconds=seconds)).isoformat(timespec="milliseconds")


def save(name, header, rows):
    with open(Path(__file__).parent / name, "w", newline="") as file:
        writer = csv.writer(file, lineterminator="\n")
        writer.writerow(header)
        writer.writerows(rows)
    print(f"{name}: {len(rows)} rows")


def main():
    telemetry, inspections, alarms = simulate(HOURS * 3600, SEED, DISTURBANCES)
    save(
        "telemetry.csv",
        ["time", "station", "state", "temperature_c", "vibration_mm_s", "current_a", "speed_m_s", "cycles"],
        [(stamp(t), *rest) for t, *rest in telemetry],
    )
    save("inspections.csv", ["time", "serial", "diameter_mm", "ok"], [(stamp(t), *rest) for t, *rest in inspections])
    save(
        "alarms.csv",
        ["raised", "cleared", "station", "code", "message"],
        [(stamp(a), stamp(b), *rest) for a, b, *rest in alarms],
    )


if __name__ == "__main__":
    main()

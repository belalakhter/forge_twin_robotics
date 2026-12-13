import asyncio
import logging
import time

from pymodbus.datastore import ModbusDeviceContext, ModbusSequentialDataBlock, ModbusServerContext
from pymodbus.server import StartAsyncTcpServer

from .bus import Bus, now_ms
from .config import FIELD_PORT, PHYSICS_SECONDS, PLC_HOSTS, setup_logging
from .messages import Inspection, Part, Simulation, Twin
from .plant import Plant

log = logging.getLogger("field")
COILS, DISCRETE, HOLDING, INPUT = 1, 2, 3, 4


def rack():
    return ModbusDeviceContext(
        di=ModbusSequentialDataBlock(0, [0] * 17),
        co=ModbusSequentialDataBlock(0, [0] * 9),
        hr=ModbusSequentialDataBlock(0, [0] * 3),
        ir=ModbusSequentialDataBlock(0, [0] * 9),
    )


class Field:
    def __init__(self):
        self.plant = Plant()
        self.bus = Bus("simulator")
        self.racks = {plc: rack() for plc in PLC_HOSTS}

    def exchange(self):
        for machine in self.plant.machines:
            io, slot = self.racks[machine.spec.plc], machine.spec.index
            io.setValues(DISCRETE, slot * 8, self.plant.discrete_inputs(machine))
            io.setValues(INPUT, slot * 4, self.plant.analog_inputs(machine))
            conveyor, running, auxiliary, _ = io.getValues(COILS, slot * 4, 4)
            machine.conveyor = bool(conveyor)
            machine.machine = bool(running)
            machine.auxiliary = bool(auxiliary)
            machine.setpoint = io.getValues(HOLDING, slot, 1)[0] / 1000

    async def physics(self):
        previous = time.monotonic()
        ticks = 0
        while True:
            await asyncio.sleep(PHYSICS_SECONDS)
            current = time.monotonic()
            self.plant.step(min(current - previous, 0.2))
            previous = current
            self.exchange()
            while self.plant.inspections:
                part = self.plant.inspections.pop(0)
                await self.bus.publish(
                    "S5/inspection",
                    Inspection(ts=now_ms(), serial=part.serial, diameter=round(part.diameter, 4), ok=part.ok),
                    qos=1,
                )
            ticks += 1
            if ticks % 4 == 0:
                await self.bus.publish("twin", self.snapshot())

    def snapshot(self):
        return Twin(
            ts=now_ms(),
            parts=[Part(serial=p.serial, position=round(min(p.position, 24), 3), ok=p.ok) for p in self.plant.parts],
            disturbances={m.spec.id: sorted(m.disturbances) for m in self.plant.machines},
        )

    async def on_message(self, topic, payload):
        request = Simulation.model_validate_json(payload)
        self.plant.disturb(request.station, request.kind, request.active)
        log.info("%s %s active=%s", request.station, request.kind, request.active)

    async def run(self):
        devices = {unit: self.racks[plc] for unit, plc in enumerate(PLC_HOSTS, 1)}
        log.info("remote I/O listening on port %s", FIELD_PORT)
        await asyncio.gather(
            StartAsyncTcpServer(ModbusServerContext(devices, single=False), address=("0.0.0.0", FIELD_PORT)),
            self.physics(),
            self.bus.run({"simulation": 1}, self.on_message),
        )


if __name__ == "__main__":
    setup_logging()
    asyncio.run(Field().run())

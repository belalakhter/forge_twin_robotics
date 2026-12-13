import asyncio
import logging
import time
from uuid import uuid4

from pymodbus.client import AsyncModbusTcpClient
from pymodbus.exceptions import ModbusException

from .bus import Bus, now_ms
from .config import (
    BACKOFF_MAX_SECONDS,
    PLC_HOSTS,
    PLC_PORT,
    POLL_SECONDS,
    SPEED_DEFAULT,
    SPEED_MAX,
    SPEED_MIN,
    STATES,
    STATIONS,
    setup_logging,
)
from .messages import Command, CommandAck, PlcLink, StationState, Telemetry
from .opc import OpcServer

log = logging.getLogger("gateway")

STATUS_START, STATUS_COUNT = 10, 9
COMMAND_START = 32
STALE_POLLS = 10


def elapsed_ms(start):
    return round((time.perf_counter() - start) * 1000, 2)


class Plc:
    def __init__(self, gateway, name):
        self.gateway = gateway
        self.name = name
        self.stations = [s for s in STATIONS if s.plc == name]
        self.client = AsyncModbusTcpClient(PLC_HOSTS[name], port=PLC_PORT, timeout=1, retries=1, reconnect_delay=0)
        self.lock = asyncio.Lock()
        self.online = False
        self.heartbeat = -1
        self.stale = 0
        self.reset_count = 0
        self.last_states = {}

    async def request(self, call, *args, **kwargs):
        async with self.lock:
            response = await call(*args, **kwargs)
        if response.isError():
            raise ModbusException(f"{self.name} answered {response}")
        return response

    async def write_commands(self):
        values = [int(self.gateway.running), self.gateway.speed, self.reset_count]
        await self.request(self.client.write_registers, COMMAND_START, values)
        for _ in range(10):
            echo = await self.request(self.client.read_holding_registers, COMMAND_START, count=3)
            if echo.registers == values:
                return
            await asyncio.sleep(0.02)
        raise ModbusException(f"{self.name} did not accept the command registers")

    async def connect(self):
        if not await self.client.connect():
            raise ConnectionError(f"{self.name} refused the connection")
        current = await self.request(self.client.read_holding_registers, COMMAND_START, count=3)
        self.reset_count = current.registers[2]
        await self.write_commands()
        self.stale = 0
        self.last_states = {}
        log.info("%s connected", self.name)

    async def poll(self):
        start = time.perf_counter()
        analog = (await self.request(self.client.read_input_registers, 0, count=8)).registers
        status = (await self.request(self.client.read_holding_registers, STATUS_START, count=STATUS_COUNT)).registers
        latency = elapsed_ms(start)

        self.stale = self.stale + 1 if status[8] == self.heartbeat else 0
        self.heartbeat = status[8]
        if self.stale >= STALE_POLLS:
            raise ModbusException(f"{self.name} heartbeat is frozen")

        self.gateway.latency[self.name] = latency
        if not self.online:
            self.online = True
            await self.publish_link()
        for station in self.stations:
            await self.publish_station(station, analog[station.index * 4 :], status[station.index * 4 :])

    async def publish_station(self, station, analog, status):
        ts = now_ms()
        telemetry = Telemetry(
            ts=ts,
            temperature=analog[0] / 10,
            vibration=analog[1] / 100,
            current=analog[2] / 100,
            speed=analog[3] / 1000,
        )
        state = StationState(ts=ts, state=STATES[status[0]], fault=status[1], cycles=status[2], rejects=status[3])
        await self.gateway.bus.publish(f"{station.id}/telemetry", telemetry)
        await self.publish_state(station, state, telemetry.model_dump(exclude={"ts"}))

    async def publish_state(self, station, state, telemetry=None):
        content = state.model_dump(exclude={"ts"})
        changed = self.last_states.get(station.id) != content
        if changed and await self.gateway.bus.publish(f"{station.id}/state", state, 1, True):
            self.last_states[station.id] = content
        await self.gateway.opc.update(station.id, content | (telemetry or {}), state.state != "offline")

    async def publish_link(self):
        link = PlcLink(
            ts=now_ms(),
            online=self.online,
            latency_ms=self.gateway.latency.get(self.name, 0),
            heartbeat=max(self.heartbeat, 0),
        )
        await self.gateway.bus.publish(f"plc/{self.name}/link", link, 1, True)

    async def go_offline(self):
        self.online = False
        self.client.close()
        await self.publish_link()
        for station in self.stations:
            last = self.last_states.get(station.id, {"cycles": 0, "rejects": 0})
            offline = StationState(
                ts=now_ms(), state="offline", fault=0, cycles=last["cycles"], rejects=last["rejects"]
            )
            await self.publish_state(station, offline)

    async def run(self):
        delay = 1
        while True:
            try:
                await self.connect()
                delay = 1
                due = time.monotonic()
                while True:
                    await self.poll()
                    due = max(due + POLL_SECONDS, time.monotonic())
                    await asyncio.sleep(due - time.monotonic())
            except (ModbusException, OSError) as error:
                log.warning("%s link lost: %s, retry in %ss", self.name, error, delay)
                await self.go_offline()
                await asyncio.sleep(delay)
                delay = min(delay * 2, BACKOFF_MAX_SECONDS)


class Gateway:
    def __init__(self):
        self.running = True
        self.speed = SPEED_DEFAULT
        self.latency = {}
        self.bus = Bus("gateway")
        self.opc = OpcServer(self.on_opc_write)
        self.plcs = [Plc(self, name) for name in PLC_HOSTS]

    async def execute(self, command, source):
        start = time.perf_counter()
        if command.action == "start":
            self.running = True
        elif command.action == "stop":
            self.running = False
        elif command.action == "speed":
            if command.value is None:
                await self.acknowledge(command, source, False, "Speed needs a value", start)
                return
            self.speed = command.value

        reached, missed = [], []
        for plc in self.plcs:
            if command.action == "reset":
                plc.reset_count = (plc.reset_count + 1) % 30000
            try:
                if not plc.online:
                    raise ConnectionError
                await plc.write_commands()
                reached.append(plc.name)
            except (ModbusException, OSError):
                missed.append(plc.name)
        detail = f"Not reached: {', '.join(missed)}" if missed else f"Confirmed by {', '.join(reached)}"
        await self.acknowledge(command, source, not missed, detail, start)
        await self.opc.mirror(self.running, self.speed)

    async def acknowledge(self, command, source, ok, detail, start):
        log.info("%s %s from %s: %s", command.action, command.value or "", source, detail)
        ack = CommandAck(
            ts=now_ms(),
            id=command.id,
            source=source,
            action=command.action,
            value=command.value,
            ok=ok,
            detail=detail,
            latency_ms=elapsed_ms(start),
        )
        await self.bus.publish("command/ack", ack, 1)

    async def on_opc_write(self, action, value):
        if action == "speed":
            if value == self.speed:
                return
            if not SPEED_MIN <= value <= SPEED_MAX:
                log.warning("OPC UA speed %s is outside %s to %s", value, SPEED_MIN, SPEED_MAX)
                await self.opc.mirror(self.running, self.speed)
                return
        elif (action == "start") == self.running:
            return
        await self.execute(Command(id=uuid4().hex, action=action, value=value), "opcua")

    async def on_message(self, topic, payload):
        await self.execute(Command.model_validate_json(payload), "mqtt")

    def republish(self):
        for plc in self.plcs:
            plc.last_states = {}

    async def publish_links(self):
        while True:
            for plc in self.plcs:
                await plc.publish_link()
            await asyncio.sleep(2)

    async def run(self):
        await self.opc.start()
        await asyncio.gather(
            self.bus.run({"command": 1}, self.on_message, self.republish),
            self.publish_links(),
            *(plc.run() for plc in self.plcs),
        )


async def main():
    await Gateway().run()


if __name__ == "__main__":
    setup_logging()
    asyncio.run(main())

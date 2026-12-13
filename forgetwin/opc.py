import logging

from asyncua import Server, ua

from .config import OPCUA_ENDPOINT, OPCUA_NAMESPACE, SPEED_DEFAULT, STATIONS

log = logging.getLogger("opcua")

TAGS = {
    "Temperature": ("temperature", 0.0),
    "Vibration": ("vibration", 0.0),
    "Current": ("current", 0.0),
    "Speed": ("speed", 0.0),
    "State": ("state", "offline"),
    "FaultCode": ("fault", 0),
    "CycleCount": ("cycles", 0),
    "RejectCount": ("rejects", 0),
}


class OpcServer:
    def __init__(self, on_write):
        self.on_write = on_write
        self.server = Server()
        self.tags = {}
        self.values = {}

    async def start(self):
        await self.server.init()
        self.server.set_endpoint(OPCUA_ENDPOINT)
        self.server.set_server_name("ForgeTwin edge gateway")
        self.server.set_security_policy([ua.SecurityPolicyType.NoSecurity])
        space = await self.server.register_namespace(OPCUA_NAMESPACE)
        line = await self.server.nodes.objects.add_object(ua.NodeId("Line1", space), "Line1")
        for station in STATIONS:
            parent = await line.add_object(ua.NodeId(f"Line1.{station.id}", space), station.id)
            await parent.add_property(ua.NodeId(f"Line1.{station.id}.Name", space), "Name", station.name)
            for name, (key, initial) in TAGS.items():
                node = ua.NodeId(f"Line1.{station.id}.{name}", space)
                self.tags[station.id, key] = await parent.add_variable(node, name, initial)
        self.run_request = await line.add_variable(ua.NodeId("Line1.RunRequest", space), "RunRequest", True)
        self.speed_setpoint = await line.add_variable(
            ua.NodeId("Line1.SpeedSetpoint", space), "SpeedSetpoint", SPEED_DEFAULT, ua.VariantType.Int32
        )
        await self.run_request.set_writable()
        await self.speed_setpoint.set_writable()
        await self.server.start()
        subscription = await self.server.create_subscription(100, self)
        await subscription.subscribe_data_change([self.run_request, self.speed_setpoint])
        log.info("serving %s", OPCUA_ENDPOINT)

    async def datachange_notification(self, node, value, data):
        if node == self.run_request:
            await self.on_write("start" if value else "stop", None)
        else:
            await self.on_write("speed", value)

    async def update(self, station, values, good):
        known = self.values.setdefault(station, {key: initial for key, initial in TAGS.values()})
        known.update({key: value for key, value in values.items() if key in known})
        status = ua.StatusCode(ua.StatusCodes.Good if good else ua.StatusCodes.BadCommunicationError)
        for key, value in known.items():
            await self.tags[station, key].write_value(ua.DataValue(ua.Variant(value), status))

    async def mirror(self, run, speed):
        await self.run_request.write_value(bool(run))
        await self.speed_setpoint.write_value(speed, ua.VariantType.Int32)

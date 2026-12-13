import asyncio
import sys

from asyncua import Client, ua

from forgetwin.config import OPCUA_NAMESPACE, STATIONS
from forgetwin.opc import TAGS


async def main(host):
    async with Client(f"opc.tcp://{host}:4840/forgetwin") as client:
        space = await client.get_namespace_index(OPCUA_NAMESPACE)
        for station in STATIONS:
            nodes = [client.get_node(ua.NodeId(f"Line1.{station.id}.{tag}", space)) for tag in TAGS]
            values = await client.read_values(nodes)
            print(station.name, dict(zip(TAGS, values, strict=True)))


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1] if len(sys.argv) > 1 else "gateway"))

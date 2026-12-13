import asyncio
import logging
import time

import aiomqtt
from pydantic import ValidationError

from .config import BACKOFF_MAX_SECONDS, MQTT_HOST, MQTT_PORT, TOPIC
from .messages import ServiceStatus

log = logging.getLogger("bus")


def now_ms():
    return int(time.time() * 1000)


class Bus:
    def __init__(self, name, persistent=False):
        self.name = name
        self.persistent = persistent
        self.client = None

    async def publish(self, topic, message, qos=0, retain=False):
        if self.client is None:
            return False
        try:
            await self.client.publish(f"{TOPIC}/{topic}", message.model_dump_json(), qos, retain)
            return True
        except aiomqtt.MqttError as error:
            log.warning("publish to %s failed: %s", topic, error)
            return False

    async def run(self, topics, handler, on_connect=None):
        status = f"service/{self.name}/status"
        will = aiomqtt.Will(f"{TOPIC}/{status}", ServiceStatus(online=False).model_dump_json(), 1, True)
        delay = 1
        while True:
            try:
                async with aiomqtt.Client(
                    MQTT_HOST,
                    MQTT_PORT,
                    identifier=f"forgetwin-{self.name}",
                    clean_session=not self.persistent,
                    keepalive=10,
                    will=will,
                ) as client:
                    self.client = client
                    delay = 1
                    log.info("%s connected to broker", self.name)
                    await self.publish(status, ServiceStatus(online=True), 1, True)
                    for topic, qos in topics.items():
                        await client.subscribe(f"{TOPIC}/{topic}", qos)
                    if on_connect:
                        on_connect()
                    async for message in client.messages:
                        topic = str(message.topic).removeprefix(f"{TOPIC}/")
                        try:
                            await handler(topic, message.payload)
                        except ValidationError as error:
                            log.warning("rejected message on %s: %s", topic, error.errors()[0]["msg"])
                        except Exception:
                            log.exception("could not handle message on %s", topic)
            except aiomqtt.MqttError as error:
                log.warning("%s broker link lost: %s, retry in %ss", self.name, error, delay)
            finally:
                self.client = None
            await asyncio.sleep(delay)
            delay = min(delay * 2, BACKOFF_MAX_SECONDS)

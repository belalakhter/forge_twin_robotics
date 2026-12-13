# MQTT

Broker: `localhost:1883`

Every topic starts with `forgetwin/line1/`.

Every message is JSON. Times are UTC in milliseconds.

<br>

## Topics

| Topic | Sender | Rate | QoS | Retained | Schema |
| --- | --- | --- | ---: | --- | --- |
| `{station}/telemetry` | Gateway | 5 per second | 0 | No | [Telemetry](schemas/Telemetry.json) |
| `{station}/state` | Gateway | On change | 1 | Yes | [StationState](schemas/StationState.json) |
| `plc/{plc}/link` | Gateway | Every 2 s and on change | 1 | Yes | [PlcLink](schemas/PlcLink.json) |
| `S5/inspection` | Simulator | Every part | 1 | No | [Inspection](schemas/Inspection.json) |
| `twin` | Simulator | 5 per second | 0 | No | [Twin](schemas/Twin.json) |
| `command` | API | On request | 1 | No | [Command](schemas/Command.json) |
| `command/ack` | Gateway | Every command | 1 | No | [CommandAck](schemas/CommandAck.json) |
| `simulation` | API | On request | 1 | No | [Simulation](schemas/Simulation.json) |
| `service/{name}/status` | Every service | On change | 1 | Yes | [ServiceStatus](schemas/ServiceStatus.json) |

`{station}` is `S1` to `S6`. `{plc}` is `PLC1` to `PLC3`. `{name}` is `gateway`, `api` or `simulator`.

<br>

## Examples

`forgetwin/line1/S2/telemetry`

```json
{"ts": 1797195284605, "temperature": 32.6, "vibration": 0.74, "current": 1.51, "speed": 0.9}
```

<br>

`forgetwin/line1/S2/state`

```json
{"ts": 1797195281205, "state": "processing", "fault": 0, "cycles": 12, "rejects": 0}
```

<br>

`forgetwin/line1/plc/PLC1/link`

```json
{"ts": 1797195283486, "online": true, "latency_ms": 1.43, "heartbeat": 1025}
```

<br>

`forgetwin/line1/command`

```json
{"id": "a1", "action": "speed", "value": 800}
```

<br>

## Listen to everything

```bash
docker compose exec mosquitto mosquitto_sub -t "forgetwin/#" -v
```

<br>

## Rules

Messages that do not match their schema are logged and dropped.

Each service sets a last will. The broker reports it as offline when its connection breaks.

The API uses a persistent session. QoS 1 messages wait for it while it restarts.

Schemas are exported from [messages.py](../forgetwin/messages.py):

```bash
docker compose run --rm -v "$PWD/docs:/app/docs" tests python -m tools.export_schemas
```

# API

Base address: `http://localhost:8000`

Try every request at `http://localhost:8000/docs`.

The full definition is in [openapi.json](openapi.json).

All times are UTC in milliseconds.

<br>

## Read

| Request | Result |
| --- | --- |
| `GET /api/health` | State of the broker, PLC links and services |
| `GET /api/line` | Stations, limits and fault names |
| `GET /api/live` | Latest value of everything |
| `GET /api/telemetry?station=S2&minutes=15` | Sensor history of one station |
| `GET /api/oee?minutes=60` | OEE and its three factors |
| `GET /api/states?minutes=60` | Seconds spent in each state |
| `GET /api/production?minutes=60` | Good and rejected parts over time |
| `GET /api/maintenance` | Bearing health and service forecast |
| `GET /api/inspections?limit=50` | Latest camera results |
| `GET /api/alarms?active=true` | Alarms, newest first |
| `GET /api/commands?limit=50` | Command log, newest first |

`minutes` accepts 1 to 1440. `limit` accepts 1 to 500.

<br>

## Write

| Request | Result |
| --- | --- |
| `POST /api/commands` | Sends a command and waits for the PLCs to confirm |
| `POST /api/alarms/{id}/acknowledge` | Marks an alarm as seen |
| `POST /api/simulation` | Switches a disturbance on or off |

<br>

## Examples

Set the belt speed to 0.8 m/s:

```bash
curl -X POST localhost:8000/api/commands \
  -H "Content-Type: application/json" \
  -d '{"action": "speed", "value": 800}'
```

```json
{
  "ts": 1797195284303,
  "id": "4965d12ab07344cda58f7b3e4477bd1d",
  "source": "mqtt",
  "action": "speed",
  "value": 800,
  "ok": true,
  "detail": "Confirmed by PLC1, PLC2, PLC3",
  "latency_ms": 3.29
}
```

`action` is `start`, `stop`, `reset` or `speed`. Only `speed` needs a value, from 400 to 1000 mm/s.

`latency_ms` is the time between gateway and PLCs.

<br>

Jam the CNC mill conveyor:

```bash
curl -X POST localhost:8000/api/simulation \
  -H "Content-Type: application/json" \
  -d '{"station": "S2", "kind": "jam", "active": true}'
```

`kind` is `jam`, `guard_open`, `emergency_stop`, `motor_trip`, `overheat`, `bearing_wear` or `service`.

`service` removes all disturbances and wear from the station.

<br>

Read OEE:

```bash
curl "localhost:8000/api/oee?minutes=60"
```

```json
{
  "minutes": 60,
  "observed_seconds": 900,
  "down_seconds": 45,
  "total": 62,
  "good": 61,
  "rejected": 1,
  "parts_per_hour": 248.0,
  "availability": 0.95,
  "performance": 0.8883,
  "quality": 0.9839,
  "oee": 0.8303
}
```

<br>

## How OEE is computed

| Factor | Formula |
| --- | --- |
| Availability | Seconds with no station down, divided by observed seconds |
| Performance | Parts multiplied by 12.25 s, divided by running seconds |
| Quality | Good parts divided by all inspected parts |

A station is down when it is stopped, faulted or offline.

12.25 s is the fastest possible time per part. The CNC mill sets it.

<br>

## Live stream

`ws://localhost:8000/ws` sends the same content as `GET /api/live` five times per second.

<br>

## Errors

| Code | Meaning |
| --- | --- |
| 404 | No alarm with this id is waiting for acknowledgement |
| 422 | The request has a wrong or missing value |
| 502 | One or more PLCs did not accept the command |
| 503 | The MQTT broker is not connected |
| 504 | The gateway did not answer within 5 seconds |

Start, stop and speed are kept by the gateway after a 502. A missing PLC receives them when it returns.

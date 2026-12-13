# Modbus TCP and OPC UA

<br>

## Two Modbus layers

**Field layer.** Each PLC is the client. The simulated remote I/O is the server.

**Supervision layer.** The gateway is the client. Each PLC is the server.

The gateway never reads or writes the field directly. Only the PLCs control machines.

<br>

## Field layer

Server: `localhost:5020`

Unit 1 belongs to PLC1, unit 2 to PLC2 and unit 3 to PLC3.

Each PLC reads and writes every 50 ms.

Each PLC has two stations. Station A uses the first address and station B the second.

<br>

| Signal | Function code | Station A | Station B | Scale |
| --- | ---: | ---: | ---: | --- |
| Part present | 2 | 0 | 8 | |
| Exit clear | 2 | 1 | 9 | |
| Guard closed | 2 | 2 | 10 | |
| Motor healthy | 2 | 3 | 11 | |
| Emergency stop released | 2 | 4 | 12 | |
| Part passed inspection | 2 | 5 | 13 | |
| Temperature | 4 | 0 | 4 | 0.1 °C |
| Vibration | 4 | 1 | 5 | 0.01 mm/s |
| Motor current | 4 | 2 | 6 | 0.01 A |
| Belt speed | 4 | 3 | 7 | 1 mm/s |
| Conveyor on | 15 | 0 | 4 | |
| Machine on | 15 | 1 | 5 | |
| Heater on or reject part | 15 | 2 | 6 | |
| Fault light | 15 | 3 | 7 | |
| Belt speed setpoint | 16 | 0 | 1 | 1 mm/s |

The heater belongs to the washer. The reject output belongs to vision inspection.

Safety signals are 1 when safe. A broken connection reads as 0, so the station stops.

<br>

## Supervision layer

Servers: `localhost:5021`, `localhost:5022` and `localhost:5023`

The gateway reads every 200 ms.

<br>

| Register | Type | Station A | Station B | Access |
| --- | --- | ---: | ---: | --- |
| Temperature, vibration, current, speed | Input | 0 to 3 | 4 to 7 | Read |
| State | Holding | 10 | 14 | Read |
| Fault | Holding | 11 | 15 | Read |
| Finished cycles | Holding | 12 | 16 | Read |
| Rejected parts | Holding | 13 | 17 | Read |

<br>

| Register shared by both stations | Type | Address | Access |
| --- | --- | ---: | --- |
| Heartbeat, changes every scan | Holding | 18 | Read |
| Run request, 1 or 0 | Holding | 32 | Write |
| Belt speed request, 400 to 1000 mm/s | Holding | 33 | Write |
| Reset counter, every change resets faults | Holding | 34 | Write |

<br>

| State | Meaning |
| ---: | --- |
| 0 | Stopped |
| 1 | Idle, waiting for a part |
| 2 | Processing |
| 3 | Blocked, the next station is full |
| 4 | Faulted |

<br>

| Fault | Meaning | Clears |
| ---: | --- | --- |
| 1 | Emergency stop pressed | By reset |
| 2 | Guard door open | By reset |
| 3 | Motor overload tripped | By reset |
| 4 | Conveyor jam, belt too slow for 2 s | By reset |
| 5 | Temperature above trip limit | By reset |
| 6 | Vibration above 11 mm/s | By reset |
| 7 | Field I/O link lost | When the link returns |

A reset works only after the cause is gone.

<br>

## PLC programs

| File | Content |
| --- | --- |
| [station.st](../plc/station.st) | Logic shared by all stations |
| [machining.st](../plc/machining.st) | PLC1 |
| [process.st](../plc/process.st) | PLC2, with washer heating between 58 and 62 °C |
| [finishing.st](../plc/finishing.st) | PLC3, with part rejection |
| [tests.st](../plc/tests.st) | Unit tests |

Programs run every 20 ms.

<br>

## OPC UA

Server: `opc.tcp://localhost:4840/forgetwin`

Namespace: `urn:forgetwin:line1`

Security: none, anonymous access

<br>

| Node | Type | Access |
| --- | --- | --- |
| `Line1.{station}.Temperature` | Double | Read |
| `Line1.{station}.Vibration` | Double | Read |
| `Line1.{station}.Current` | Double | Read |
| `Line1.{station}.Speed` | Double | Read |
| `Line1.{station}.State` | String | Read |
| `Line1.{station}.FaultCode` | Int64 | Read |
| `Line1.{station}.CycleCount` | Int64 | Read |
| `Line1.{station}.RejectCount` | Int64 | Read |
| `Line1.RunRequest` | Boolean | Read and write |
| `Line1.SpeedSetpoint` | Int32 | Read and write |

A written setpoint goes to all PLCs and is recorded in the command log.

All station tags get the status `BadCommunicationError` when their PLC is offline. Sensor tags keep their last value.

<br>

Read all tags:

```bash
docker compose run --rm tests python -m tools.opcua_client
```

<br>

## Lost connections

| Event | Reaction |
| --- | --- |
| PLC does not answer | Gateway retries after 1, 2, 4, 8, 16 and then every 30 s |
| PLC answers but its heartbeat is frozen for 2 s | Treated as offline |
| PLC returns | Gateway sends run, speed and reset counter again |
| PLC loses field I/O | Stations stop with fault 7 |
| Broker is lost | Each service reconnects with the same waiting times |

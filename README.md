# ForgeTwin

A simulated production line with real PLC software, real industrial protocols and a live 3D dashboard.

<br>

![Dashboard](docs/images/line.png)

<br>

> **Simulation notice**
>
> No physical hardware is used.
>
> Machines, sensors, parts and wear are computed by software.
>
> The PLC programs, Modbus TCP, OPC UA and MQTT traffic are real.

<br>

## What it does

Metal parts move through six stations.

Three OpenPLC controllers run the line.

A gateway reads the controllers and shares the data over OPC UA and MQTT.

The dashboard shows the line in 3D, with OEE, alarms and a service forecast.

<br>

| Station | Controller | Work time |
| --- | --- | ---: |
| Loader | PLC1 | 3 s |
| CNC mill | PLC1 | 8 s |
| Washer | PLC2 | 6 s |
| Assembly robot | PLC2 | 7 s |
| Vision inspection | PLC3 | 3 s |
| Palletiser | PLC3 | 4 s |

<br>

## Demo

![Demo](docs/images/demo.gif)

The demo shows a conveyor jam, the alarm, the reset and the recovery.

A sharper version is in [docs/images/demo.mp4](docs/images/demo.mp4).

<br>

## Install

You need Docker with Compose, about 4 GB of free disk space and an internet connection for the first build.

<br>

```bash
git clone https://github.com/belalakhter/forgetwin.git
cd forgetwin
docker compose up -d --build
```

<br>

The first build takes about 5 minutes.

Open **http://localhost:3000**.

The line starts by itself. The first inspected part appears after about one minute.

There is nothing to configure. All settings are in [forgetwin/config.py](forgetwin/config.py).

<br>

## Use

**Look around.** Drag to rotate the line. Scroll to zoom. Click a station to see its values.

**Control the line.** Use Stop line, Reset faults and Belt speed at the top.

**Cause a problem.** Pick a station and switch on a disturbance, such as Conveyor jam.

**Fix it.** Switch the disturbance off, then press Reset faults.

**Watch wear.** Switch on Fast bearing wear. The forecast shows the time left. Press Service station to repair it.

<br>

Stop the system and keep the data:

```bash
docker compose down
```

Stop the system and delete the data:

```bash
docker compose down -v
```

<br>

## Architecture

![Architecture](architecture.svg)

<br>

| Folder | Content |
| --- | --- |
| [plc](plc) | PLC programs in Structured Text, their tests and Modbus setup |
| [forgetwin](forgetwin) | Simulator, gateway, OPC UA server, API and analytics |
| [web](web) | Dashboard |
| [migrations](migrations) | Database schema |
| [data](data) | Sample data and its generator |
| [tests](tests) | Unit tests and live system tests |
| [tools](tools) | Benchmark, recovery drill, schema export and OPC UA client |
| [docs](docs) | Reference documents |

<br>

## Addresses

| Service | Address |
| --- | --- |
| Dashboard | http://localhost:3000 |
| API | http://localhost:8000/api/health |
| API explorer | http://localhost:8000/docs |
| OPC UA | opc.tcp://localhost:4840/forgetwin |
| MQTT | localhost:1883 |
| PLC1, PLC2, PLC3 over Modbus TCP | localhost:5021, 5022, 5023 |
| Simulated field I/O over Modbus TCP | localhost:5020 |

All ports are open on this computer only.

<br>

## Screenshots

**Trends and service outlook**

![Trends](docs/images/trends.png)

<br>

**Alarm history and command log**

![Events](docs/images/events.png)

<br>

**A fault on the line**

![Fault](docs/images/fault.png)

<br>

## Test

PLC programs are tested while their images are built. A failed test stops the build.

Run the unit tests and the live system tests while the system is up:

```bash
docker compose run --rm tests
```

The live tests send real commands, so the line will stop and start.

<br>

## Sample data

Two hours of data are ready in the [data](data) folder as CSV files.

Create them again with Python 3.11 or newer:

```bash
python3 data/generate.py
```

The generator always gives the same result.

It runs without PLCs and without network delay, so its parts move slightly faster than the live line.

<br>

## Documents

[API](docs/api.md)

[MQTT topics and messages](docs/mqtt.md)

[Modbus TCP and OPC UA](docs/protocols.md)

[Database](docs/database.md)

[Benchmarks](docs/benchmarks.md)

[Decisions and limits](docs/decisions.md)

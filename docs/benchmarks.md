# Benchmarks

Measured on 14 December 2026 with all services on one laptop.

Intel Core i5-4200M, 2 cores and 4 threads, 16 GB memory, Debian 12, Docker 28.3.

<br>

## Latency

p95 means that 95 of 100 requests were at least this fast.

| Latency in ms | Samples | p50 | p95 | p99 |
| --- | ---: | ---: | ---: | ---: |
| Modbus TCP poll of one PLC, 17 registers | 1000 | 0.7 | 1.3 | 1.8 |
| OPC UA read of one tag | 500 | 0.6 | 1.2 | 1.8 |
| GET /api/live | 300 | 2.7 | 3.8 | 7.2 |
| GET /api/oee | 300 | 3.4 | 5.8 | 8.0 |
| GET /api/telemetry | 300 | 2.9 | 4.0 | 4.4 |
| Speed command, API to PLC and confirmed back | 60 | 48.4 | 67.4 | 102.2 |
| Emergency stop input to fault message on MQTT | 30 | 261.3 | 300.8 | 304.6 |
| WebSocket gap between frames, target 200 | 100 | 200.5 | 201.1 | 201.2 |

<br>

The fault message needs up to about 320 ms.

It passes the field read every 50 ms, the PLC scan every 20 ms and the gateway read every 200 ms.

The PLC stops the station itself and does not wait for the gateway.

<br>

## Throughput

| Throughput | Result |
| --- | ---: |
| PLC scan interval, target 20 ms | 19.98 ms |
| MQTT QoS 1 publish and receive | 1,809 messages/s |
| SQLite telemetry insert in batches of 6 | 34,186 rows/s |

The line itself needs about 37 MQTT messages and 6 database rows per second.

<br>

## Recovery

Each service was stopped for 10 seconds and started again. Nothing else was touched.

| Service stopped for 10 s | Seconds until all live data is good again |
| --- | ---: |
| plc1 | 2.7 |
| field | 5.2 |
| mosquitto | 4.4 |
| gateway | 2.0 |
| api | 0.7 |

The result depends on the waiting time that is active when the service returns. After a long outage it can reach 30 seconds.

<br>

## Load

| Container | Memory |
| --- | ---: |
| Each PLC | 70 to 81 MB |
| Gateway | 88 MB |
| Dashboard | 41 MB |
| API | 40 MB |
| Simulator | 25 MB |
| Broker | 2 MB |

The whole system used about 28% of one processor core.

A full build without cache took 4 minutes and 18 seconds.

<br>

## Run them again

The system must be running. Both tools disturb the line while they work.

```bash
docker compose run --rm tests python -m tools.benchmark
python3 tools/recovery.py
```

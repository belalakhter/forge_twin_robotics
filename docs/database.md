# Database

SQLite 3 in write-ahead mode.

The file is `/data/forgetwin.db` in the API container and is kept in the Docker volume `data`.

<br>

## Tables

**telemetry** has one row per station per second. It is kept for 24 hours.

| Column | Type | Meaning |
| --- | --- | --- |
| station | TEXT | S1 to S6 |
| ts | INTEGER | UTC milliseconds |
| state | TEXT | Station state |
| temperature | REAL | °C |
| vibration | REAL | mm/s |
| current | REAL | A |
| speed | REAL | m/s |

<br>

**telemetry_minute** has one row per station per minute. It is kept for 90 days.

| Column | Type | Meaning |
| --- | --- | --- |
| station, ts | TEXT, INTEGER | Station and start of the minute |
| samples | INTEGER | Seconds recorded |
| processing_samples | INTEGER | Seconds spent processing |
| down_samples | INTEGER | Seconds stopped, faulted or offline |
| temperature_avg, temperature_max | REAL | °C |
| vibration_avg, vibration_max | REAL | mm/s |
| current_avg | REAL | A |

<br>

**alarms** has one row per alarm.

| Column | Type | Meaning |
| --- | --- | --- |
| id | INTEGER | Key |
| station | TEXT | S1 to S6 |
| code | TEXT | For example `fault_4` or `vibration` |
| severity | TEXT | `warning` or `critical` |
| message | TEXT | Text for the operator |
| raised_at | INTEGER | UTC milliseconds |
| cleared_at | INTEGER | Empty while active |
| acknowledged_at | INTEGER | Empty until acknowledged |

A unique index allows only one active alarm per station and code.

<br>

**inspections** has one row per inspected part.

| Column | Type | Meaning |
| --- | --- | --- |
| serial | INTEGER | Part number |
| ts | INTEGER | UTC milliseconds |
| diameter | REAL | mm |
| ok | INTEGER | 1 is good, 0 is rejected |

<br>

**commands** has one row per command.

| Column | Type | Meaning |
| --- | --- | --- |
| id | TEXT | Key |
| ts | INTEGER | UTC milliseconds |
| source | TEXT | `mqtt` or `opcua` |
| action | TEXT | start, stop, reset or speed |
| value | INTEGER | mm/s, only for speed |
| ok | INTEGER | 1 when every PLC confirmed |
| detail | TEXT | Result text |
| latency_ms | REAL | Time between gateway and PLCs |

<br>

## Migrations

Files in [migrations](../migrations) run in number order when the API starts.

The applied number is stored in `PRAGMA user_version`.

Each file runs in one transaction and only once.

To change the schema, add the next file, such as `003_name.sql`.

<br>

## Copy the database

```bash
docker compose exec api python -c "import sqlite3; sqlite3.connect('/data/forgetwin.db').execute(\"VACUUM INTO '/tmp/copy.db'\")"
docker compose cp api:/tmp/copy.db forgetwin.db
```

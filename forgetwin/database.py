import logging
import sqlite3
import threading

from .config import DATABASE, MIGRATIONS, RAW_RETENTION_HOURS, ROLLUP_RETENTION_DAYS

log = logging.getLogger("database")

HOUR_MS = 3_600_000
MINUTE_MS = 60_000


class Database:
    def __init__(self, path=DATABASE):
        self.lock = threading.Lock()
        self.connection = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
        self.connection.row_factory = sqlite3.Row
        self.connection.execute("PRAGMA journal_mode = WAL")
        self.connection.execute("PRAGMA synchronous = NORMAL")
        self.migrate()

    def migrate(self):
        version = self.connection.execute("PRAGMA user_version").fetchone()[0]
        for path in sorted(MIGRATIONS.glob("*.sql")):
            number = int(path.name.split("_")[0])
            if number > version:
                self.connection.executescript(
                    f"BEGIN; {path.read_text()} PRAGMA user_version = {number}; COMMIT;"
                )
                log.info("applied migration %s", path.name)

    def query(self, sql, parameters=()):
        with self.lock:
            return [dict(row) for row in self.connection.execute(sql, parameters)]

    def write(self, sql, rows):
        with self.lock:
            self.connection.execute("BEGIN")
            try:
                changed = self.connection.executemany(sql, rows).rowcount
                self.connection.execute("COMMIT")
                return changed
            except sqlite3.Error:
                self.connection.execute("ROLLBACK")
                raise

    def add_telemetry(self, rows):
        self.write(
            "INSERT OR REPLACE INTO telemetry VALUES "
            "(:station, :ts, :state, :temperature, :vibration, :current, :speed)",
            rows,
        )

    def add_inspection(self, inspection):
        self.write("INSERT OR IGNORE INTO inspections VALUES (:serial, :ts, :diameter, :ok)", [inspection])

    def add_command(self, ack):
        self.write(
            "INSERT OR IGNORE INTO commands VALUES (:id, :ts, :source, :action, :value, :ok, :detail, :latency_ms)",
            [ack],
        )

    def raise_alarm(self, station, code, severity, message, ts):
        self.write(
            "INSERT OR IGNORE INTO alarms (station, code, severity, message, raised_at) VALUES (?, ?, ?, ?, ?)",
            [(station, code, severity, message, ts)],
        )

    def clear_alarms(self, station, prefix, keep, ts):
        self.write(
            "UPDATE alarms SET cleared_at = ? "
            "WHERE station = ? AND code LIKE ? AND code <> ? AND cleared_at IS NULL",
            [(ts, station, f"{prefix}%", keep)],
        )

    def acknowledge(self, alarm_id, ts):
        return self.write(
            "UPDATE alarms SET acknowledged_at = ? WHERE id = ? AND acknowledged_at IS NULL", [(ts, alarm_id)]
        )

    def maintain(self, now):
        minute = now // MINUTE_MS * MINUTE_MS
        with self.lock:
            last = self.connection.execute("SELECT max(ts) FROM telemetry_minute").fetchone()[0]
        self.write(
            f"""
            INSERT OR REPLACE INTO telemetry_minute
            SELECT station, ts / {MINUTE_MS} * {MINUTE_MS}, count(*),
              sum(state = 'processing'), sum(state IN ('stopped', 'faulted', 'offline')),
              avg(temperature), max(temperature), avg(vibration), max(vibration), avg(current)
            FROM telemetry WHERE ts >= ? AND ts < ?
            GROUP BY station, ts / {MINUTE_MS}
            """,
            [(last or 0, minute)],
        )
        self.write("DELETE FROM telemetry WHERE ts < ?", [(now - RAW_RETENTION_HOURS * HOUR_MS,)])
        self.write("DELETE FROM telemetry_minute WHERE ts < ?", [(now - ROLLUP_RETENTION_DAYS * 24 * HOUR_MS,)])

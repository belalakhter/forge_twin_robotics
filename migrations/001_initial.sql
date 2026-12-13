CREATE TABLE telemetry (
  station TEXT NOT NULL,
  ts INTEGER NOT NULL,
  state TEXT NOT NULL,
  temperature REAL NOT NULL,
  vibration REAL NOT NULL,
  current REAL NOT NULL,
  speed REAL NOT NULL,
  PRIMARY KEY (station, ts)
) WITHOUT ROWID;

CREATE INDEX telemetry_ts ON telemetry (ts);

CREATE TABLE alarms (
  id INTEGER PRIMARY KEY,
  station TEXT NOT NULL,
  code TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('warning', 'critical')),
  message TEXT NOT NULL,
  raised_at INTEGER NOT NULL,
  cleared_at INTEGER,
  acknowledged_at INTEGER
);

CREATE UNIQUE INDEX alarms_active ON alarms (station, code) WHERE cleared_at IS NULL;
CREATE INDEX alarms_raised ON alarms (raised_at);

CREATE TABLE inspections (
  serial INTEGER NOT NULL,
  ts INTEGER NOT NULL,
  diameter REAL NOT NULL,
  ok INTEGER NOT NULL CHECK (ok IN (0, 1)),
  PRIMARY KEY (ts, serial)
) WITHOUT ROWID;

CREATE TABLE commands (
  id TEXT PRIMARY KEY,
  ts INTEGER NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('mqtt', 'opcua')),
  action TEXT NOT NULL,
  value INTEGER,
  ok INTEGER NOT NULL CHECK (ok IN (0, 1)),
  detail TEXT NOT NULL,
  latency_ms REAL NOT NULL
);

CREATE INDEX commands_ts ON commands (ts);

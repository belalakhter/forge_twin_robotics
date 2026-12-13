CREATE TABLE telemetry_minute (
  station TEXT NOT NULL,
  ts INTEGER NOT NULL,
  samples INTEGER NOT NULL,
  processing_samples INTEGER NOT NULL,
  down_samples INTEGER NOT NULL,
  temperature_avg REAL NOT NULL,
  temperature_max REAL NOT NULL,
  vibration_avg REAL NOT NULL,
  vibration_max REAL NOT NULL,
  current_avg REAL NOT NULL,
  PRIMARY KEY (station, ts)
) WITHOUT ROWID;

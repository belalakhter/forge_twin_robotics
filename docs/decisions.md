# Decisions and limits

<br>

## What is simulated

| Part | Simulated | Real |
| --- | --- | --- |
| Machines, belts, parts | Yes | |
| Temperature, vibration, current, speed | Yes | |
| Wear and part quality | Yes | |
| Vision camera | Yes | |
| PLC hardware | Yes | |
| PLC runtime and programs | | Yes |
| Modbus TCP, OPC UA, MQTT traffic | | Yes |
| API, database, dashboard | | Yes |

Part positions come straight from the simulator. A real line would need encoders or a tracking system for them.

Wear is faster than in a real machine, so that a trend is visible within hours.

<br>

## Decisions

**PLCs control the machines, Python does not.**

The simulator only answers Modbus requests. Sequences, timers and trips run in Structured Text on OpenPLC.

<br>

**OpenPLC Runtime v4.**

Version 3 reached its end of life in April 2026.

Version 4 normally gets programs from its desktop editor. Here the same compiler runs during the image build, so the project starts with one command.

<br>

**Three controllers.**

Real lines are split into cells. One cell can fail while the gateway still sees the others.

<br>

**Safe when disconnected.**

Safety inputs are 1 when safe. A lost field link reads as 0 and stops the stations.

Fault 7 clears by itself because it is a communication fault. All other faults need a reset.

<br>

**Setpoints as states.**

The gateway writes the wanted run state and speed, not single events. Sending them twice does no harm, and a restarted PLC gets them again.

<br>

**Commands are confirmed.**

The gateway reads the registers back before it reports success.

<br>

**Own MQTT topics instead of Sparkplug B.**

Plain JSON is easy to read and test. Sparkplug B would be the better choice for connecting to existing SCADA systems.

<br>

**SQLite.**

One line writes six rows per second. The benchmark shows far more room than that. Several lines would need a time series database.

<br>

**Vibration limits.**

The warning at 7.1 mm/s is the limit between zones C and D in ISO 10816-3 for medium machines on flexible supports. The trip at 11 mm/s was chosen for this project.

<br>

**Forecast with a straight line.**

Bearing vibration of the last 30 minutes is fitted with linear regression. Weak or flat trends give no forecast. It is easy to explain, but real bearings often fail faster near the end.

<br>

**Colour for meaning.**

Blue means working, amber means waiting and red means fault. Text always names the state too.

<br>

## Limits

**No security.** There are no passwords and no encryption. All ports are open to the local computer only. A real plant needs user accounts, TLS, OPC UA certificates and separate networks.

**Not a safety system.** The emergency stop is a simulated signal in normal PLC logic. Real machines need certified safety hardware.

**Not hard real time.** Containers share one computer. Scan times can vary under heavy load.

**Automatic start.** The line starts when the system starts, for the demo. A real machine must wait for an operator.

**One line.** The name `line1` and the six stations are fixed in the code.

**Counters restart.** PLC cycle and reject counters return to zero when a PLC restarts. OEE is not affected because it uses stored inspections.

**Part numbers restart.** They begin again at 1001 when the simulator restarts. The time tells such parts apart.

**Short gaps.** Sensor history has a gap while the API is down. Inspections and command results are delivered later.

**Dashboard address.** The dashboard expects the API at `localhost:8000`, so it works on the same computer only.

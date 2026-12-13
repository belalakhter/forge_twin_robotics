FUNCTION_BLOCK Station
VAR_INPUT
  run : BOOL;
  reset : BOOL;
  present : BOOL;
  exit_clear : BOOL;
  guard_ok : BOOL;
  motor_ok : BOOL;
  estop_ok : BOOL;
  ready : BOOL;
  setpoint : INT;
  speed : INT;
  temperature : INT;
  vibration : INT;
  temperature_trip : INT;
  vibration_trip : INT;
  cycle_time : TIME;
END_VAR
VAR_OUTPUT
  conveyor : BOOL;
  machine : BOOL;
  beacon : BOOL;
  completed : BOOL;
  state : INT;
  fault : INT;
  cycles : INT;
END_VAR
VAR
  process_timer : TON;
  jam_timer : TON;
  processed : BOOL;
  enabled : BOOL;
END_VAR

IF NOT (estop_ok OR guard_ok OR motor_ok) THEN
  fault := 7;
ELSIF reset OR fault = 7 THEN
  fault := 0;
END_IF;

IF fault = 0 THEN
  IF NOT estop_ok THEN
    fault := 1;
  ELSIF NOT guard_ok THEN
    fault := 2;
  ELSIF NOT motor_ok THEN
    fault := 3;
  ELSIF jam_timer.Q THEN
    fault := 4;
  ELSIF temperature > temperature_trip THEN
    fault := 5;
  ELSIF vibration > vibration_trip THEN
    fault := 6;
  END_IF;
END_IF;

enabled := run AND fault = 0;

IF NOT present THEN
  processed := FALSE;
END_IF;

process_timer(IN := enabled AND present AND ready AND NOT processed, PT := cycle_time);
completed := process_timer.Q;
IF completed THEN
  processed := TRUE;
  IF cycles < 32000 THEN
    cycles := cycles + 1;
  ELSE
    cycles := 0;
  END_IF;
END_IF;

machine := enabled AND present AND ready AND NOT processed;
conveyor := enabled AND (NOT present OR (processed AND exit_clear));
jam_timer(IN := conveyor AND speed < setpoint / 5, PT := T#2s);
beacon := fault > 0;

IF fault > 0 THEN
  state := 4;
ELSIF NOT run THEN
  state := 0;
ELSIF machine THEN
  state := 2;
ELSIF processed AND NOT exit_clear THEN
  state := 3;
ELSE
  state := 1;
END_IF;
END_FUNCTION_BLOCK

FUNCTION_BLOCK Supervisor
VAR_INPUT
  run_request : INT;
  speed_request : INT;
  reset_request : INT;
END_VAR
VAR_OUTPUT
  run : BOOL;
  reset : BOOL;
  setpoint : INT;
  heartbeat : INT;
END_VAR
VAR
  last_reset : INT;
END_VAR

run := run_request = 1;
reset := reset_request <> last_reset;
last_reset := reset_request;
setpoint := LIMIT(400, speed_request, 1000);
IF heartbeat < 32000 THEN
  heartbeat := heartbeat + 1;
ELSE
  heartbeat := 0;
END_IF;
END_FUNCTION_BLOCK

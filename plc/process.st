PROGRAM Process
VAR
  washer_present AT %IX0.0 : BOOL;
  washer_exit_clear AT %IX0.1 : BOOL;
  washer_guard_ok AT %IX0.2 : BOOL;
  washer_motor_ok AT %IX0.3 : BOOL;
  washer_estop_ok AT %IX0.4 : BOOL;
  washer_temperature AT %IW0 : INT;
  washer_vibration AT %IW1 : INT;
  washer_current AT %IW2 : INT;
  washer_speed AT %IW3 : INT;
  washer_conveyor AT %QX0.0 : BOOL;
  washer_machine AT %QX0.1 : BOOL;
  washer_heater AT %QX0.2 : BOOL;
  washer_beacon AT %QX0.3 : BOOL;
  washer_speed_command AT %QW0 : INT;
  washer_state AT %QW10 : INT;
  washer_fault AT %QW11 : INT;
  washer_cycles AT %QW12 : INT;
  washer_rejects AT %QW13 : INT;
  assembly_present AT %IX1.0 : BOOL;
  assembly_exit_clear AT %IX1.1 : BOOL;
  assembly_guard_ok AT %IX1.2 : BOOL;
  assembly_motor_ok AT %IX1.3 : BOOL;
  assembly_estop_ok AT %IX1.4 : BOOL;
  assembly_temperature AT %IW4 : INT;
  assembly_vibration AT %IW5 : INT;
  assembly_current AT %IW6 : INT;
  assembly_speed AT %IW7 : INT;
  assembly_conveyor AT %QX0.4 : BOOL;
  assembly_machine AT %QX0.5 : BOOL;
  assembly_spare AT %QX0.6 : BOOL;
  assembly_beacon AT %QX0.7 : BOOL;
  assembly_speed_command AT %QW1 : INT;
  assembly_state AT %QW14 : INT;
  assembly_fault AT %QW15 : INT;
  assembly_cycles AT %QW16 : INT;
  assembly_rejects AT %QW17 : INT;
  heartbeat AT %QW18 : INT;
  run_request AT %MW0 : INT;
  speed_request AT %MW1 : INT;
  reset_request AT %MW2 : INT;
  supervisor : Supervisor;
  washer : Station;
  assembly : Station;
END_VAR

supervisor(
  run_request := run_request,
  speed_request := speed_request,
  reset_request := reset_request,
  heartbeat => heartbeat
);

IF washer_temperature < 580 THEN
  washer_heater := supervisor.run;
ELSIF washer_temperature > 620 THEN
  washer_heater := FALSE;
END_IF;

washer(
  run := supervisor.run,
  reset := supervisor.reset,
  present := washer_present,
  exit_clear := washer_exit_clear,
  guard_ok := washer_guard_ok,
  motor_ok := washer_motor_ok,
  estop_ok := washer_estop_ok,
  ready := washer_temperature >= 550,
  setpoint := supervisor.setpoint,
  speed := washer_speed,
  temperature := washer_temperature,
  vibration := washer_vibration,
  temperature_trip := 800,
  vibration_trip := 1100,
  cycle_time := T#6s,
  conveyor => washer_conveyor,
  machine => washer_machine,
  beacon => washer_beacon,
  state => washer_state,
  fault => washer_fault,
  cycles => washer_cycles
);
washer_speed_command := supervisor.setpoint;

assembly(
  run := supervisor.run,
  reset := supervisor.reset,
  present := assembly_present,
  exit_clear := assembly_exit_clear,
  guard_ok := assembly_guard_ok,
  motor_ok := assembly_motor_ok,
  estop_ok := assembly_estop_ok,
  ready := TRUE,
  setpoint := supervisor.setpoint,
  speed := assembly_speed,
  temperature := assembly_temperature,
  vibration := assembly_vibration,
  temperature_trip := 700,
  vibration_trip := 1100,
  cycle_time := T#7s,
  conveyor => assembly_conveyor,
  machine => assembly_machine,
  beacon => assembly_beacon,
  state => assembly_state,
  fault => assembly_fault,
  cycles => assembly_cycles
);
assembly_speed_command := supervisor.setpoint;
END_PROGRAM

CONFIGURATION Config0
  RESOURCE Res0 ON PLC
    TASK ScanTask(INTERVAL := T#20ms, PRIORITY := 0);
    PROGRAM Main WITH ScanTask : Process;
  END_RESOURCE
END_CONFIGURATION

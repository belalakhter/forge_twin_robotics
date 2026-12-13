PROGRAM Machining
VAR
  loader_present AT %IX0.0 : BOOL;
  loader_exit_clear AT %IX0.1 : BOOL;
  loader_guard_ok AT %IX0.2 : BOOL;
  loader_motor_ok AT %IX0.3 : BOOL;
  loader_estop_ok AT %IX0.4 : BOOL;
  loader_temperature AT %IW0 : INT;
  loader_vibration AT %IW1 : INT;
  loader_current AT %IW2 : INT;
  loader_speed AT %IW3 : INT;
  loader_conveyor AT %QX0.0 : BOOL;
  loader_machine AT %QX0.1 : BOOL;
  loader_spare AT %QX0.2 : BOOL;
  loader_beacon AT %QX0.3 : BOOL;
  loader_speed_command AT %QW0 : INT;
  loader_state AT %QW10 : INT;
  loader_fault AT %QW11 : INT;
  loader_cycles AT %QW12 : INT;
  loader_rejects AT %QW13 : INT;
  mill_present AT %IX1.0 : BOOL;
  mill_exit_clear AT %IX1.1 : BOOL;
  mill_guard_ok AT %IX1.2 : BOOL;
  mill_motor_ok AT %IX1.3 : BOOL;
  mill_estop_ok AT %IX1.4 : BOOL;
  mill_temperature AT %IW4 : INT;
  mill_vibration AT %IW5 : INT;
  mill_current AT %IW6 : INT;
  mill_speed AT %IW7 : INT;
  mill_conveyor AT %QX0.4 : BOOL;
  mill_machine AT %QX0.5 : BOOL;
  mill_spare AT %QX0.6 : BOOL;
  mill_beacon AT %QX0.7 : BOOL;
  mill_speed_command AT %QW1 : INT;
  mill_state AT %QW14 : INT;
  mill_fault AT %QW15 : INT;
  mill_cycles AT %QW16 : INT;
  mill_rejects AT %QW17 : INT;
  heartbeat AT %QW18 : INT;
  run_request AT %MW0 : INT;
  speed_request AT %MW1 : INT;
  reset_request AT %MW2 : INT;
  supervisor : Supervisor;
  loader : Station;
  mill : Station;
END_VAR

supervisor(
  run_request := run_request,
  speed_request := speed_request,
  reset_request := reset_request,
  heartbeat => heartbeat
);

loader(
  run := supervisor.run,
  reset := supervisor.reset,
  present := loader_present,
  exit_clear := loader_exit_clear,
  guard_ok := loader_guard_ok,
  motor_ok := loader_motor_ok,
  estop_ok := loader_estop_ok,
  ready := TRUE,
  setpoint := supervisor.setpoint,
  speed := loader_speed,
  temperature := loader_temperature,
  vibration := loader_vibration,
  temperature_trip := 700,
  vibration_trip := 1100,
  cycle_time := T#3s,
  conveyor => loader_conveyor,
  machine => loader_machine,
  beacon => loader_beacon,
  state => loader_state,
  fault => loader_fault,
  cycles => loader_cycles
);
loader_speed_command := supervisor.setpoint;

mill(
  run := supervisor.run,
  reset := supervisor.reset,
  present := mill_present,
  exit_clear := mill_exit_clear,
  guard_ok := mill_guard_ok,
  motor_ok := mill_motor_ok,
  estop_ok := mill_estop_ok,
  ready := TRUE,
  setpoint := supervisor.setpoint,
  speed := mill_speed,
  temperature := mill_temperature,
  vibration := mill_vibration,
  temperature_trip := 850,
  vibration_trip := 1100,
  cycle_time := T#8s,
  conveyor => mill_conveyor,
  machine => mill_machine,
  beacon => mill_beacon,
  state => mill_state,
  fault => mill_fault,
  cycles => mill_cycles
);
mill_speed_command := supervisor.setpoint;
END_PROGRAM

CONFIGURATION Config0
  RESOURCE Res0 ON PLC
    TASK ScanTask(INTERVAL := T#20ms, PRIORITY := 0);
    PROGRAM Main WITH ScanTask : Machining;
  END_RESOURCE
END_CONFIGURATION

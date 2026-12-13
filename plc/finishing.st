PROGRAM Finishing
VAR
  inspection_present AT %IX0.0 : BOOL;
  inspection_exit_clear AT %IX0.1 : BOOL;
  inspection_guard_ok AT %IX0.2 : BOOL;
  inspection_motor_ok AT %IX0.3 : BOOL;
  inspection_estop_ok AT %IX0.4 : BOOL;
  inspection_quality_ok AT %IX0.5 : BOOL;
  inspection_temperature AT %IW0 : INT;
  inspection_vibration AT %IW1 : INT;
  inspection_current AT %IW2 : INT;
  inspection_speed AT %IW3 : INT;
  inspection_conveyor AT %QX0.0 : BOOL;
  inspection_machine AT %QX0.1 : BOOL;
  inspection_reject AT %QX0.2 : BOOL;
  inspection_beacon AT %QX0.3 : BOOL;
  inspection_speed_command AT %QW0 : INT;
  inspection_state AT %QW10 : INT;
  inspection_fault AT %QW11 : INT;
  inspection_cycles AT %QW12 : INT;
  inspection_rejects AT %QW13 : INT;
  palletiser_present AT %IX1.0 : BOOL;
  palletiser_exit_clear AT %IX1.1 : BOOL;
  palletiser_guard_ok AT %IX1.2 : BOOL;
  palletiser_motor_ok AT %IX1.3 : BOOL;
  palletiser_estop_ok AT %IX1.4 : BOOL;
  palletiser_temperature AT %IW4 : INT;
  palletiser_vibration AT %IW5 : INT;
  palletiser_current AT %IW6 : INT;
  palletiser_speed AT %IW7 : INT;
  palletiser_conveyor AT %QX0.4 : BOOL;
  palletiser_machine AT %QX0.5 : BOOL;
  palletiser_spare AT %QX0.6 : BOOL;
  palletiser_beacon AT %QX0.7 : BOOL;
  palletiser_speed_command AT %QW1 : INT;
  palletiser_state AT %QW14 : INT;
  palletiser_fault AT %QW15 : INT;
  palletiser_cycles AT %QW16 : INT;
  palletiser_rejects AT %QW17 : INT;
  heartbeat AT %QW18 : INT;
  run_request AT %MW0 : INT;
  speed_request AT %MW1 : INT;
  reset_request AT %MW2 : INT;
  supervisor : Supervisor;
  inspection : Station;
  palletiser : Station;
END_VAR

supervisor(
  run_request := run_request,
  speed_request := speed_request,
  reset_request := reset_request,
  heartbeat => heartbeat
);

inspection(
  run := supervisor.run,
  reset := supervisor.reset,
  present := inspection_present,
  exit_clear := inspection_exit_clear,
  guard_ok := inspection_guard_ok,
  motor_ok := inspection_motor_ok,
  estop_ok := inspection_estop_ok,
  ready := TRUE,
  setpoint := supervisor.setpoint,
  speed := inspection_speed,
  temperature := inspection_temperature,
  vibration := inspection_vibration,
  temperature_trip := 700,
  vibration_trip := 1100,
  cycle_time := T#3s,
  conveyor => inspection_conveyor,
  machine => inspection_machine,
  beacon => inspection_beacon,
  state => inspection_state,
  fault => inspection_fault,
  cycles => inspection_cycles
);
inspection_speed_command := supervisor.setpoint;

IF inspection.completed AND NOT inspection_quality_ok THEN
  inspection_reject := TRUE;
  inspection_rejects := inspection_rejects + 1;
ELSIF NOT inspection_present THEN
  inspection_reject := FALSE;
END_IF;

palletiser(
  run := supervisor.run,
  reset := supervisor.reset,
  present := palletiser_present,
  exit_clear := palletiser_exit_clear,
  guard_ok := palletiser_guard_ok,
  motor_ok := palletiser_motor_ok,
  estop_ok := palletiser_estop_ok,
  ready := TRUE,
  setpoint := supervisor.setpoint,
  speed := palletiser_speed,
  temperature := palletiser_temperature,
  vibration := palletiser_vibration,
  temperature_trip := 700,
  vibration_trip := 1100,
  cycle_time := T#4s,
  conveyor => palletiser_conveyor,
  machine => palletiser_machine,
  beacon => palletiser_beacon,
  state => palletiser_state,
  fault => palletiser_fault,
  cycles => palletiser_cycles
);
palletiser_speed_command := supervisor.setpoint;
END_PROGRAM

CONFIGURATION Config0
  RESOURCE Res0 ON PLC
    TASK ScanTask(INTERVAL := T#20ms, PRIORITY := 0);
    PROGRAM Main WITH ScanTask : Finishing;
  END_RESOURCE
END_CONFIGURATION

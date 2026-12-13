SETUP
VAR
  s : Station;
  u : Supervisor;
END_VAR
  s.run := TRUE;
  s.reset := FALSE;
  s.exit_clear := TRUE;
  s.guard_ok := TRUE;
  s.motor_ok := TRUE;
  s.estop_ok := TRUE;
  s.ready := TRUE;
  s.setpoint := 900;
  s.speed := 900;
  s.temperature := 300;
  s.vibration := 150;
  s.temperature_trip := 700;
  s.vibration_trip := 1100;
  s.cycle_time := T#3s;
END_SETUP

TEST 'conveyor runs until a part arrives'
  s(present := FALSE);
  ASSERT_TRUE(s.conveyor);
  s(present := TRUE);
  ASSERT_FALSE(s.conveyor);
  ASSERT_TRUE(s.machine);
  ASSERT_EQ(s.state, 2);
END_TEST

TEST 'part is released after the cycle'
  s(present := TRUE);
  ADVANCE_TIME(T#3s);
  s(present := TRUE);
  ASSERT_TRUE(s.completed);
  ASSERT_EQ(s.cycles, 1);
  ASSERT_TRUE(s.conveyor);
END_TEST

TEST 'part waits when the exit is occupied'
  s(present := TRUE);
  ADVANCE_TIME(T#3s);
  s(present := TRUE, exit_clear := FALSE);
  ASSERT_FALSE(s.conveyor);
  ASSERT_EQ(s.state, 3);
END_TEST

TEST 'stalled belt trips the jam fault'
  s(present := FALSE, speed := 0);
  ADVANCE_TIME(T#2s);
  s(present := FALSE, speed := 0);
  s(present := FALSE, speed := 0);
  ASSERT_EQ(s.fault, 4);
  ASSERT_FALSE(s.conveyor);
END_TEST

TEST 'emergency stop latches until reset'
  s(estop_ok := FALSE);
  ASSERT_EQ(s.fault, 1);
  s(estop_ok := TRUE);
  ASSERT_EQ(s.fault, 1);
  s(estop_ok := TRUE, reset := TRUE);
  ASSERT_EQ(s.fault, 0);
END_TEST

TEST 'reset is refused while the cause remains'
  s(guard_ok := FALSE);
  s(guard_ok := FALSE, reset := TRUE);
  ASSERT_EQ(s.fault, 2);
END_TEST

TEST 'high vibration trips the station'
  s(vibration := 1200);
  ASSERT_EQ(s.fault, 6);
  ASSERT_TRUE(s.beacon);
END_TEST

TEST 'lost field link stops the station and clears on return'
  s(estop_ok := FALSE, guard_ok := FALSE, motor_ok := FALSE);
  ASSERT_EQ(s.fault, 7);
  ASSERT_FALSE(s.conveyor);
  s(estop_ok := TRUE, guard_ok := TRUE, motor_ok := TRUE);
  ASSERT_EQ(s.fault, 0);
END_TEST

TEST 'supervisor clamps speed and pulses reset once'
  u(run_request := 1, speed_request := 5000, reset_request := 1);
  ASSERT_EQ(u.setpoint, 1000);
  ASSERT_TRUE(u.reset);
  u(run_request := 1, speed_request := 5000, reset_request := 1);
  ASSERT_FALSE(u.reset);
END_TEST

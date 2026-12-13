"use client";

import { Wrench } from "lucide-react";
import { useState } from "react";
import { post, type Line, type Live, type Maintenance, type StationId } from "@/lib/api";

const DISTURBANCES = [
  ["jam", "Conveyor jam"],
  ["guard_open", "Guard door open"],
  ["emergency_stop", "Emergency stop"],
  ["motor_trip", "Motor overload"],
  ["overheat", "Overheating"],
  ["bearing_wear", "Fast bearing wear"],
];

type Props = { live: Live; line: Line; selected: StationId; maintenance?: Maintenance };

export default function Inspector({ live, line, selected, maintenance }: Props) {
  const [error, setError] = useState("");
  const station = line.stations.find((s) => s.id === selected)!;
  const data = live.stations[selected];
  const active = live.disturbances[selected] ?? [];

  const simulate = async (kind: string, on = true) => {
    try {
      await post("simulation", { station: selected, kind, active: on });
      setError("");
    } catch (failure) {
      setError((failure as Error).message);
    }
  };
  const values = [
    ["Temperature", data.temperature.toFixed(1), "°C", data.temperature > station.temperature_trip * 0.95],
    ["Vibration", data.vibration.toFixed(2), "mm/s", data.vibration > line.vibration.warning],
    ["Current", data.current.toFixed(1), "A", false],
    ["Belt speed", data.speed.toFixed(2), "m/s", false],
  ] as const;

  return (
    <section className="inspector">
      <header>
        <h2>{station.name}</h2>
        <span className="state" data-state={data.state}>
          {data.state}
        </span>
      </header>
      <p className="sub">
        {data.fault ? line.faults[data.fault] : `${station.plc}, ${station.cycle_seconds} s cycle, finished cycles: ${data.cycles}`}
      </p>
      <dl>
        {values.map(([name, value, unit, high]) => (
          <div key={name} data-high={high}>
            <dt>{name}</dt>
            <dd>
              {value} <small>{unit}</small>
            </dd>
          </div>
        ))}
      </dl>
      <div className="health">
        <span>Bearing health</span>
        <meter min={0} max={1} low={0.3} high={0.6} optimum={1} value={maintenance?.health ?? 0} />
        <b>{maintenance?.health == null ? "No data" : `${(maintenance.health * 100).toFixed(0)}%`}</b>
      </div>
      <h3>Simulated disturbances</h3>
      <div className="switches">
        {DISTURBANCES.map(([kind, label]) => (
          <button key={kind} role="switch" aria-checked={active.includes(kind)} onClick={() => simulate(kind, !active.includes(kind))}>
            {label}
          </button>
        ))}
      </div>
      <button className="button wide" onClick={() => simulate("service")}>
        <Wrench size={14} /> Service station
      </button>
      {error && <p className="error">{error}</p>}
    </section>
  );
}

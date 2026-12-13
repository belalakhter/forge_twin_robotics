"use client";

import { Bell, ChartSpline, Factory } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { LineChart, ProductionChart, StateChart } from "@/components/charts";
import Controls from "@/components/Controls";
import Inspector from "@/components/Inspector";
import Network from "@/components/Network";
import {
  clock,
  percent,
  post,
  useLive,
  usePoll,
  type Alarm,
  type CommandRow,
  type InspectionRow,
  type Line,
  type Live,
  type Maintenance,
  type Oee,
  type Production,
  type Sample,
  type StateTime,
  type StationId,
} from "@/lib/api";

const Plant = dynamic(() => import("@/components/Plant"), { ssr: false });

const VIEWS = [
  { id: "line", label: "Line", icon: Factory },
  { id: "trends", label: "Trends", icon: ChartSpline },
  { id: "events", label: "Events", icon: Bell },
] as const;
type View = (typeof VIEWS)[number]["id"];

export default function Page() {
  const { live, connected } = useLive();
  const [line] = usePoll<Line>("line", live && connected ? 3600 : 3);
  const [view, setView] = useState<View>("line");
  const [selected, setSelected] = useState<StationId>("S2");
  const [minutes, setMinutes] = useState(60);
  const [oee] = usePoll<Oee>(`oee?minutes=${minutes}`, 5);
  const [alarms, refreshAlarms] = usePoll<Alarm[]>("alarms?limit=40", 2);
  const [maintenance] = usePoll<Maintenance[]>("maintenance", 10);

  if (!live || !line)
    return (
      <main className="loading">
        <h1>ForgeTwin</h1>
        <p>Waiting for the API on port 8000. Start the stack with docker compose up.</p>
      </main>
    );

  const active = (alarms ?? []).filter((a) => !a.cleared_at);
  const shared = { live, line, selected, setSelected, minutes, maintenance: maintenance ?? [] };

  return (
    <div className="app">
      <nav>
        {VIEWS.map(({ id, label, icon: Icon }) => (
          <button key={id} aria-current={view === id ? "page" : undefined} onClick={() => setView(id)}>
            <Icon size={20} strokeWidth={1.7} />
            {label}
            {id === "events" && active.length > 0 && <i>{active.length}</i>}
          </button>
        ))}
      </nav>
      <header className="top">
        <h1>
          ForgeTwin <span>Line 1</span>
        </h1>
        <Controls live={live} line={line} connected={connected} />
        <p className="link-state" data-up={connected}>
          {connected ? `Live, ${clock(live.ts)}` : "Reconnecting to API"}
        </p>
      </header>
      <Kpis oee={oee} minutes={minutes} setMinutes={setMinutes} />
      {view === "line" && <LineView {...shared} connected={connected} active={active} refresh={refreshAlarms} />}
      {view === "trends" && <TrendsView {...shared} />}
      {view === "events" && <EventsView line={line} alarms={alarms ?? []} refresh={refreshAlarms} />}
    </div>
  );
}

function Kpis({ oee, minutes, setMinutes }: { oee: Oee | null; minutes: number; setMinutes: (m: number) => void }) {
  const items = oee
    ? [
        ["OEE", percent(oee.oee)],
        ["Availability", percent(oee.availability)],
        ["Performance", percent(oee.performance)],
        ["Quality", percent(oee.quality)],
        ["Good parts", oee.good],
        ["Rejected", oee.rejected],
        ["Parts per hour", oee.parts_per_hour.toFixed(0)],
        ["Downtime", `${Math.floor(oee.down_seconds / 60)} min ${oee.down_seconds % 60} s`],
      ]
    : [];
  return (
    <section className="kpis" aria-label="Line performance">
      {items.map(([label, value]) => (
        <div key={label}>
          <span>{label}</span>
          <b>{value}</b>
        </div>
      ))}
      <label>
        Window
        <select value={minutes} onChange={(e) => setMinutes(+e.target.value)}>
          <option value={15}>15 minutes</option>
          <option value={60}>1 hour</option>
          <option value={480}>8 hours</option>
        </select>
      </label>
    </section>
  );
}

type Shared = {
  live: Live;
  line: Line;
  selected: StationId;
  setSelected: (id: StationId) => void;
  minutes: number;
  maintenance: Maintenance[];
};

function outlook(item?: Maintenance) {
  if (!item || item.slope_per_hour === null) return "Trend needs two minutes of running data";
  if (item.hours_to_limit === null) return "No rising trend, no service due";
  if (item.hours_to_limit === 0) return "Limit reached, service now";
  const hours = item.hours_to_limit;
  return `Reaches ${item.limit} mm/s in about ${hours < 1 ? `${Math.max(1, Math.round(hours * 60))} min` : `${hours.toFixed(1)} h`}`;
}

function LineView({
  live,
  line,
  selected,
  setSelected,
  minutes,
  maintenance,
  connected,
  active,
  refresh,
}: Shared & { connected: boolean; active: Alarm[]; refresh: () => void }) {
  const [production] = usePoll<Production[]>(`production?minutes=${minutes}`, 5);
  const [states] = usePoll<StateTime>(`states?minutes=${minutes}`, 5);
  const [samples] = usePoll<Sample[]>(`telemetry?station=${selected}&minutes=15`, 5);
  const station = line.stations.find((s) => s.id === selected)!;
  const health = maintenance.find((m) => m.station === selected);

  return (
    <main className="line-view">
      <Tags live={live} line={line} selected={selected} onSelect={setSelected} />
      <Plant live={live} stations={line.stations} selected={selected} onSelect={setSelected} />
      <aside>
        <Inspector live={live} line={line} selected={selected} maintenance={health} />
        <section>
          <h2>Active alarms</h2>
          <AlarmList alarms={active.slice(0, 4)} line={line} refresh={refresh} />
        </section>
      </aside>
      <div className="strip">
        <section>
          <h2>Production</h2>
          <p className="sub">
            <i data-state="processing" /> good <i data-state="faulted" /> rejected
          </p>
          <ProductionChart rows={production ?? []} />
        </section>
        <section>
          <h2>Time in each state</h2>
          <p className="sub">Share of time spent processing on the right</p>
          {states && <StateChart stations={line.stations} data={states} />}
        </section>
        <section>
          <h2>{station.name} vibration</h2>
          <p className="sub">{outlook(health)}</p>
          <LineChart
            label={`${station.name} vibration over 15 minutes`}
            points={(samples ?? []).map((s) => ({ x: s.ts, y: s.vibration }))}
            unit="mm/s"
            digits={2}
            domain={[0, 12]}
            limits={[
              { value: line.vibration.warning, label: `Warning ${line.vibration.warning}` },
              { value: line.vibration.trip, label: `Trip ${line.vibration.trip}` },
            ]}
          />
        </section>
        <section>
          <h2>Protocol links</h2>
          <p className="sub">Poll time is measured on every read</p>
          <Network live={live} connected={connected} />
        </section>
      </div>
    </main>
  );
}

function Tags({ live, line, selected, onSelect }: { live: Live; line: Line; selected: StationId; onSelect: (id: StationId) => void }) {
  return (
    <section className="tags">
      <h2>Live tags</h2>
      {line.stations.map((station) => {
        const data = live.stations[station.id];
        return (
          <button key={station.id} aria-pressed={station.id === selected} onClick={() => onSelect(station.id)}>
            <header>
              <i data-state={data.state} />
              <b>{station.name}</b>
              <span>{data.state}</span>
            </header>
            <p>
              <span>{data.temperature.toFixed(1)} °C</span>
              <span>{data.vibration.toFixed(2)} mm/s</span>
              <span>{data.current.toFixed(1)} A</span>
              <span>{data.speed.toFixed(2)} m/s</span>
            </p>
          </button>
        );
      })}
    </section>
  );
}

function AlarmList({ alarms, line, refresh }: { alarms: Alarm[]; line: Line; refresh: () => void }) {
  if (!alarms.length) return <p className="empty">No active alarms.</p>;
  const acknowledge = async (id: number) => {
    await post(`alarms/${id}/acknowledge`).catch(() => null);
    refresh();
  };
  return (
    <ul className="alarms">
      {alarms.map((alarm) => (
        <li key={alarm.id} data-severity={alarm.severity}>
          <div>
            <b>{line.stations.find((s) => s.id === alarm.station)?.name}</b>
            <span>{alarm.message}</span>
            <time>
              {alarm.severity}, {clock(alarm.raised_at)}
            </time>
          </div>
          {alarm.acknowledged_at ? <em>Acknowledged</em> : <button onClick={() => acknowledge(alarm.id)}>Acknowledge</button>}
        </li>
      ))}
    </ul>
  );
}

function TrendsView({ line, selected, setSelected, minutes, maintenance }: Shared) {
  const [samples] = usePoll<Sample[]>(`telemetry?station=${selected}&minutes=${minutes}`, 5);
  const [inspections] = usePoll<InspectionRow[]>("inspections?limit=60", 5);
  const station = line.stations.find((s) => s.id === selected)!;
  const measured = [...(inspections ?? [])].reverse();
  const { nominal, tolerance } = line.diameter;
  const series = (key: "temperature" | "vibration" | "current" | "speed") => (samples ?? []).map((s) => ({ x: s.ts, y: s[key] }));

  return (
    <main className="trends-view">
      <div className="tabs" role="tablist" aria-label="Station">
        {line.stations.map((s) => (
          <button key={s.id} role="tab" aria-selected={s.id === selected} onClick={() => setSelected(s.id)}>
            {s.name}
          </button>
        ))}
      </div>
      <div className="trend-grid">
        <section>
          <h2>Temperature, °C</h2>
          <LineChart label="Temperature" points={series("temperature")} unit="°C" limits={[{ value: station.temperature_trip, label: `Trip ${station.temperature_trip}` }]} />
        </section>
        <section>
          <h2>Peak vibration, mm/s</h2>
          <LineChart label="Vibration" points={series("vibration")} unit="mm/s" digits={2} domain={[0, 12]} limits={[{ value: line.vibration.warning, label: `Warning ${line.vibration.warning}` }]} />
        </section>
        <section>
          <h2>Motor current, A</h2>
          <LineChart label="Current" points={series("current")} unit="A" />
        </section>
        <section>
          <h2>Measured diameter of the last 60 parts, mm</h2>
          <LineChart
            label="Measured diameter by part"
            points={measured.map((row, i) => ({ x: i, y: row.diameter }))}
            unit="mm"
            digits={3}
            dots
            formatX={(x) => `Part ${measured[Math.round(x)]?.serial}`}
            limits={[
              { value: nominal + tolerance, label: `Upper ${nominal + tolerance}` },
              { value: nominal - tolerance, label: `Lower ${nominal - tolerance}` },
            ]}
          />
        </section>
      </div>
      <section className="service">
        <h2>Service outlook</h2>
        <table>
          <thead>
            <tr>
              <th>Station</th>
              <th>Vibration</th>
              <th>Health</th>
              <th>Change per hour</th>
              <th>Outlook</th>
            </tr>
          </thead>
          <tbody>
            {maintenance.map((m) => (
              <tr key={m.station}>
                <td>{m.name}</td>
                <td>{m.vibration === null ? "No data" : `${m.vibration.toFixed(2)} mm/s`}</td>
                <td>{m.health === null ? "No data" : `${(m.health * 100).toFixed(0)}%`}</td>
                <td>{m.slope_per_hour === null ? "No data" : `${m.slope_per_hour.toFixed(2)} mm/s`}</td>
                <td>{outlook(m)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}

function EventsView({ line, alarms, refresh }: { line: Line; alarms: Alarm[]; refresh: () => void }) {
  const [commands] = usePoll<CommandRow[]>("commands?limit=40", 2);
  return (
    <main className="events-view">
      <section>
        <h2>Alarm history</h2>
        <table>
          <thead>
            <tr>
              <th>Raised</th>
              <th>Cleared</th>
              <th>Station</th>
              <th>Alarm</th>
              <th>Severity</th>
              <th>Acknowledged</th>
            </tr>
          </thead>
          <tbody>
            {alarms.map((a) => (
              <tr key={a.id}>
                <td>{clock(a.raised_at)}</td>
                <td>{a.cleared_at ? clock(a.cleared_at) : "Active"}</td>
                <td>{line.stations.find((s) => s.id === a.station)?.name}</td>
                <td>{a.message}</td>
                <td>
                  <span className="severity" data-severity={a.severity}>
                    {a.severity}
                  </span>
                </td>
                <td>
                  {a.acknowledged_at ? (
                    clock(a.acknowledged_at)
                  ) : (
                    <button className="button" onClick={() => post(`alarms/${a.id}/acknowledge`).then(refresh, refresh)}>
                      Acknowledge
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!alarms.length && <p className="empty">No alarms recorded. Switch on a disturbance in the Line view to raise one.</p>}
      </section>
      <section>
        <h2>Command log</h2>
        <table>
          <thead>
            <tr>
              <th>Time</th>
              <th>Source</th>
              <th>Command</th>
              <th>Result</th>
              <th>Latency</th>
            </tr>
          </thead>
          <tbody>
            {(commands ?? []).map((c) => (
              <tr key={c.id}>
                <td>{clock(c.ts)}</td>
                <td>{c.source === "opcua" ? "OPC UA" : "MQTT"}</td>
                <td>
                  {c.action} {c.value && `${(c.value / 1000).toFixed(2)} m/s`}
                </td>
                <td>{c.detail}</td>
                <td>{c.latency_ms.toFixed(0)} ms</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!commands?.length && <p className="empty">No commands yet. Start, stop or change the belt speed to add one.</p>}
      </section>
    </main>
  );
}

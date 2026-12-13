import { useCallback, useEffect, useState } from "react";

const HOST = "localhost:8000";

export type State = "stopped" | "idle" | "processing" | "blocked" | "faulted" | "offline";
export type StationId = "S1" | "S2" | "S3" | "S4" | "S5" | "S6";
export type Metric = "temperature" | "vibration" | "current" | "speed";

export type StationLive = Record<Metric, number> & {
  ts: number;
  state: State;
  fault: number;
  cycles: number;
  rejects: number;
};
export type Part = { serial: number; position: number; ok: boolean | null };
export type Live = {
  ts: number;
  running: boolean;
  speed: number;
  stations: Record<StationId, StationLive>;
  plcs: Record<string, { online: boolean; latency_ms: number; heartbeat: number }>;
  services: Record<string, boolean>;
  parts: Part[];
  disturbances: Partial<Record<StationId, string[]>>;
};
export type Station = { id: StationId; name: string; plc: string; cycle_seconds: number; temperature_trip: number };
export type Line = {
  stations: Station[];
  faults: Record<string, string>;
  speed: { min: number; max: number; default: number };
  vibration: { warning: number; trip: number };
  diameter: { nominal: number; tolerance: number };
};
export type Oee = {
  total: number;
  good: number;
  rejected: number;
  parts_per_hour: number;
  availability: number;
  performance: number;
  quality: number;
  oee: number;
  down_seconds: number;
  observed_seconds: number;
};
export type Maintenance = {
  station: StationId;
  name: string;
  vibration: number | null;
  limit: number;
  health: number | null;
  slope_per_hour: number | null;
  hours_to_limit: number | null;
};
export type Alarm = {
  id: number;
  station: StationId;
  severity: "warning" | "critical";
  message: string;
  raised_at: number;
  cleared_at: number | null;
  acknowledged_at: number | null;
};
export type CommandRow = {
  id: string;
  ts: number;
  source: string;
  action: string;
  value: number | null;
  ok: number;
  detail: string;
  latency_ms: number;
};
export type Sample = { ts: number } & Record<Metric, number>;
export type Production = { ts: number; good: number; rejected: number };
export type InspectionRow = { serial: number; ts: number; diameter: number; ok: number };
export type StateTime = Record<StationId, Partial<Record<State, number>>>;

export async function post(path: string, body?: object) {
  const response = await fetch(`http://${HOST}/api/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(typeof result.detail === "string" ? result.detail : "Request was rejected");
  return result;
}

export function usePoll<T>(path: string, seconds: number) {
  const [data, setData] = useState<T | null>(null);
  const refresh = useCallback(async () => {
    try {
      const response = await fetch(`http://${HOST}/api/${path}`);
      if (response.ok) setData(await response.json());
    } catch {
      return;
    }
  }, [path]);
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, seconds * 1000);
    return () => clearInterval(timer);
  }, [refresh, seconds]);
  return [data, refresh] as const;
}

export function useLive() {
  const [live, setLive] = useState<Live | null>(null);
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    let socket: WebSocket;
    let timer: ReturnType<typeof setTimeout>;
    let delay = 1000;
    let closed = false;
    const connect = () => {
      socket = new WebSocket(`ws://${HOST}/ws`);
      socket.onmessage = (event) => {
        delay = 1000;
        setConnected(true);
        setLive(JSON.parse(event.data));
      };
      socket.onclose = () => {
        setConnected(false);
        if (closed) return;
        timer = setTimeout(connect, delay);
        delay = Math.min(delay * 2, 15000);
      };
    };
    connect();
    return () => {
      closed = true;
      clearTimeout(timer);
      socket.close();
    };
  }, []);
  return { live, connected };
}

export const clock = (ts: number) => new Date(ts).toLocaleTimeString("en-GB");
export const minuteClock = (ts: number) => clock(ts).slice(0, 5);
export const percent = (value: number) => `${(value * 100).toFixed(1)}%`;

"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { minuteClock, type Production, type State, type StateTime, type Station } from "@/lib/api";

const PAD = { top: 12, right: 12, bottom: 22, left: 50 };

function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setSize(entry.contentRect));
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}

function ticks(min: number, max: number, count = 4) {
  const raw = (max - min) / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw)!;
  const first = Math.ceil(min / step) * step;
  return Array.from({ length: Math.floor((max - first) / step + 1e-9) + 1 }, (_, i) => +(first + i * step).toFixed(6));
}

type LineProps = {
  label: string;
  points: { x: number; y: number }[];
  unit: string;
  digits?: number;
  limits?: { value: number; label: string }[];
  domain?: [number, number];
  dots?: boolean;
  formatX?: (x: number) => string;
};

export function LineChart({ label, points, unit, digits = 1, limits = [], domain, dots, formatX = minuteClock }: LineProps) {
  const [ref, { width, height }] = useSize();
  const [hover, setHover] = useState<number | null>(null);
  const ready = width > 0 && points.length > 1;

  const values = [...points.map((p) => p.y), ...limits.map((l) => l.value)];
  const low = domain?.[0] ?? Math.min(...values);
  const high = domain?.[1] ?? Math.max(...values);
  const margin = domain ? 0 : (high - low || 1) * 0.1;
  const [min, max] = [low - margin, high + margin];
  const [start, end] = [points[0]?.x ?? 0, points.at(-1)?.x ?? 1];
  const px = (x: number) => PAD.left + ((x - start) / (end - start || 1)) * (width - PAD.left - PAD.right);
  const py = (y: number) => height - PAD.bottom - ((y - min) / (max - min)) * (height - PAD.top - PAD.bottom);

  const move = (event: PointerEvent<SVGSVGElement>) => {
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
    const distances = points.map((p) => Math.abs(px(p.x) - x));
    setHover(distances.indexOf(Math.min(...distances)));
  };
  const active = hover === null ? null : points[hover];

  return (
    <div className="chart" ref={ref}>
      {!ready && <p className="empty">Collecting data. The first points appear within a minute.</p>}
      {ready && (
        <svg width={width} height={height} role="img" aria-label={label} onPointerMove={move} onPointerLeave={() => setHover(null)}>
          {ticks(min, max).map((t) => (
            <g key={t}>
              <line className="grid" x1={PAD.left} x2={width - PAD.right} y1={py(t)} y2={py(t)} />
              <text x={PAD.left - 8} y={py(t) + 4} textAnchor="end">
                {+t.toFixed(3)}
              </text>
            </g>
          ))}
          {[0, 0.5, 1].map((f) => (
            <text key={f} x={px(start + (end - start) * f)} y={height - 5} textAnchor={f === 0 ? "start" : f === 1 ? "end" : "middle"}>
              {formatX(start + (end - start) * f)}
            </text>
          ))}
          {limits.map((l) => (
            <g key={l.label}>
              <line className="limit" x1={PAD.left} x2={width - PAD.right} y1={py(l.value)} y2={py(l.value)} />
              <text className="limit-label" x={width - PAD.right} y={py(l.value) + (l.value < (min + max) / 2 ? 14 : -5)} textAnchor="end">
                {l.label}
              </text>
            </g>
          ))}
          <polyline className="series" points={points.map((p) => `${px(p.x)},${py(p.y)}`).join(" ")} />
          {dots && points.map((p) => <circle key={p.x} className="dot" cx={px(p.x)} cy={py(p.y)} r={3} />)}
          {active && (
            <g>
              <line className="cross" x1={px(active.x)} x2={px(active.x)} y1={PAD.top} y2={height - PAD.bottom} />
              <circle className="marker" cx={px(active.x)} cy={py(active.y)} r={5} />
            </g>
          )}
        </svg>
      )}
      {ready && active && (
        <Tip x={px(active.x)} width={width}>
          <b>
            {active.y.toFixed(digits)} {unit}
          </b>
          {formatX(active.x)}
        </Tip>
      )}
    </div>
  );
}

function Tip({ x, width, children }: { x: number; width: number; children: ReactNode }) {
  return (
    <div className="tip" style={x > width / 2 ? { right: width - x + 10 } : { left: x + 10 }}>
      {children}
    </div>
  );
}

export function ProductionChart({ rows }: { rows: Production[] }) {
  const [ref, { width, height }] = useSize();
  const [hover, setHover] = useState<number | null>(null);
  const ready = width > 0 && rows.length > 0;
  const top = Math.max(...rows.map((r) => r.good + r.rejected), 5);
  const slot = (width - PAD.left - PAD.right) / 12;
  const bar = Math.min(slot * 0.62, 26);
  const base = height - PAD.bottom;
  const scale = (v: number) => (v / top) * (base - PAD.top);
  const shown = rows.slice(-12);
  const active = hover === null ? null : shown[hover];
  const x = (i: number) => PAD.left + slot * i + slot / 2;

  return (
    <div className="chart" ref={ref}>
      {!ready && <p className="empty">No finished parts yet. The first one takes about a minute.</p>}
      {ready && (
        <svg width={width} height={height} role="img" aria-label="Good and rejected parts over time" onPointerLeave={() => setHover(null)}>
          {ticks(0, top, 3).map((t) => (
            <g key={t}>
              <line className="grid" x1={PAD.left} x2={width - PAD.right} y1={base - scale(t)} y2={base - scale(t)} />
              <text x={PAD.left - 8} y={base - scale(t) + 4} textAnchor="end">
                {t}
              </text>
            </g>
          ))}
          {shown.map((row, i) => {
            const good = scale(row.good);
            const bad = scale(row.rejected);
            return (
              <g key={row.ts} onPointerEnter={() => setHover(i)}>
                <rect x={x(i) - slot / 2} y={0} width={slot} height={height} fill="transparent" />
                <rect className="good" x={x(i) - bar / 2} y={base - good} width={bar} height={good} rx={2} />
                {row.rejected > 0 && (
                  <rect className="bad" x={x(i) - bar / 2} y={base - good - bad - 2} width={bar} height={bad} rx={2} />
                )}
                {i % 2 === 0 && (
                  <text x={x(i)} y={height - 5} textAnchor="middle">
                    {minuteClock(row.ts)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}
      {ready && active && (
        <Tip x={x(hover!)} width={width}>
          <b>{active.good} good</b>
          {active.rejected} rejected, from {minuteClock(active.ts)}
        </Tip>
      )}
    </div>
  );
}

const ORDER: State[] = ["processing", "idle", "blocked", "stopped", "faulted", "offline"];

export function StateChart({ stations, data }: { stations: Station[]; data: StateTime }) {
  return (
    <div className="states">
      {stations.map((station) => {
        const row = data[station.id] ?? {};
        const total = Object.values(row).reduce((a, b) => a + b, 0) || 1;
        return (
          <div key={station.id} className="state-row">
            <span>{station.name}</span>
            <div>
              {ORDER.filter((s) => row[s]).map((s) => {
                const share = `${((row[s]! / total) * 100).toFixed(0)}%`;
                return <i key={s} data-state={s} style={{ flexGrow: row[s] }} title={`${station.name}: ${s} ${share} of the time`} />;
              })}
            </div>
            <em>{(((row.processing ?? 0) / total) * 100).toFixed(0)}%</em>
          </div>
        );
      })}
      <ul className="legend">
        {ORDER.map((s) => (
          <li key={s}>
            <i data-state={s} />
            {s}
          </li>
        ))}
      </ul>
    </div>
  );
}

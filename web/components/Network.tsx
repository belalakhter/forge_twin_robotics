import type { Live } from "@/lib/api";

const NODE = { width: 92, height: 40 };

type NodeProps = { x: number; y: number; title: string; detail: string; up: boolean };

function Node({ x, y, title, detail, up }: NodeProps) {
  return (
    <g className="node" data-up={up}>
      <rect x={x} y={y} {...NODE} rx={5} />
      <circle cx={x + 12} cy={y + 14} r={3.5} />
      <text className="node-title" x={x + 21} y={y + 18}>
        {title}
      </text>
      <text x={x + 12} y={y + 32}>
        {detail}
      </text>
    </g>
  );
}

function Link({ d, up, label, x, y }: { d: string; up: boolean; label?: string; x?: number; y?: number }) {
  return (
    <g className="link" data-up={up}>
      <path d={d} />
      {label && (
        <text x={x} y={y} textAnchor="middle">
          {label}
        </text>
      )}
    </g>
  );
}

export default function Network({ live, connected }: { live: Live; connected: boolean }) {
  const field = !!live.services.simulator;
  const gateway = !!live.services.gateway;
  const api = connected && !!live.services.api;
  const rows = ["PLC1", "PLC2", "PLC3"].map((name, i) => ({ name, y: 12 + i * 66, link: live.plcs[name] }));
  return (
    <svg className="network" viewBox="0 0 680 200" role="img" aria-label="Protocol links between devices and services">
      {rows.map(({ name, y, link }) => {
        const up = !!link?.online && gateway;
        return (
          <g key={name}>
            <Link up={field && up} d={`M96 98 H120 V${y + 20} H148`} />
            <Link up={up} d={`M240 ${y + 20} H268 V98 H296`} />
            <Node x={148} y={y} title={name} detail={up ? `${link.latency_ms.toFixed(1)} ms poll` : "no link"} up={up} />
          </g>
        );
      })}
      <Link up={gateway && api} d="M388 98 H440" label="MQTT" x={414} y={91} />
      <Link up={gateway} d="M342 78 V32 H440" label="OPC UA" x={414} y={25} />
      <Link up={api} d="M532 98 H584" label="WS" x={558} y={91} />
      <Link up={api} d="M486 118 V164 H584" label="SQL" x={558} y={157} />
      <text x={120} y={196} textAnchor="middle">
        Modbus TCP
      </text>
      <text x={268} y={196} textAnchor="middle">
        Modbus TCP
      </text>
      <Node x={4} y={78} title="Field I/O" detail="port 5020" up={field} />
      <Node x={296} y={78} title="Gateway" detail="3 PLC links" up={gateway} />
      <Node x={440} y={12} title="Server" detail="port 4840" up={gateway} />
      <Node x={440} y={78} title="API" detail="port 8000" up={api} />
      <Node x={584} y={78} title="Browser" detail="5 Hz stream" up={api} />
      <Node x={584} y={144} title="SQLite" detail="1 Hz history" up={api} />
    </svg>
  );
}

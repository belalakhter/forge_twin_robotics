"use client";

import { Play, RotateCcw, Square } from "lucide-react";
import { useEffect, useState } from "react";
import { post, type Line, type Live } from "@/lib/api";

export default function Controls({ live, line, connected }: { live: Live; line: Line; connected: boolean }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);
  const [speed, setSpeed] = useState(live.speed);

  useEffect(() => setSpeed(live.speed), [live.speed]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  const send = async (action: string, done: string, value?: number) => {
    setBusy(true);
    try {
      const ack = await post("commands", { action, value });
      setNotice({ text: `${done}, confirmed in ${ack.latency_ms.toFixed(0)} ms`, ok: true });
    } catch (error) {
      setNotice({ text: (error as Error).message, ok: false });
      setSpeed(live.speed);
    }
    setBusy(false);
  };
  const commit = () => speed !== live.speed && send("speed", "Speed set", speed);
  const disabled = busy || !connected;

  return (
    <div className="controls">
      {live.running ? (
        <button className="button" disabled={disabled} onClick={() => send("stop", "Line stopped")}>
          <Square size={14} /> Stop line
        </button>
      ) : (
        <button className="button primary" disabled={disabled} onClick={() => send("start", "Line started")}>
          <Play size={14} /> Start line
        </button>
      )}
      <button className="button" disabled={disabled} onClick={() => send("reset", "Faults reset")}>
        <RotateCcw size={14} /> Reset faults
      </button>
      <label className="speed">
        Belt speed
        <input
          type="range"
          min={line.speed.min}
          max={line.speed.max}
          step={50}
          value={speed}
          disabled={disabled}
          onChange={(e) => setSpeed(+e.target.value)}
          onPointerUp={commit}
          onKeyUp={commit}
        />
        <b>{(speed / 1000).toFixed(2)} m/s</b>
      </label>
      <p role="status" className="notice" data-ok={notice?.ok}>
        {notice?.text}
      </p>
    </div>
  );
}

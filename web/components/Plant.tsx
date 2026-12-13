"use client";

import { useEffect, useRef, useState } from "react";
import type { Live, Station, StationId } from "@/lib/api";
import { Scene } from "@/lib/scene";

type Props = { live: Live; stations: Station[]; selected: StationId; onSelect: (id: StationId) => void };

export default function Plant({ live, stations, selected, onSelect }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    try {
      scene.current = new Scene(host.current!, stations, onSelect);
    } catch {
      setFailed(true);
    }
    return () => {
      scene.current?.dispose();
      scene.current = null;
    };
  }, [stations, onSelect]);

  useEffect(() => scene.current?.update(live, stations, selected), [live, stations, selected]);

  return (
    <div className="plant" ref={host}>
      {failed && <p className="empty">This browser cannot show 3D. Live values are in the tag list.</p>}
    </div>
  );
}

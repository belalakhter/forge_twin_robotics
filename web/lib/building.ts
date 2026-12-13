import { Kit } from "./kit";

export const ROW = 14;
export const DEPTH = 4.2;

export function pathAt(position: number): [number, number] {
  if (position <= 11) return [-ROW + (position / 11) * ROW * 2, -DEPTH];
  if (position <= 13) return [ROW, -DEPTH + ((position - 11) / 2) * DEPTH * 2];
  return [ROW - ((position - 13) / 11) * ROW * 2, DEPTH];
}

export const stationAt = (index: number) => pathAt(index * 4 + 2);

function floor(kit: Kit) {
  kit.box("floor", [46, 0.3, 34], [0, -0.3, 0]);
  kit.box("slab", [46, 1.6, 34], [0, -1.9, 0]);
  kit.box("lane", [32, 0.02, 2.6], [-1, 0, 0]);
  kit.box("lane", [42, 0.02, 2.4], [0, 0, 9.2]);
  for (const z of [-1.3, 1.3]) kit.box("yellow", [32, 0.03, 0.09], [-1, 0, z]);
  for (const z of [8, 10.4]) kit.box("yellow", [42, 0.03, 0.09], [0, 0, z]);
  kit.box("white", [46, 3.2, 0.3], [0, 0, -16.85]);
  kit.box("white", [0.3, 3.2, 26], [-22.85, 0, -4]);
  for (let x = -21; x <= 21; x += 6) kit.box("grey", [0.35, 7, 0.35], [x, 0, -16.4]);
  kit.rod("steel", 0.14, [-21, 6.9, -16.4], [21, 6.9, -16.4]);
}

function conveyor(kit: Kit, from: [number, number], to: [number, number]) {
  const alongX = from[1] === to[1];
  const length = Math.abs(alongX ? to[0] - from[0] : to[1] - from[1]) + 1.2;
  const x = (from[0] + to[0]) / 2;
  const z = (from[1] + to[1]) / 2;
  const size = (w: number, h: number): [number, number, number] => (alongX ? [length, h, w] : [w, h, length]);
  kit.box("dark", size(0.95, 0.08), [x, 0.86, z]);
  for (const side of [-0.56, 0.56])
    kit.box("steel", size(0.1, 0.24), [alongX ? x : x + side, 0.76, alongX ? z + side : z]);
  for (let s = -length / 2 + 0.5; s < length / 2; s += 1.5)
    for (const side of [-0.5, 0.5])
      kit.box("grey", [0.1, 0.78, 0.1], [alongX ? x + s : x + side, 0, alongX ? z + side : z + s]);
  for (let s = -length / 2 + 0.2; s < length / 2; s += 0.34) {
    const at = alongX ? x + s : z + s;
    kit.rod("steel", 0.05, alongX ? [at, 0.94, z - 0.46] : [x - 0.46, 0.94, at], alongX ? [at, 0.94, z + 0.46] : [x + 0.46, 0.94, at]);
  }
}

function loader(kit: Kit, [x, z]: [number, number]) {
  kit.panel("white", [3.2, 2.6, 2.6], [x - 0.2, 0, z - 2.4]);
  kit.box("dark", [2.2, 1.1, 0.06], [x - 0.2, 1, z - 1.08]);
  for (const side of [-1.2, 1.2]) {
    kit.box("blue", [0.22, 3.4, 0.22], [x + side, 0, z + 0.95]);
    kit.box("blue", [0.22, 3.4, 0.22], [x + side, 0, z - 0.95]);
    kit.box("blue", [0.22, 0.22, 2.1], [x + side, 3.3, z]);
  }
  kit.box("steel", [2.6, 0.24, 0.3], [x, 3.4, z]);
  for (let i = 0; i < 3; i++)
    for (let level = 0; level < 3; level++)
      kit.box("grey", [0.7, 0.55, 0.7], [x - 4.1 + (i % 2) * 0.9, level * 0.6, z - 3.4 + i * 1.1]);
}

function mill(kit: Kit, [x, z]: [number, number]) {
  kit.panel("white", [4.8, 3.3, 2.9], [x, 0, z - 2.4], 0.14);
  kit.box("white", [4.8, 0.9, 1.9], [x, 2.4, z]);
  kit.box("blue", [4.82, 0.22, 4.4], [x, 2.75, z - 1.4]);
  for (const side of [-2.3, 2.3]) kit.box("white", [0.22, 2.5, 1.9], [x + side, 1.25, z]);
  kit.box("glass", [4.3, 1.35, 0.05], [x, 1.1, z + 0.92]);
  kit.box("steel", [0.5, 0.9, 0.5], [x, 1.75, z]);
  kit.panel("dark", [0.7, 1, 0.16], [x + 2.9, 1.2, z + 1.1]);
  kit.box("grey", [0.12, 1.2, 0.12], [x + 2.9, 0, z + 1.1]);
  kit.tank("steel", 0.55, 1.5, [x - 3.2, 0, z - 2.6]);
  kit.pipe("pipe", 0.12, [[x - 3.2, 1.6, z - 2.6], [x - 3.2, 4.2, z - 2.6], [x - 1.4, 4.2, z - 2.6], [x - 1.4, 3.2, z - 2.6]]);
  kit.box("grey", [1.6, 0.8, 1.4], [x + 1.1, 3.3, z - 2.7]);
}

function washer(kit: Kit, [x, z]: [number, number]) {
  kit.panel("steel", [4, 1.5, 2], [x, 1.2, z], 0.2);
  for (const side of [-1.7, 1.7]) for (const edge of [-0.85, 0.85]) kit.box("steel", [0.2, 1.3, 0.2], [x + side, 0, z + edge]);
  for (const [i, offset] of [-1.5, 0, 1.5].entries()) {
    kit.tank("steel", 0.68, 2.6 + i * 0.35, [x + offset, 0.4, z - 3]);
    for (const leg of [-0.4, 0.4]) kit.box("grey", [0.12, 0.5, 0.9], [x + offset + leg, 0, z - 3]);
    kit.pipe("pipe", 0.1, [[x + offset, 3.2 + i * 0.35, z - 3], [x + offset, 4.4, z - 3], [x + offset, 4.4, z], [x + offset, 2.7, z]]);
  }
  kit.pipe("blue", 0.09, [[x - 2.2, 0.5, z - 2.2], [x + 2.2, 0.5, z - 2.2], [x + 2.2, 0.5, z - 1.2], [x + 2.2, 2, z - 1.2]]);
  kit.tank("white", 0.25, 2.6, [x, 2.7, z]);
}

function cell(kit: Kit, [x, z]: [number, number]) {
  kit.box("steel", [1.5, 0.6, 1.5], [x, 0, z - 2]);
  for (const side of [-2.3, 2.3]) {
    kit.box("glass", [0.05, 1.9, 3], [x + side, 0.15, z - 2.1]);
    for (const edge of [-3.6, -0.7]) kit.box("yellow", [0.1, 2.1, 0.1], [x + side, 0, z + edge]);
  }
  kit.box("glass", [4.6, 1.9, 0.05], [x, 0.15, z - 3.6]);
  for (const side of [-1.5, 1.5]) kit.box("grey", [0.9, 0.9, 0.7], [x + side, 0, z - 1.3]);
  for (const side of [-1.5, 1.5]) kit.box("blue", [0.8, 0.18, 0.6], [x + side, 0.9, z - 1.3]);
}

function inspection(kit: Kit, [x, z]: [number, number]) {
  for (const side of [-1.1, 1.1]) {
    kit.box("white", [0.3, 2.5, 0.3], [x + side, 0, z - 0.9]);
    kit.box("white", [0.3, 2.5, 0.3], [x + side, 0, z + 0.9]);
  }
  kit.panel("white", [2.6, 0.9, 2.2], [x, 2.3, z]);
  kit.box("dark", [0.5, 0.4, 0.5], [x, 1.9, z]);
  kit.box("blue", [2.62, 0.14, 2.22], [x, 2.4, z]);
  kit.panel("white", [1.1, 2, 0.8], [x + 2.6, 0, z - 1.8]);
  kit.box("dark", [0.8, 0.55, 0.05], [x + 2.6, 1.2, z - 1.38]);
  kit.box("dark", [0.7, 0.1, 1.6], [x - 2, 0.8, z + 1.2]);
  kit.box("yellow", [1.3, 0.9, 1], [x - 2, 0, z + 2.4]);
}

function palletiser(kit: Kit, [x, z]: [number, number]) {
  for (const side of [-2.2, 2.2])
    for (const edge of [-2.8, 0.9]) kit.box("yellow", [0.26, 4, 0.26], [x + side, 0, z + edge]);
  for (const side of [-2.2, 2.2]) kit.box("yellow", [0.26, 0.26, 4], [x + side, 3.9, z - 0.95]);
  kit.box("steel", [4.6, 0.2, 0.2], [x, 4.1, z + 0.9]);
  kit.box("wood", [1.7, 0.18, 1.5], [x, 0, z - 2]);
  for (let i = 0; i < 12; i++)
    kit.box("carton", [0.5, 0.44, 0.44], [x - 0.54 + (i % 3) * 0.54, 0.18 + Math.floor(i / 6) * 0.46, z - 2.26 + (Math.floor(i / 3) % 2) * 0.5]);
}

function cabinets(kit: Kit) {
  for (let i = 0; i < 3; i++) {
    const x = -5 + i * 5.2;
    for (let door = 0; door < 2; door++) {
      kit.panel("white", [1, 2.2, 0.7], [x + door * 1.02, 0.1, -1.9], 0.04);
      kit.box("dark", [0.5, 0.3, 0.03], [x + door * 1.02, 1.6, -1.53]);
    }
    kit.box("grey", [2.1, 0.1, 0.75], [x + 0.51, 0, -1.9]);
    kit.pipe("grey", 0.06, [[x + 0.5, 2.3, -1.9], [x + 0.5, 5.4, -1.9], [x + 0.5, 5.4, -5.6]]);
  }
}

function utilities(kit: Kit) {
  for (let i = 0; i < 4; i++) kit.tank(i % 2 ? "white" : "steel", 1.35, 4.2 + (i % 3) * 0.9, [-19 + i * 3.1, 0.3, -13.6]);
  for (let i = 0; i < 3; i++) {
    kit.tank("steel", 0.8, 3, [-5.4 + i * 2, 0.3, -14.2]);
    kit.pipe("pipe", 0.13, [[-5.4 + i * 2, 3.5, -14.2], [-5.4 + i * 2, 5.2, -14.2], [-5.4 + i * 2, 5.2, -11.2]]);
  }
  for (let x = -20; x <= 20; x += 4) {
    for (const z of [-11.6, -10.2]) kit.box("grey", [0.18, 5.8, 0.18], [x, 0, z]);
    kit.box("grey", [0.18, 0.16, 1.7], [x, 5, -10.9]);
    kit.box("grey", [0.18, 0.16, 1.7], [x, 5.8, -10.9]);
  }
  for (let i = 0; i < 6; i++) {
    const material = i === 1 ? "blue" : i === 4 ? "yellow" : "pipe";
    kit.rod(material, 0.1 + (i % 3) * 0.04, [-21, 5.3, -11.55 + i * 0.26], [21, 5.3, -11.55 + i * 0.26]);
    kit.rod("steel", 0.08 + (i % 2) * 0.05, [-21, 6.1, -11.55 + i * 0.26], [21, 6.1, -11.55 + i * 0.26]);
  }
  for (const [x] of [[-8.9], [1.3], [11.5]]) {
    kit.pipe("pipe", 0.12, [[x + 1.6, 5.3, -10.9], [x + 1.6, 5.3, -8], [x + 1.6, 3.2, -8], [x + 1.6, 3.2, -7]]);
    kit.pipe("blue", 0.08, [[x + 2, 5.3, -10.9], [x + 2, 4.6, -10.9], [x + 2, 4.6, -7.6], [x + 2, 2, -7.6], [x + 2, 2, -6.6]]);
  }
  for (let i = 0; i < 4; i++) {
    kit.panel("white", [2.4, 2, 2], [5 + i * 3.4, 0, -14.2]);
    kit.tank("dark", 0.65, 0.18, [5 + i * 3.4, 2, -14.2]);
    kit.box("grey", [2.1, 1.1, 0.05], [5 + i * 3.4, 0.5, -13.18]);
    kit.pipe("pipe", 0.1, [[5.8 + i * 3.4, 2, -14.2], [5.8 + i * 3.4, 5.2, -14.2], [5.8 + i * 3.4, 5.2, -11]]);
  }
}

function duct(kit: Kit, z: number) {
  kit.rod("pipe", 0.42, [-19, 7.4, z], [19, 7.4, z]);
  for (let x = -18; x <= 18; x += 3) kit.rod("steel", 0.46, [x - 0.05, 7.4, z], [x + 0.05, 7.4, z]);
  for (let x = -16; x <= 16; x += 8) kit.box("grey", [0.08, 1.4, 0.08], [x, 5.7, z]);
}

function mezzanine(kit: Kit) {
  kit.box("grey", [5, 0.22, 11], [-19.6, 3.4, -4]);
  for (const x of [-21.6, -17.4]) for (const z of [-9, -4, 1]) kit.box("grey", [0.25, 3.4, 0.25], [x, 0, z]);
  kit.rail([[-17.15, 3.6, -9.4], [-17.15, 3.6, 1.4], [-22, 3.6, 1.4]]);
  kit.panel("white", [3.4, 2.4, 5], [-20.6, 3.6, -6]);
  kit.box("glass", [0.05, 1.3, 4.4], [-18.86, 4.3, -6]);
  for (let i = 0; i < 12; i++) kit.box("steel", [1.2, 0.06, 0.34], [-19, 3.4 - i * 0.29, 1.8 + i * 0.33]);
  kit.rail([[-18.4, 3.4, 1.8], [-18.4, 0, 5.7]]);
  for (let i = 0; i < 3; i++) kit.panel("white", [1.6, 2, 1.1], [-20.6, 0, -8 + i * 3.4]);
}

function storage(kit: Kit) {
  for (let bay = 0; bay < 5; bay++) {
    const z = -7.6 + bay * 2.7;
    for (const x of [18.4, 20]) for (const edge of [-1.25, 1.25]) kit.box("blue", [0.12, 5.4, 0.12], [x, 0, z + edge]);
    for (let level = 0; level < 4; level++) {
      kit.box("yellow", [0.1, 0.14, 2.5], [18.4, level * 1.35 + 0.1, z]);
      kit.box("yellow", [0.1, 0.14, 2.5], [20, level * 1.35 + 0.1, z]);
      for (const side of [-0.6, 0.6]) {
        if ((bay * 5 + level * 3 + (side > 0 ? 1 : 0)) % 6 === 0) continue;
        kit.box("wood", [1.2, 0.1, 0.95], [19.2, level * 1.35 + 0.24, z + side]);
        kit.box((bay + level) % 3 ? "carton" : "white", [1.1, 0.78, 0.88], [19.2, level * 1.35 + 0.34, z + side]);
      }
    }
  }
}

function truck(kit: Kit, x: number, z: number) {
  kit.panel("white", [2.3, 2.4, 5.2], [x, 1, z - 1], 0.06);
  kit.box("blue", [2.32, 0.4, 5.22], [x, 1.35, z - 1]);
  kit.box("dark", [2, 0.3, 7.4], [x, 0.65, z]);
  kit.panel("blue", [2.3, 2.3, 1.8], [x, 0.7, z + 2.75], 0.2);
  kit.box("dark", [2, 0.8, 0.06], [x, 1.95, z + 3.64]);
  kit.box("white", [1.6, 0.25, 0.08], [x, 1, z + 3.66]);
  for (const side of [-1, 1])
    for (const axle of [-2.7, -1.7, 2.7]) kit.rod("dark", 0.5, [x + side * 0.85, 0.5, z + axle], [x + side * 1.15, 0.5, z + axle]);
}

function dock(kit: Kit) {
  for (let i = 0; i < 3; i++) truck(kit, -12.5 + i * 5.2, 13.3);
  for (let i = 0; i < 7; i++) {
    const x = 4 + i * 2.2;
    kit.box("wood", [1.3, 0.16, 1.3], [x, 0, 12.2 + (i % 2) * 2]);
    for (let level = 0; level <= i % 3; level++)
      kit.box(i % 2 ? "carton" : "white", [1.15, 0.7, 1.15], [x, 0.16 + level * 0.72, 12.2 + (i % 2) * 2]);
  }
  kit.panel("yellow", [1, 0.9, 1.7], [-1.2, 0.3, 9.2]);
  kit.box("dark", [0.9, 0.08, 1], [-1.2, 2, 9.1]);
  for (const side of [-0.42, 0.42]) {
    kit.box("dark", [0.07, 1.2, 0.07], [-1.2 + side, 0.9, 8.7]);
    kit.box("dark", [0.1, 2.3, 0.1], [-1.2 + side, 0.1, 10.1]);
    kit.box("steel", [0.12, 0.06, 1.1], [-1.2 + side, 0.12, 10.7]);
  }
  kit.rail([[-21.5, 0, 7.4], [-12.6, 0, 7.4]]);
  kit.rail([[4, 0, 7.4], [16.6, 0, 7.4], [16.6, 0, -8.6]]);
}

function trays(kit: Kit) {
  for (const z of [-DEPTH - 1.6, DEPTH - 2.1]) {
    for (let x = -15; x <= 13; x += 7) {
      kit.box("grey", [0.16, 5.6, 0.16], [x, 0, z]);
      kit.box("grey", [0.14, 0.12, 1.3], [x, 5.5, z]);
    }
    for (const side of [-0.45, 0.45]) kit.box("steel", [29, 0.14, 0.05], [-1, 5.62, z + side]);
    for (let x = -15; x <= 13; x += 0.8) kit.box("steel", [0.06, 0.04, 0.9], [x, 5.62, z]);
    for (const side of [-0.25, 0, 0.25]) kit.rod(side ? "dark" : "blue", 0.06, [-15.4, 5.72, z + side], [13.4, 5.72, z + side]);
  }
}

function skid(kit: Kit, x: number, z: number, turn: number) {
  kit.box("grey", [3.4, 0.2, 2], [x, 0, z]);
  for (const side of [-1.6, 1.6]) for (const edge of [-0.9, 0.9]) kit.box("grey", [0.1, 2.4, 0.1], [x + side, 0.2, z + edge]);
  for (const edge of [-0.9, 0.9]) kit.rod("grey", 0.06, [x - 1.6, 2.6, z + edge], [x + 1.6, 2.6, z + edge]);
  kit.tank(turn % 2 ? "steel" : "white", 0.5, 1.6, [x - 0.95, 0.2, z]);
  kit.rod("blue", 0.3, [x - 0.1, 0.65, z + 0.45], [x + 0.75, 0.65, z + 0.45]);
  kit.rod("grey", 0.2, [x + 0.75, 0.65, z + 0.45], [x + 1.15, 0.65, z + 0.45]);
  kit.panel("white", [0.7, 1.3, 0.35], [x + 1.15, 0.3, z - 0.6], 0.04);
  kit.pipe("pipe", 0.09, [[x - 0.95, 1.9, z], [x - 0.95, 2.4, z], [x + 0.4, 2.4, z], [x + 0.4, 0.9, z + 0.4]]);
  kit.pipe("steel", 0.07, [[x - 0.5, 0.7, z - 0.3], [x + 0.6, 0.7, z - 0.3], [x + 0.6, 1.9, z - 0.3], [x + 1.6, 1.9, z - 0.3]]);
  kit.pipe("yellow", 0.05, [[x - 1.5, 1.4, z + 0.8], [x + 1.5, 1.4, z + 0.8], [x + 1.5, 2.4, z + 0.8]]);
}

function annex(kit: Kit) {
  for (const [i, x] of [-13.8, -4.4, 5.6, 15.4].entries()) skid(kit, x, -8.4, i);
  for (const [i, x] of [-18.6, -14.6].entries()) skid(kit, x, 5.2 - i * 2.8, i + 1);
  for (let i = 0; i < 3; i++) {
    const x = 4.2 + i * 4;
    kit.box("steel", [2.2, 0.1, 0.9], [x, 0.9, 0.5]);
    for (const side of [-1, 1]) kit.box("grey", [0.08, 0.9, 0.8], [x + side, 0, 0.5]);
    kit.box("blue", [0.5, 0.3, 0.4], [x - 0.6, 1, 0.5]);
    kit.box("dark", [0.6, 0.45, 0.05], [x + 0.5, 1.1, 0.4]);
  }
  for (const [x, z] of [[-12, 0.1], [-8.4, 0.3], [14, 9.2]]) {
    kit.panel("white", [1.7, 0.4, 1.1], [x, 0.12, z]);
    kit.box("blue", [1.72, 0.08, 1.12], [x, 0.26, z]);
    kit.box("steel", [1.5, 0.06, 1], [x, 0.54, z]);
    kit.box("carton", [0.8, 0.6, 0.8], [x, 0.6, z]);
  }
  for (let i = 0; i < 4; i++) {
    const x = 5.4 + i * 3.3;
    kit.panel("white", [2.5, 2.1, 1.8], [x, 0, 15.4], 0.06);
    kit.box("dark", [1, 0.6, 0.04], [x - 0.5, 1.1, 16.31]);
    kit.box("grey", [0.7, 1.3, 0.04], [x + 0.7, 0.3, 16.31]);
    kit.tank(i % 2 ? "steel" : "blue", 0.35, 0.7, [x, 2.1, 15.2]);
    kit.pipe("pipe", 0.09, [[x + 0.6, 2.1, 15.2], [x + 0.6, 3.2, 15.2], [x + 3, 3.2, 15.2]]);
  }
}

export function buildFactory() {
  const kit = new Kit();
  floor(kit);
  conveyor(kit, [-ROW, -DEPTH], [ROW, -DEPTH]);
  conveyor(kit, [ROW, -DEPTH], [ROW, DEPTH]);
  conveyor(kit, [ROW, DEPTH], [-ROW, DEPTH]);
  [loader, mill, washer, cell, inspection, palletiser].forEach((build, i) => build(kit, stationAt(i)));
  cabinets(kit);
  utilities(kit);
  duct(kit, -8.8);
  mezzanine(kit);
  storage(kit);
  dock(kit);
  trays(kit);
  annex(kit);
  return kit.build();
}

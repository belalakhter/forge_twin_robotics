import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

type Point = [number, number, number];

const standard = (color: string, roughness = 0.6, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

export const materials = {
  floor: standard("#e6eaed", 0.9),
  slab: standard("#b9c2c9", 0.9),
  lane: standard("#cfd6db", 0.9),
  white: standard("#f3f5f6", 0.45),
  grey: standard("#aeb8bf", 0.55),
  dark: standard("#37434b", 0.6),
  steel: standard("#c3ccd2", 0.28, 0.85),
  pipe: standard("#dde2e6", 0.3, 0.6),
  blue: standard("#1668d9", 0.4),
  yellow: standard("#f2b200", 0.5),
  wood: standard("#c9a26b", 0.85),
  carton: standard("#d8b98c", 0.85),
  glass: new THREE.MeshStandardMaterial({
    color: "#9fc4dc",
    roughness: 0.1,
    metalness: 0.2,
    transparent: true,
    opacity: 0.35,
  }),
};
export type Material = keyof typeof materials;

export class Kit {
  private buckets = new Map<Material, THREE.BufferGeometry[]>();

  private add(material: Material, geometry: THREE.BufferGeometry, position: Point, rotation: Point = [0, 0, 0]) {
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(...position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
      new THREE.Vector3(1, 1, 1),
    );
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    const bucket = this.buckets.get(material) ?? [];
    bucket.push(flat.applyMatrix4(matrix));
    this.buckets.set(material, bucket);
  }

  box(material: Material, size: Point, [x, y, z]: Point, turn = 0) {
    this.add(material, new THREE.BoxGeometry(...size), [x, y + size[1] / 2, z], [0, turn, 0]);
  }

  panel(material: Material, size: Point, [x, y, z]: Point, radius = 0.08) {
    this.add(material, new RoundedBoxGeometry(...size, 2, radius), [x, y + size[1] / 2, z]);
  }

  tank(material: Material, radius: number, height: number, [x, y, z]: Point) {
    this.add(material, new THREE.CylinderGeometry(radius, radius, height, 28), [x, y + height / 2, z]);
    this.add(material, new THREE.SphereGeometry(radius, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.45, 1), [
      x,
      y + height,
      z,
    ]);
  }

  rod(material: Material, radius: number, from: Point, to: Point) {
    const start = new THREE.Vector3(...from);
    const span = new THREE.Vector3(...to).sub(start);
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), span.clone().normalize());
    const middle = start.addScaledVector(span, 0.5);
    const euler = new THREE.Euler().setFromQuaternion(turn);
    const sides = radius < 0.07 ? 6 : 12;
    this.add(material, new THREE.CylinderGeometry(radius, radius, span.length(), sides), middle.toArray(), [
      euler.x,
      euler.y,
      euler.z,
    ]);
  }

  pipe(material: Material, radius: number, points: Point[]) {
    points.slice(1).forEach((point, i) => this.rod(material, radius, points[i], point));
    points.slice(1, -1).forEach((point) => this.add(material, new THREE.SphereGeometry(radius * 1.2, 10, 8), point));
  }

  rail(points: Point[]) {
    points.slice(1).forEach((to, i) => {
      const from = points[i];
      for (const lift of [0.5, 1])
        this.rod("yellow", 0.035, [from[0], from[1] + lift, from[2]], [to[0], to[1] + lift, to[2]]);
      const length = Math.hypot(to[0] - from[0], to[2] - from[2]);
      const steps = Math.max(Math.round(length / 1.4), 1);
      for (let s = 0; s <= steps; s++) {
        const [x, y, z] = from.map((v, axis) => v + ((to[axis] - v) * s) / steps);
        this.rod("yellow", 0.035, [x, y, z], [x, y + 1, z]);
      }
    });
  }

  build() {
    const group = new THREE.Group();
    for (const [material, geometries] of this.buckets) {
      const mesh = new THREE.Mesh(mergeGeometries(geometries), materials[material]);
      mesh.castShadow = material !== "floor" && material !== "glass" && material !== "lane";
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }
}

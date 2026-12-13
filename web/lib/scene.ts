import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import type { Live, Part, State, Station, StationId } from "./api";
import { buildFactory, pathAt, stationAt } from "./building";
import { materials } from "./kit";

const LAMPS: { color: string; states: State[] }[] = [
  { color: "#12a150", states: ["processing", "idle"] },
  { color: "#f2a200", states: ["blocked"] },
  { color: "#e0242c", states: ["faulted"] },
];
const CELL = 3;
const VISION = 4;
const PALLETISER = 5;
const FRAME_MS = 33;

const solid = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  return mesh;
};

function partModel() {
  const group = new THREE.Group();
  const raw = solid(new THREE.BoxGeometry(0.62, 0.42, 0.62), materials.grey, 0, 0.29);
  const machined = solid(new THREE.CylinderGeometry(0.3, 0.34, 0.46, 24), materials.steel, 0, 0.31);
  const cap = solid(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 20), materials.blue, 0, 0.6);
  const reject = solid(new THREE.TorusGeometry(0.42, 0.05, 8, 28).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#e0242c" }), 0, 0.35);
  group.add(solid(new THREE.BoxGeometry(0.84, 0.08, 0.84), materials.yellow, 0, 0.04), raw, machined, cap, reject);
  return { group, raw, machined, cap, reject, target: 0, shown: -1 };
}

function robotModel() {
  const base = new THREE.Group();
  const shoulder = new THREE.Group();
  const elbow = new THREE.Group();
  base.add(solid(new THREE.CylinderGeometry(0.45, 0.55, 0.5, 24), materials.yellow, 0, 0.25), shoulder);
  shoulder.position.y = 0.6;
  shoulder.add(
    solid(new THREE.SphereGeometry(0.38, 20, 14), materials.yellow),
    solid(new THREE.BoxGeometry(0.34, 1.7, 0.34), materials.yellow, 0, 0.85),
    elbow,
  );
  elbow.position.y = 1.7;
  elbow.add(
    solid(new THREE.SphereGeometry(0.28, 18, 12), materials.dark),
    solid(new THREE.BoxGeometry(0.26, 0.26, 1.6), materials.yellow, 0, 0, 0.8),
    solid(new THREE.CylinderGeometry(0.07, 0.1, 0.5, 12), materials.dark, 0, -0.25, 1.6),
  );
  return { base, shoulder, elbow };
}

export class Scene {
  private renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  private labels = new CSS2DRenderer();
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(26, 1, 1, 300);
  private controls: OrbitControls;
  private parts = new Map<number, ReturnType<typeof partModel>>();
  private lamps: THREE.MeshStandardMaterial[][] = [];
  private tags: HTMLElement[] = [];
  private states: State[] = [];
  private robot = robotModel();
  private scanner = solid(
    new THREE.ConeGeometry(0.55, 0.9, 4, 1, true),
    new THREE.MeshBasicMaterial({ color: "#1668d9", transparent: true, opacity: 0.3, side: THREE.DoubleSide }),
  );
  private gripper = new THREE.Group();
  private ring = solid(
    new THREE.RingGeometry(2.9, 3.05, 64).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: "#1668d9" }),
    0,
    0.05,
  );
  private observer: ResizeObserver;
  private frame = 0;
  private last = 0;

  constructor(private host: HTMLElement, stations: Station[], private onSelect: (id: StationId) => void) {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.labels.domElement.className = "labels";
    host.append(this.renderer.domElement, this.labels.domElement);

    this.camera.position.set(46, 41, 57);
    this.controls = new OrbitControls(this.camera, this.labels.domElement);
    this.controls.target.set(0.8, -1.8, 1.2);
    this.controls.enableDamping = true;
    this.controls.minDistance = 18;
    this.controls.maxDistance = 110;
    this.controls.maxPolarAngle = 1.35;
    this.controls.minAzimuthAngle = -0.5;
    this.controls.maxAzimuthAngle = 1.9;

    this.light();
    this.scene.add(buildFactory(), this.ring);
    stations.forEach((station, i) => this.addStation(station, i));
    this.addMachinery();
    this.renderer.shadowMap.needsUpdate = true;

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.frame = requestAnimationFrame(this.animate);
  }

  private light() {
    const generator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = generator.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    const sun = new THREE.DirectionalLight("#ffffff", 2.6);
    sun.position.set(-18, 42, 22);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.04;
    sun.shadow.radius = 4;
    Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 28, bottom: -28, near: 5, far: 100 });
    this.scene.add(sun);
  }

  private addStation(station: Station, index: number) {
    const [x, z] = stationAt(index);
    const pole = new THREE.Group();
    const height = index === 5 ? 4.4 : index === 3 ? 2.2 : 3.5;
    const lamps = LAMPS.map(({ color }, level) => {
      const material = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0, roughness: 0.4 });
      pole.add(solid(new THREE.CylinderGeometry(0.15, 0.15, 0.26, 16), material, 0, level * 0.28));
      return material;
    });
    pole.position.set(x + (index === 1 ? 2.2 : 1.5), height, index === 3 ? z - 3.5 : z - 0.9);
    this.lamps.push(lamps);

    const tag = document.createElement("button");
    tag.className = "tag";
    tag.innerHTML = `<i></i><b>${station.name}</b><span></span>`;
    tag.onclick = () => this.onSelect(station.id);
    this.tags.push(tag);
    const label = new CSS2DObject(tag);
    label.position.set(x, index === 5 ? 6 : 5.2, z);
    this.scene.add(pole, label);
  }

  private addMachinery() {
    const [robotX, robotZ] = stationAt(CELL);
    this.robot.base.position.set(robotX, 0.6, robotZ - 2);
    const [visionX, visionZ] = stationAt(VISION);
    this.scanner.position.set(visionX, 1.45, visionZ);
    const [palletX, palletZ] = stationAt(PALLETISER);
    this.gripper.position.set(palletX, 3.95, palletZ);
    this.gripper.add(
      solid(new THREE.BoxGeometry(4.5, 0.2, 0.3), materials.steel),
      solid(new THREE.BoxGeometry(0.2, 1.5, 0.2), materials.steel, 0, -0.75),
      solid(new THREE.BoxGeometry(0.8, 0.18, 0.7), materials.dark, 0, -1.5),
    );
    this.scene.add(this.robot.base, this.scanner, this.gripper);
  }

  update(live: Live, stations: Station[], selected: StationId) {
    stations.forEach((station, i) => {
      const { state } = live.stations[station.id];
      this.states[i] = state;
      this.lamps[i].forEach((lamp, level) => {
        const lit = LAMPS[level].states.includes(state);
        lamp.color.set(lit ? LAMPS[level].color : "#8b979f");
        lamp.emissiveIntensity = lit ? 1.2 : 0;
      });
      this.tags[i].dataset.state = state;
      this.tags[i].dataset.selected = String(station.id === selected);
      this.tags[i].lastElementChild!.textContent = state;
      if (station.id === selected) {
        const [x, z] = stationAt(i);
        this.ring.position.set(x, 0.05, z);
      }
    });
    this.syncParts(live.parts);
  }

  private syncParts(parts: Part[]) {
    const present = new Set(parts.map((p) => p.serial));
    for (const [serial, model] of this.parts)
      if (!present.has(serial)) {
        this.scene.remove(model.group);
        this.parts.delete(serial);
      }
    for (const part of parts) {
      let model = this.parts.get(part.serial);
      if (!model) {
        model = partModel();
        this.parts.set(part.serial, model);
        this.scene.add(model.group);
      }
      model.target = part.position;
      model.raw.visible = part.position < 6.2;
      model.machined.visible = !model.raw.visible;
      model.cap.visible = part.position > 14.2;
      model.reject.visible = part.ok === false;
    }
  }

  private resize() {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (!width || !height) return;
    this.renderer.setSize(width, height);
    this.labels.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.fov = width / height < 1.5 ? 26 * Math.min(1.5 / (width / height), 2) : 26;
    this.camera.updateProjectionMatrix();
  }

  private animate = (time: number) => {
    this.frame = requestAnimationFrame(this.animate);
    if (time - this.last < FRAME_MS) return;
    const dt = Math.min((time - this.last) / 1000, 0.1);
    this.last = time;

    for (const model of this.parts.values()) {
      model.shown = model.shown < 0 ? model.target : THREE.MathUtils.damp(model.shown, model.target, 8, dt);
      const [x, z] = pathAt(model.shown);
      model.group.position.set(x, 0.99, z);
    }
    const t = time / 1000;
    const working = (i: number) => this.states[i] === "processing";
    const { base, shoulder, elbow } = this.robot;
    const swing = working(CELL) ? Math.sin(t * 1.6) : 0;
    base.rotation.y = THREE.MathUtils.damp(base.rotation.y, swing * 0.8, 5, dt);
    shoulder.rotation.x = THREE.MathUtils.damp(shoulder.rotation.x, working(CELL) ? 0.35 + Math.sin(t * 3.2) * 0.2 : -0.25, 5, dt);
    elbow.rotation.x = THREE.MathUtils.damp(elbow.rotation.x, working(CELL) ? 0.15 - Math.sin(t * 3.2) * 0.2 : 0.3, 5, dt);
    this.scanner.visible = working(VISION);
    this.scanner.rotation.y = t * 2;
    const [, palletZ] = stationAt(PALLETISER);
    const reach = working(PALLETISER) ? (1 - Math.cos(t * 1.57)) * 1.0 : 0;
    this.gripper.position.z = THREE.MathUtils.damp(this.gripper.position.z, palletZ - reach, 6, dt);

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.labels.render(this.scene, this.camera);
  };

  dispose() {
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
    this.host.replaceChildren();
  }
}

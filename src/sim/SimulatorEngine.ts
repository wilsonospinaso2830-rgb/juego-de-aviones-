import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildAircraftRig, drawCockpitInstruments, drawHolographicHud } from './aircraftBuilder';
import { AIRCRAFT_SPECS, SURFACE_SITES } from './aircraftSpecs';
import { FlightAudioEngine } from './audio';
import { CANYON_WAYPOINTS, CARRIER_CIRCUIT_POINT, MISSIONS_BY_ID } from './missions';
import { createSoftRadialTexture } from './textures';
import type {
  AircraftId,
  AircraftRig,
  AppPhase,
  CameraMode,
  EngineStartupPhase,
  FlightHudData,
  IlsIndicator,
  InstructorState,
  MissionHudStatus,
  MissionId,
  RadarContact,
  TargetProjection,
  TouchInputState,
  WeatherMode,
} from './types';
import { buildHangarStage, buildWorld, querySurfaceHeight, type HangarData, type WorldData } from './worldBuilder';

// Module-level reusable math scratch objects (zero per-frame GC)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

interface TargetEntity {
  id: string;
  name: string;
  kind: 'air' | 'sea';
  mesh: THREE.Group;
  position: THREE.Vector3;
  center: THREE.Vector3;
  orbitRadius: number;
  orbitSpeed: number;
  orbitAngle: number;
  altitude: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  smokeTimer: number;
  hitRadius: number;
  aiState: 'patrol' | 'evade' | 'break';
  evadeTimer: number;
  evadeDir: number;
  prevPos: THREE.Vector3;
  velocity: THREE.Vector3;
}

interface NeutralTraffic {
  id: string;
  label: string;
  mesh: THREE.Group;
  route: THREE.Vector3[];
  wpIndex: number;
  speed: number;
  position: THREE.Vector3;
  yaw: number;
  strobe: THREE.Mesh;
}

interface Tracer {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  damage: number;
}

interface Missile {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  targetId: string | null;
  speed: number;
  turnRate: number;
  life: number;
  smokeTimer: number;
  prevLos: THREE.Vector3 | null;
}

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
}

interface ShockRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

export class SimulatorEngine {
  private container: HTMLElement;
  private onHudUpdate: (data: FlightHudData) => void;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private audio = new FlightAudioEngine();
  private isSoftwareGl: boolean;
  private anisotropy: number;

  private world: WorldData;
  private hangar: HangarData;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private envTexture: THREE.Texture;

  private phase: AppPhase = 'hangar';
  private selectedId: AircraftId = 'f16c';
  private rig: AircraftRig | null = null;
  private cameraMode: CameraMode = 'chase';

  // Hangar & Flight orbit camera state
  private hangarYaw = 0.62;
  private hangarPitch = 0.24;
  private hangarDist = 18;
  private orbitYaw = 0.55;
  private orbitPitch = 0.24;
  private orbitDist = 24;
  private dragging = false;
  private dragMoved = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private dragPointerId: number | null = null;

  // War Thunder-style Mouse Aim & Virtual Instructor state
  private instructorEnabled = true;
  private instructorState: InstructorState = 'active';
  private aimYaw = 0; // world heading of aim vector (rad, 0 = -Z)
  private aimPitch = 0; // world elevation of aim vector (rad)
  private aimSmoothPitch = 0;
  private aimSmoothRoll = 0;
  private aimSmoothYaw = 0;
  private rightMouseDown = false;
  private freeLookToggled = false;
  private freeLookYaw = 0;
  private freeLookPitch = 0;
  private hasLastAimPointer = false;
  private lastAimClientX = 0;
  private lastAimClientY = 0;
  private wasManualOverride = false;
  private touchAimDragging = false;
  private touchAimPointerId: number | null = null;
  private touchMode: 'joy' | 'aim' = 'joy';
  private aimConeTarget = false;
  private mouseNdcX = 0;
  private mouseNdcY = 0;
  private hasMouseCursorAim = false;

  // Aircraft physics state
  private pos = new THREE.Vector3();
  private pitch = 0; // rad (+ up)
  private yaw = 0; // rad (0 = -Z north)
  private roll = 0; // rad (+ left wing down / bank right is negative)
  private pitchVel = 0; // rad/s separated angular inertia
  private rollVel = 0; // rad/s
  private yawVel = 0; // rad/s
  private speed = 0; // m/s
  private throttle = 0; // 0..1
  private vertSpeed = 0; // m/s
  private gForce = 1;
  private aoaDeg = 0;
  private isStalling = false;
  private onGround = true;
  private groundSiteName = '';
  private gearDown = true;
  private gearTransition = 1; // 1 = extended, 0 = retracted
  private flapsLevel: 0 | 1 | 2 = 0;
  private flapsTransition = 0; // 0..1
  private engineState: EngineStartupPhase = 'off';
  private engineRpm = 0; // 0..1 (0 = stopped, 0.28..1 = running idle to max)
  private startupTimer = 0;
  private parkingBrake = true;
  private suspensionOffset = 0;
  private suspensionVel = 0;
  private hp = 100;
  private crashed = false;
  private crashReason = '';
  private wasSupersonic = false;
  private sonicConeTimer = 0;

  // Mission state & 3D checkpoint gates
  private activeMissionId: MissionId = 'free';
  private missionProgress = 0;
  private missionTotal = 1;
  private missionCompleted = false;
  private missionTookOff = false;
  private missionCarrierLoopDone = false;
  private missionVisitedSites = new Set<string>();
  private missionGroup = new THREE.Group();
  private missionGateMeshes: THREE.Mesh[] = [];

  // Weather, fuel, ground spoilers, tailhook & neutral traffic
  private weather: WeatherMode = 'day';
  private fuel = 100; // 0..100%
  private spoilersTransition = 0;
  private spoilersActive = false;
  private tailhookDown = false;
  private tailhookTransition = 0;
  private arrestedWire = false;
  private turbulenceTime = 0;
  private neutralTraffic: NeutralTraffic[] = [];

  // Smoothed camera tracking
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private shakeIntensity = 0;
  private cockpitDrawTimer = 0;

  // Combat & VFX
  private targets: TargetEntity[] = [];
  private tracers: Tracer[] = [];
  private missiles: Missile[] = [];
  private particles: Particle[] = [];
  private shockRings: ShockRing[] = [];
  private vaporCone: THREE.Mesh;
  private wingTrails: { line: THREE.Line; positions: Float32Array; history: THREE.Vector3[]; mat: THREE.LineBasicMaterial }[] = [];
  private smokeTex: THREE.CanvasTexture;
  private fireTex: THREE.CanvasTexture;
  private cannonAmmo = 0;
  private missileAmmo = 0;
  private cannonCooldown = 0;
  private missileCooldown = 0;
  private gunHeat = 0;
  private gunOverheated = false;
  private lockedTargetId: string | null = null;
  private lockProgress = 0;
  private score = 0;
  private kills = 0;
  private playerSmokeTimer = 0;

  // Input flags
  private keys = new Set<string>();
  private touchInput: TouchInputState = {
    active: false,
    pitch: 0,
    roll: 0,
    throttle: null,
    firing: false,
  };

  // Loop
  private frameId = 0;
  private lastTime = 0;
  private hudEmitTimer = 0;
  private disposed = false;

  // Shared geometries/materials for VFX
  private particleGeo = new THREE.PlaneGeometry(1, 1);
  private tracerGeo = new THREE.BoxGeometry(0.14, 0.14, 6.2);
  private tracerMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
  private missileBodyGeo = new THREE.CylinderGeometry(0.14, 0.14, 3.0, 8);
  private missileBodyMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35, metalness: 0.3 });

  constructor(container: HTMLElement, onHudUpdate: (data: FlightHudData) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;

    // Detect software WebGL strictly for rendering cost (never alters scene contents)
    this.isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    container.appendChild(this.renderer.domElement);
    this.anisotropy = this.renderer.capabilities.getMaxAnisotropy();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#202a38');
    this.scene.fog = new THREE.FogExp2('#b4d2e8', 0.00014);

    // Rich procedural studio+sky environment map via PMREMGenerator for glossy paint, glass & chrome reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    envScene.add(new RoomEnvironment());
    // Add bright overhead softboxes & sky-blue horizon strips to enrich fuselage/canopy reflections
    const skyPanelMat = new THREE.MeshBasicMaterial({ color: 0xbfe2ff });
    const keyPanelMat = new THREE.MeshBasicMaterial({ color: 0xfff8eb });
    const floorBounceMat = new THREE.MeshBasicMaterial({ color: 0x5c6672 });
    const topBox = new THREE.Mesh(new THREE.PlaneGeometry(18, 6), keyPanelMat);
    topBox.position.set(0, 10, 0);
    topBox.rotation.x = Math.PI / 2;
    const skyStripL = new THREE.Mesh(new THREE.PlaneGeometry(20, 8), skyPanelMat);
    skyStripL.position.set(-12, 4, 0);
    skyStripL.rotation.y = Math.PI / 2;
    const skyStripR = skyStripL.clone();
    skyStripR.position.x = 12;
    skyStripR.rotation.y = -Math.PI / 2;
    const bounceBox = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), floorBounceMat);
    bounceBox.position.set(0, -4, 0);
    bounceBox.rotation.x = -Math.PI / 2;
    envScene.add(topBox, skyStripL, skyStripR, bounceBox);
    this.envTexture = pmrem.fromScene(envScene, 0.03).texture;
    this.scene.environment = this.envTexture;
    // Dispose temporary envScene helper meshes/materials
    envScene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => m.dispose());
      }
    });
    pmrem.dispose();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(60, w / h, 0.25, 32000);

    // Lighting rig for outdoor flight (warm sun + cool sky/ground fill)
    this.sunLight = new THREE.DirectionalLight(0xfff4df, 2.35);
    this.sunLight.position.set(1600, 1800, -1600);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.left = -90;
    this.sunLight.shadow.camera.right = 90;
    this.sunLight.shadow.camera.top = 90;
    this.sunLight.shadow.camera.bottom = -90;
    this.sunLight.shadow.camera.near = 200;
    this.sunLight.shadow.camera.far = 4800;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.04;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0xaad4f5, 0x4b5c49, 0.95);
    this.scene.add(this.hemiLight);

    // Particle textures
    this.smokeTex = createSoftRadialTexture('rgba(235,240,248,0.65)', 'rgba(180,192,205,0)');
    this.fireTex = createSoftRadialTexture('rgba(255,235,140,0.95)', 'rgba(239,68,68,0)');

    // Build World & Hangar Stage
    this.world = buildWorld(this.anisotropy);
    this.hangar = buildHangarStage(this.anisotropy);
    this.world.group.add(this.missionGroup);
    this.scene.add(this.world.group);
    this.scene.add(this.hangar.group);

    // Transonic Mach 1 vapor cone attached to active aircraft
    const vcGeo = new THREE.ConeGeometry(1, 1, 24, 1, true);
    vcGeo.rotateX(-Math.PI / 2);
    const vcMat = new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.vaporCone = new THREE.Mesh(vcGeo, vcMat);
    this.vaporCone.visible = false;
    this.scene.add(this.vaporCone);

    // Wingtip contrail ribbons (2)
    for (let i = 0; i < 2; i++) {
      const len = 36;
      const positions = new Float32Array(len * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.LineBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0 });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      this.scene.add(line);
      this.wingTrails.push({
        line,
        positions,
        history: Array.from({ length: len }, () => new THREE.Vector3()),
        mat,
      });
    }

    this.missileBodyGeo.rotateX(Math.PI / 2);
    this.spawnTargets();
    this.spawnNeutralTraffic();

    // Load default aircraft into Hangar
    this.selectAircraft('f16c');
    this.enterHangar();

    if (!this.isSoftwareGl) {
      try {
        this.renderer.compile(this.scene, this.camera);
      } catch {
        // safe ignore
      }
    }

    this.bindEvents();
    this.lastTime = performance.now();
    this.loop();
  }

  private spawnTargets() {
    const airMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.42, metalness: 0.45 });
    const airAccent = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4, metalness: 0.2 });
    const seaHullMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.72, metalness: 0.35 });
    const seaDeckMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.65, metalness: 0.2 });

    const airDefs = [
      { id: 'drone-1', name: 'Dron Alfa', x: 600, z: -900, r: 900, alt: 460, speed: 0.14 },
      { id: 'drone-2', name: 'Dron Bravo', x: -800, z: -1500, r: 1050, alt: 620, speed: -0.12 },
      { id: 'drone-3', name: 'Dron Charlie', x: 1800, z: 600, r: 850, alt: 520, speed: 0.16 },
      { id: 'drone-4', name: 'Dron Delta', x: -1600, z: 300, r: 950, alt: 740, speed: -0.13 },
      { id: 'drone-5', name: 'Dron Echo', x: 400, z: 1200, r: 1100, alt: 880, speed: 0.11 },
    ];

    for (const d of airDefs) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.ConeGeometry(1.8, 12, 10), airMat);
      body.rotation.x = -Math.PI / 2;
      g.add(body);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(15, 0.55, 3.2), airAccent);
      g.add(wing);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.4, 2.8), airMat);
      tail.position.set(0, 1.5, 4.6);
      g.add(tail);
      const marker = new THREE.Mesh(
        new THREE.SphereGeometry(0.9, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xf97316 }),
      );
      marker.position.set(0, 0, 6.2);
      g.add(marker);

      this.world.group.add(g);
      this.targets.push({
        id: d.id,
        name: d.name,
        kind: 'air',
        mesh: g,
        position: new THREE.Vector3(d.x + d.r, d.alt, d.z),
        center: new THREE.Vector3(d.x, d.alt, d.z),
        orbitRadius: d.r,
        orbitSpeed: d.speed,
        orbitAngle: Math.random() * Math.PI * 2,
        altitude: d.alt,
        hp: 100,
        maxHp: 100,
        alive: true,
        respawnTimer: 0,
        smokeTimer: 0,
        hitRadius: 16,
        aiState: 'patrol',
        evadeTimer: 0,
        evadeDir: 1,
        prevPos: new THREE.Vector3(d.x + d.r, d.alt, d.z),
        velocity: new THREE.Vector3(),
      });
    }

    // Naval target barges anchored in clear ocean
    const seaDefs = [
      { id: 'barge-1', name: 'Barcaza Naval 01', x: -720, z: 320 },
      { id: 'barge-2', name: 'Barcaza Naval 02', x: 750, z: -260 },
      { id: 'barge-3', name: 'Barcaza Naval 03', x: -1200, z: -1850 },
    ];
    for (const s of seaDefs) {
      const g = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(16, 6, 48), seaHullMat);
      hull.position.y = 3;
      g.add(hull);
      const top = new THREE.Mesh(new THREE.BoxGeometry(12, 2.5, 22), seaDeckMat);
      top.position.y = 7;
      g.add(top);
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(1.4, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xef4444 }),
      );
      beacon.position.y = 12;
      g.add(beacon);

      g.position.set(s.x, 0, s.z);
      this.world.group.add(g);
      this.targets.push({
        id: s.id,
        name: s.name,
        kind: 'sea',
        mesh: g,
        position: new THREE.Vector3(s.x, 4, s.z),
        center: new THREE.Vector3(s.x, 4, s.z),
        orbitRadius: 0,
        orbitSpeed: 0,
        orbitAngle: 0,
        altitude: 4,
        hp: 150,
        maxHp: 150,
        alive: true,
        respawnTimer: 0,
        smokeTimer: 0,
        hitRadius: 26,
        aiState: 'patrol',
        evadeTimer: 0,
        evadeDir: 1,
        prevPos: new THREE.Vector3(s.x, 4, s.z),
        velocity: new THREE.Vector3(),
      });
    }
  }

  private spawnNeutralTraffic() {
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35, metalness: 0.12 });
    const blueMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.42, metalness: 0.2 });
    const redCivilMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.48, metalness: 0.1 });

    const routes: { id: string; label: string; isJet: boolean; speed: number; pts: [number, number, number][] }[] = [
      {
        id: 'civ-1',
        label: 'AeroSur 402',
        isJet: true,
        speed: 145,
        pts: [
          [-2600, 1080, 1800],
          [400, 1180, 1200],
          [2400, 1260, -1400],
          [-400, 1150, -2600],
        ],
      },
      {
        id: 'civ-2',
        label: 'Pacífico 718',
        isJet: true,
        speed: 138,
        pts: [
          [2800, 960, 1900],
          [200, 1050, 2600],
          [-2900, 980, -300],
          [-1200, 1020, -2200],
        ],
      },
      {
        id: 'civ-3',
        label: 'Cessna N842AV',
        isJet: false,
        speed: 62,
        pts: [
          [-1600, 420, 1750],
          [-400, 460, 600],
          [-1500, 440, -600],
          [-2850, 410, 120],
        ],
      },
    ];

    for (const r of routes) {
      const g = new THREE.Group();
      const s = r.isJet ? 1.55 : 0.9;
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1 * s, 1.0 * s, 14 * s, 10),
        whiteMat,
      );
      body.rotation.x = Math.PI / 2;
      g.add(body);
      const wing = new THREE.Mesh(
        new THREE.BoxGeometry(16 * s, 0.45 * s, 2.6 * s),
        r.isJet ? blueMat : whiteMat,
      );
      wing.position.y = r.isJet ? -0.4 * s : 0.7 * s;
      g.add(wing);
      const fin = new THREE.Mesh(
        new THREE.BoxGeometry(0.4 * s, 3.2 * s, 2.4 * s),
        r.isJet ? blueMat : redCivilMat,
      );
      fin.position.set(0, 1.6 * s, 5.4 * s);
      g.add(fin);
      const strobe = new THREE.Mesh(
        new THREE.SphereGeometry(0.75 * s, 6, 6),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
      );
      strobe.position.set(0, 3.2 * s, 5.4 * s);
      g.add(strobe);

      const route = r.pts.map(([x, y, z]) => new THREE.Vector3(x, y, z));
      g.position.copy(route[0]);
      this.world.group.add(g);
      this.neutralTraffic.push({
        id: r.id,
        label: r.label,
        mesh: g,
        route,
        wpIndex: 1,
        speed: r.speed,
        position: route[0].clone(),
        yaw: 0,
        strobe,
      });
    }
  }

  public selectAircraft(id: AircraftId) {
    this.selectedId = id;
    if (this.rig) {
      this.rig.root.parent?.remove(this.rig.root);
      this.rig.dispose();
      this.rig = null;
    }
    this.rig = buildAircraftRig(id, this.anisotropy);
    this.audio.setAircraftSound(this.rig.spec.soundType);

    if (this.phase === 'hangar') {
      this.placeInHangar();
    } else {
      this.spawnAtAssignedSite();
    }
    this.emitHud();
  }

  private placeInHangar() {
    if (!this.rig) return;
    this.hangar.turntable.add(this.rig.root);
    this.rig.root.position.set(0, -this.rig.spec.wheelContactY, 0);
    this.rig.root.rotation.set(0, 0, 0);
    this.rig.controls.cockpitGroup.visible = false;
    this.rig.controls.gearGroups.forEach((g) => {
      g.rotation.x = 0;
      g.visible = true;
    });
    this.rig.controls.afterburners.forEach((ab) => {
      ab.visible = false;
    });
    this.hangarDist = this.rig.spec.hangarDistance;
    const s = Math.max(10, this.rig.spec.wingspan * 1.12);
    this.hangar.contactShadow.scale.set(s / 13, (this.rig.spec.length * 1.05) / 13, 1);

    // Position crisp per-wheel contact shadow decals directly under each gear strut
    const gear = this.rig.controls.gearGroups;
    const fixedCessnaSpots: [number, number][] = [
      [0, -2.15],
      [-1.12, 0.35],
      [1.12, 0.35],
    ];
    this.hangar.wheelShadows.forEach((ws, idx) => {
      const g = gear[idx];
      if (g) {
        ws.visible = true;
        ws.position.set(g.position.x, 0.032, g.position.z);
        const wScale =
          this.rig!.spec.id === 'b777'
            ? (idx === 0 ? 2.6 : 4.2)
            : this.rig!.spec.id === 'b737'
              ? (idx === 0 ? 2.2 : 3.2)
              : this.rig!.spec.id === 'c130'
                ? (idx === 0 ? 2.0 : 2.9)
                : 1.5;
        ws.scale.set(wScale, wScale, 1);
      } else if (this.rig!.spec.id === 'cessna' && fixedCessnaSpots[idx]) {
        ws.visible = true;
        ws.position.set(fixedCessnaSpots[idx][0], 0.032, fixedCessnaSpots[idx][1]);
        ws.scale.set(1.25, 1.25, 1);
      } else {
        ws.visible = false;
      }
    });
  }

  public enterHangar() {
    this.phase = 'hangar';
    this.cameraMode = 'chase';
    this.crashed = false;
    this.crashReason = '';
    this.hangar.group.visible = true;
    this.world.group.visible = false;
    this.sunLight.visible = false;
    this.hemiLight.visible = false;
    this.scene.background = new THREE.Color('#b6d4ee');
    this.scene.fog = new THREE.FogExp2('#c2dcf2', 0.0014);
    this.vaporCone.visible = false;
    this.wingTrails.forEach((t) => (t.mat.opacity = 0));
    this.clearProjectiles();
    this.placeInHangar();
    this.audio.update(0.016, false, 0, 0, 0, 'none', false);
    this.emitHud();
  }

  public startFlight() {
    this.audio.unlock();
    this.phase = 'flight';
    this.cameraMode = 'chase';
    this.hangar.group.visible = false;
    this.world.group.visible = true;
    this.sunLight.visible = true;
    this.hemiLight.visible = true;
    this.applyWeatherLighting();
    this.spawnAtAssignedSite();
    this.emitHud();
  }

  public setWeather(mode: WeatherMode) {
    this.weather = mode;
    if (this.phase === 'flight') {
      this.applyWeatherLighting();
    }
    this.emitHud();
  }

  private applyWeatherLighting() {
    const sky = this.world.skyUniforms;
    if (this.weather === 'sunset') {
      sky.uZenith.value.set('#2c3c6e');
      sky.uHorizon.value.set('#f59a5b');
      sky.uGround.value.set('#5a3d3b');
      sky.uSunColor.value.set('#ffbc73');
      sky.uStars.value = 0.08;
      this.world.sunDir.set(-0.72, 0.16, -0.68).normalize();
      this.scene.background = new THREE.Color('#c97d56');
      this.scene.fog = new THREE.FogExp2('#d9936a', 0.00014);
      this.sunLight.color.set('#ffc184');
      this.sunLight.intensity = 2.05;
      this.hemiLight.color.set('#ffd4aa');
      this.hemiLight.groundColor.set('#3d2c36');
      this.hemiLight.intensity = 0.78;
      this.world.cloudMat.color.set('#ffdcc0');
      this.world.cloudMat.opacity = 0.8;
      this.world.oceanMat.color.set('#0e3c5f');
      this.world.terminalGlass.emissiveIntensity = 0.95;
      this.renderer.toneMappingExposure = 1.05;
      if (this.rig?.controls.cockpitLight) this.rig.controls.cockpitLight.intensity = 0.65;
    } else if (this.weather === 'night') {
      sky.uZenith.value.set('#040914');
      sky.uHorizon.value.set('#10203a');
      sky.uGround.value.set('#050a14');
      sky.uSunColor.value.set('#000000');
      sky.uStars.value = 1.0;
      this.world.sunDir.set(0.35, 0.55, -0.75).normalize();
      this.scene.background = new THREE.Color('#081326');
      this.scene.fog = new THREE.FogExp2('#0e1c36', 0.00016);
      this.sunLight.color.set('#8ab4f8');
      this.sunLight.intensity = 0.52;
      this.hemiLight.color.set('#3b5984');
      this.hemiLight.groundColor.set('#0f172a');
      this.hemiLight.intensity = 0.42;
      this.world.cloudMat.color.set('#283a55');
      this.world.cloudMat.opacity = 0.52;
      this.world.oceanMat.color.set('#041b30');
      this.world.terminalGlass.emissiveIntensity = 1.75;
      this.renderer.toneMappingExposure = 1.24;
      if (this.rig?.controls.cockpitLight) this.rig.controls.cockpitLight.intensity = 1.9;
    } else if (this.weather === 'overcast') {
      sky.uZenith.value.set('#536579');
      sky.uHorizon.value.set('#96a8b8');
      sky.uGround.value.set('#46525c');
      sky.uSunColor.value.set('#d4dce2');
      sky.uStars.value = 0.0;
      this.world.sunDir.set(0.25, 0.85, -0.45).normalize();
      this.scene.background = new THREE.Color('#8e9fae');
      this.scene.fog = new THREE.FogExp2('#96a7b5', 0.00028);
      this.sunLight.color.set('#dce6f0');
      this.sunLight.intensity = 1.15;
      this.hemiLight.color.set('#b8c6d4');
      this.hemiLight.groundColor.set('#4b5359');
      this.hemiLight.intensity = 1.05;
      this.world.cloudMat.color.set('#cbd5e1');
      this.world.cloudMat.opacity = 0.92;
      this.world.oceanMat.color.set('#184159');
      this.world.terminalGlass.emissiveIntensity = 0.72;
      this.renderer.toneMappingExposure = 1.02;
      if (this.rig?.controls.cockpitLight) this.rig.controls.cockpitLight.intensity = 0.55;
    } else {
      // Clear daylight
      sky.uZenith.value.set('#255c99');
      sky.uHorizon.value.set('#b8d5eb');
      sky.uGround.value.set('#476b87');
      sky.uSunColor.value.set('#fff2d4');
      sky.uStars.value = 0.0;
      this.world.sunDir.set(0.55, 0.58, -0.6).normalize();
      this.scene.background = new THREE.Color('#a4cae6');
      this.scene.fog = new THREE.FogExp2('#b8d5eb', 0.00011);
      this.sunLight.color.set('#fff4df');
      this.sunLight.intensity = 2.35;
      this.hemiLight.color.set('#aad4f5');
      this.hemiLight.groundColor.set('#4b5c49');
      this.hemiLight.intensity = 0.95;
      this.world.cloudMat.color.set('#f8fafc');
      this.world.cloudMat.opacity = 0.78;
      this.world.oceanMat.color.set('#0b4b75');
      this.world.terminalGlass.emissiveIntensity = 0.45;
      this.renderer.toneMappingExposure = 1.08;
      if (this.rig?.controls.cockpitLight) this.rig.controls.cockpitLight.intensity = 0.25;
    }
    sky.uSunDir.value.copy(this.world.sunDir);
  }

  /** Spawns aircraft COMPLETELY STOPPED (0 kt, 0% throttle) with gear extended flush on deck/runway */
  public spawnAtAssignedSite() {
    if (!this.rig) return;
    const spec = this.rig.spec;
    const site = SURFACE_SITES[spec.spawnSite];

    this.scene.add(this.rig.root);
    // Start back toward the approach end facing down the runway/deck along site.heading
    const backX = Math.sin(site.heading) * site.spawnOffsetBack;
    const backZ = Math.cos(site.heading) * site.spawnOffsetBack;
    this.pos.set(site.x + backX, site.y - spec.wheelContactY, site.z + backZ);
    this.yaw = site.heading;
    this.pitch = 0;
    this.roll = 0;
    this.pitchVel = 0;
    this.rollVel = 0;
    this.yawVel = 0;
    this.speed = 0; // STOPPED
    this.throttle = 0; // 0% THR
    this.vertSpeed = 0;
    this.gForce = 1;
    this.aoaDeg = 0;
    this.isStalling = false;
    this.onGround = true;
    this.groundSiteName = site.name;
    this.gearDown = true;
    this.gearTransition = 1;
    this.flapsLevel = 0;
    this.flapsTransition = 0;
    // Cold-start on runway: 0 kt, 0% throttle, engine OFF, parking brake ENGAGED
    this.engineState = 'off';
    this.engineRpm = 0;
    this.startupTimer = 0;
    this.parkingBrake = true;
    this.fuel = 100;
    this.spoilersTransition = 0;
    this.spoilersActive = false;
    this.tailhookDown = false;
    this.tailhookTransition = 0;
    this.arrestedWire = false;
    this.suspensionOffset = 0;
    this.suspensionVel = 0;
    this.hp = spec.maxHp;
    this.crashed = false;
    this.crashReason = '';
    this.wasSupersonic = false;
    this.sonicConeTimer = 0;
    this.shakeIntensity = 0;
    this.cannonAmmo = spec.cannonAmmo;
    this.missileAmmo = spec.missileAmmo;
    this.gunHeat = 0;
    this.gunOverheated = false;
    this.lockedTargetId = null;
    this.lockProgress = 0;
    this.orbitYaw = 0.55;
    this.orbitPitch = 0.24;
    this.orbitDist = spec.chaseDistance * 1.15;
    // Reset Mouse Aim & Instructor cleanly to runway heading
    this.aimYaw = site.heading;
    this.aimPitch = 0;
    this.aimSmoothPitch = 0;
    this.aimSmoothRoll = 0;
    this.aimSmoothYaw = 0;
    this.mouseNdcX = 0;
    this.mouseNdcY = 0;
    this.hasMouseCursorAim = false;
    this.freeLookYaw = 0;
    this.freeLookPitch = 0;
    this.freeLookToggled = false;
    this.rightMouseDown = false;
    this.hasLastAimPointer = false;
    this.wasManualOverride = false;
    this.instructorState = this.instructorEnabled ? 'active' : 'off';
    this.aimConeTarget = false;
    this.resetMissionProgress();
    this.clearProjectiles();

    this.rig.controls.cockpitGroup.visible = false;
    this.rig.controls.gearGroups.forEach((g) => {
      g.rotation.x = 0;
      g.visible = true;
    });
    this.rig.controls.gearDoors.forEach((d) => {
      d.rotation.z = 0;
    });
    if (this.rig.controls.propDisc) {
      (this.rig.controls.propDisc.material as THREE.MeshBasicMaterial).opacity = 0;
    }
    if (this.rig.controls.extraPropDiscs) {
      for (const disc of this.rig.controls.extraPropDiscs) {
        (disc.material as THREE.MeshBasicMaterial).opacity = 0;
      }
    }
    this.rig.controls.afterburners.forEach((ab) => {
      ab.visible = false;
    });
    this.applyAircraftTransform();

    // Reset wingtip contrails to spawn point
    this.resetWingTrails();

    // Snap camera behind aircraft cleanly on spawn
    _euler.set(this.pitch, this.yaw, this.roll, 'YXZ');
    _quat.setFromEuler(_euler);
    _forward.set(0, 0, -1).applyQuaternion(_quat);
    this.camPos
      .copy(this.pos)
      .addScaledVector(_forward, -spec.chaseDistance)
      .add(_v1.set(0, spec.chaseHeight, 0));
    this.camLook.copy(this.pos).addScaledVector(_forward, 25);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  public toggleCameraMode() {
    if (this.phase !== 'flight') return;
    if (this.cameraMode === 'chase') this.cameraMode = 'cockpit';
    else if (this.cameraMode === 'cockpit') {
      this.cameraMode = 'orbit';
      if (this.rig) this.orbitDist = this.rig.spec.chaseDistance * 1.15;
    } else this.cameraMode = 'chase';

    if (this.rig) {
      this.rig.controls.cockpitGroup.visible = this.cameraMode === 'cockpit';
    }
    this.emitHud();
  }

  public toggleGear() {
    if (!this.rig || !this.rig.spec.retractableGear || this.phase !== 'flight') return;
    if (this.onGround && this.gearDown) return; // safety lock on runway
    this.gearDown = !this.gearDown;
    this.audio.unlock();
    this.audio.playGearToggle();
    this.emitHud();
  }

  public toggleFlaps() {
    if (!this.rig || this.phase !== 'flight') return;
    this.flapsLevel = ((this.flapsLevel + 1) % 3) as 0 | 1 | 2;
    this.audio.unlock();
    this.audio.playGearToggle();
    this.emitHud();
  }

  public toggleTailhook() {
    if (!this.rig || !this.rig.controls.tailhook || this.phase !== 'flight') return;
    this.tailhookDown = !this.tailhookDown;
    this.audio.unlock();
    this.audio.playGearToggle();
    this.emitHud();
  }

  public startEngineSequence() {
    if (!this.rig || this.phase !== 'flight' || this.engineState !== 'off' || this.crashed) return;
    this.audio.unlock();
    this.engineState = 'starting';
    this.startupTimer = 2.8;
    this.audio.playStartupSequence(this.rig.spec.soundType);
    this.emitHud();
  }

  public quickStartEngine() {
    if (!this.rig || this.phase !== 'flight' || this.crashed) return;
    this.audio.unlock();
    this.engineState = 'running';
    this.engineRpm = Math.max(0.28, this.engineRpm);
    this.startupTimer = 0;
    this.parkingBrake = false;
    this.emitHud();
  }

  public toggleParkingBrake() {
    if (!this.rig || this.phase !== 'flight' || !this.onGround) return;
    this.audio.unlock();
    this.parkingBrake = !this.parkingBrake;
    this.audio.playGearToggle();
    this.emitHud();
  }

  public startMission(id: MissionId, autoSelectAircraft = true) {
    this.activeMissionId = id;
    const def = MISSIONS_BY_ID[id];
    if (autoSelectAircraft && !def.recommendedAircraft.includes(this.selectedId)) {
      this.selectAircraft(def.defaultAircraft);
    } else if (autoSelectAircraft && id !== 'free') {
      this.selectAircraft(def.defaultAircraft);
    }
    this.startFlight();
  }

  public setMissionOnly(id: MissionId) {
    this.activeMissionId = id;
    this.resetMissionProgress();
    this.emitHud();
  }

  private resetMissionProgress() {
    this.missionProgress = 0;
    this.missionCompleted = false;
    this.missionTookOff = false;
    this.missionCarrierLoopDone = false;
    this.missionVisitedSites.clear();

    if (this.activeMissionId === 'canyon_run') this.missionTotal = CANYON_WAYPOINTS.length;
    else if (this.activeMissionId === 'air_combat') this.missionTotal = 3;
    else if (this.activeMissionId === 'commercial_route') this.missionTotal = 2;
    else if (this.activeMissionId === 'carrier_ops') this.missionTotal = 2;
    else this.missionTotal = 1;

    this.rebuildMissionGates();
  }

  private rebuildMissionGates() {
    while (this.missionGroup.children.length > 0) {
      const ch = this.missionGroup.children[0] as THREE.Mesh;
      this.missionGroup.remove(ch);
      ch.geometry?.dispose();
      const mat = ch.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat?.dispose?.();
    }
    this.missionGateMeshes = [];

    if (this.activeMissionId === 'canyon_run') {
      CANYON_WAYPOINTS.forEach(([x, y, z], idx) => {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(46, 2.8, 10, 32),
          new THREE.MeshBasicMaterial({
            color: idx === 0 ? 0xf59e0b : 0x38bdf8,
            transparent: true,
            opacity: idx === 0 ? 0.92 : 0.45,
          }),
        );
        ring.position.set(x, y, z);
        ring.rotation.y = 0.45;
        this.missionGroup.add(ring);
        this.missionGateMeshes.push(ring);
      });
    } else if (this.activeMissionId === 'carrier_ops') {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(62, 3.4, 10, 32),
        new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.88 }),
      );
      ring.position.set(CARRIER_CIRCUIT_POINT[0], CARRIER_CIRCUIT_POINT[1], CARRIER_CIRCUIT_POINT[2]);
      this.missionGroup.add(ring);
      this.missionGateMeshes.push(ring);
    }
  }

  public setTouchInput(patch: Partial<TouchInputState>) {
    this.touchInput = { ...this.touchInput, ...patch };
    if (patch.active || patch.firing || patch.throttle !== undefined) {
      this.audio.unlock();
    }
  }

  public toggleInstructor() {
    this.instructorEnabled = !this.instructorEnabled;
    if (this.instructorEnabled) {
      this.aimYaw = this.yaw;
      this.aimPitch = THREE.MathUtils.clamp(this.pitch, -1.05, 1.05);
      this.instructorState = 'active';
    } else {
      this.instructorState = 'off';
    }
    this.emitHud();
  }

  public toggleFreeLook() {
    this.freeLookToggled = !this.freeLookToggled;
    this.emitHud();
  }

  public setTouchControlMode(mode: 'joy' | 'aim') {
    this.touchMode = mode;
    if (mode === 'joy') {
      this.touchAimDragging = false;
      this.touchAimPointerId = null;
      this.hasMouseCursorAim = false;
    } else {
      this.hasMouseCursorAim = false;
      this.aimYaw = this.yaw;
      this.aimPitch = THREE.MathUtils.clamp(this.pitch, -1.05, 1.05);
    }
    this.emitHud();
  }

  public toggleMute() {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted());
    this.emitHud();
  }

  public fireMissileCommand() {
    this.audio.unlock();
    this.tryFireMissile();
  }

  private clearProjectiles() {
    for (const t of this.tracers) this.scene.remove(t.mesh);
    this.tracers = [];
    for (const m of this.missiles) this.scene.remove(m.mesh);
    this.missiles = [];
    for (const p of this.particles) this.scene.remove(p.mesh);
    this.particles = [];
    for (const r of this.shockRings) this.scene.remove(r.mesh);
    this.shockRings = [];
  }

  private resetWingTrails() {
    if (!this.rig) return;
    this.rig.root.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) {
      const trail = this.wingTrails[i];
      const localTip = this.rig.wingtipLocal[i] || _v1.set(i === 0 ? -4 : 4, 0, 0);
      _v2.copy(localTip).applyMatrix4(this.rig.root.matrixWorld);
      for (let k = 0; k < trail.history.length; k++) {
        trail.history[k].copy(_v2);
        trail.positions[k * 3] = _v2.x;
        trail.positions[k * 3 + 1] = _v2.y;
        trail.positions[k * 3 + 2] = _v2.z;
      }
      trail.line.geometry.attributes.position.needsUpdate = true;
      trail.mat.opacity = 0;
    }
  }

  private bindEvents() {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    window.addEventListener('blur', this.onWindowBlur);
    dom.addEventListener('wheel', this.onWheel, { passive: true });
    dom.addEventListener('webglcontextlost', this.onContextLost);
  }

  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private onWindowBlur = () => {
    this.rightMouseDown = false;
    this.dragging = false;
    this.dragPointerId = null;
    this.touchAimDragging = false;
    this.touchAimPointerId = null;
    this.hasLastAimPointer = false;
    this.keys.clear();
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
  };

  private onResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(code)) {
      e.preventDefault();
    }
    this.audio.unlock();
    this.keys.add(code);

    if (this.phase === 'flight') {
      if (code === 'KeyG' && !e.repeat) this.toggleGear();
      if (code === 'KeyB' && !e.repeat) this.toggleFlaps();
      if (code === 'KeyT' && !e.repeat) this.toggleTailhook();
      if (code === 'KeyI' && !e.repeat) this.startEngineSequence();
      if (code === 'KeyK' && !e.repeat) this.quickStartEngine();
      if (code === 'KeyP' && !e.repeat) this.toggleParkingBrake();
      if (code === 'KeyV' && !e.repeat) this.toggleCameraMode();
      if (code === 'KeyU' && !e.repeat) this.toggleInstructor();
      if (code === 'KeyC' && !e.repeat) this.toggleFreeLook();
      if (code === 'KeyR' && !e.repeat) this.tryFireMissile();
      if (code === 'KeyM' && !e.repeat) this.toggleMute();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onPointerDown = (e: PointerEvent) => {
    this.audio.unlock();
    if (this.phase === 'hangar') {
      this.dragging = true;
      this.dragMoved = false;
      this.dragPointerId = e.pointerId;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      return;
    }

    if (this.phase === 'flight') {
      // Right-click enables War Thunder free-look camera without disturbing aim vector
      if (e.button === 2) {
        this.rightMouseDown = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        return;
      }

      if (this.cameraMode === 'orbit') {
        this.dragging = true;
        this.dragMoved = false;
        this.dragPointerId = e.pointerId;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
      } else if (e.pointerType === 'touch' && this.touchMode === 'aim') {
        this.touchAimDragging = true;
        this.touchAimPointerId = e.pointerId;
        this.lastAimClientX = e.clientX;
        this.lastAimClientY = e.clientY;
        this.hasLastAimPointer = true;
      } else {
        this.lastAimClientX = e.clientX;
        this.lastAimClientY = e.clientY;
        this.hasLastAimPointer = true;
      }
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.phase === 'hangar') {
      if (!this.dragging || (this.dragPointerId !== null && e.pointerId !== this.dragPointerId)) return;
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.hangarYaw -= dx * 0.0075;
      this.hangarPitch = THREE.MathUtils.clamp(this.hangarPitch + dy * 0.005, 0.06, 0.92);
      return;
    }

    if (this.phase !== 'flight') return;

    // Right-click hold OR KeyC toggle -> Free Look camera (never alters Instructor aim vector!)
    if (this.rightMouseDown || this.freeLookToggled) {
      const dx = this.hasLastAimPointer ? THREE.MathUtils.clamp(e.clientX - this.lastAimClientX, -90, 90) : 0;
      const dy = this.hasLastAimPointer ? THREE.MathUtils.clamp(e.clientY - this.lastAimClientY, -90, 90) : 0;
      this.lastAimClientX = e.clientX;
      this.lastAimClientY = e.clientY;
      this.hasLastAimPointer = true;
      this.freeLookYaw -= dx * 0.0065;
      this.freeLookPitch = THREE.MathUtils.clamp(this.freeLookPitch + dy * 0.005, -0.82, 0.95);
      return;
    }

    if (this.cameraMode === 'orbit') {
      if (!this.dragging || (this.dragPointerId !== null && e.pointerId !== this.dragPointerId)) return;
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.orbitYaw -= dx * 0.0075;
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.0055, -0.35, 1.18);
      return;
    }

    // Active War Thunder Mouse Aim steering
    // Desktop mouse: exact viewport NDC pixel position (1:1 cursor-ray sync, zero drift!)
    // Touch aim drag: smooth relative steering deltas
    const isTouchAim = e.pointerType === 'touch' && this.touchAimDragging && this.touchAimPointerId === e.pointerId;
    const isDesktopMouse = e.pointerType === 'mouse' && !this.touchInput.active;
    if (isDesktopMouse && this.instructorEnabled && !this.crashed) {
      const rect = this.renderer.domElement.getBoundingClientRect();
      if (rect.width > 1 && rect.height > 1) {
        this.mouseNdcX = THREE.MathUtils.clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -0.94, 0.94);
        this.mouseNdcY = THREE.MathUtils.clamp(-((e.clientY - rect.top) / rect.height) * 2 + 1, -0.90, 0.90);
        this.hasMouseCursorAim = true;
        this.lastAimClientX = e.clientX;
        this.lastAimClientY = e.clientY;
        this.hasLastAimPointer = true;
      }
    } else if (isTouchAim && this.instructorEnabled && !this.crashed) {
      if (!this.hasLastAimPointer) {
        this.lastAimClientX = e.clientX;
        this.lastAimClientY = e.clientY;
        this.hasLastAimPointer = true;
        return;
      }
      const dx = THREE.MathUtils.clamp(e.clientX - this.lastAimClientX, -90, 90);
      const dy = THREE.MathUtils.clamp(e.clientY - this.lastAimClientY, -90, 90);
      this.lastAimClientX = e.clientX;
      this.lastAimClientY = e.clientY;
      this.hasMouseCursorAim = false;
      this.aimYaw -= dx * 0.0042;
      this.aimPitch = THREE.MathUtils.clamp(this.aimPitch - dy * 0.0042, -1.12, 1.12);
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.button === 2) {
      this.rightMouseDown = false;
    }
    if (this.dragPointerId !== null && e.pointerId === this.dragPointerId) {
      this.dragging = false;
      this.dragPointerId = null;
    }
    if (this.touchAimPointerId !== null && e.pointerId === this.touchAimPointerId) {
      this.touchAimDragging = false;
      this.touchAimPointerId = null;
    }
  };

  private onWheel = (e: WheelEvent) => {
    if (!this.rig) return;
    if (this.phase === 'hangar') {
      const min = this.rig.spec.hangarDistance * 0.55;
      const max = this.rig.spec.hangarDistance * 1.95;
      this.hangarDist = THREE.MathUtils.clamp(this.hangarDist + e.deltaY * 0.015, min, max);
    } else if (this.phase === 'flight' && this.cameraMode === 'orbit') {
      const min = this.rig.spec.chaseDistance * 0.55;
      const max = this.rig.spec.chaseDistance * 2.4;
      this.orbitDist = THREE.MathUtils.clamp(this.orbitDist + e.deltaY * 0.025, min, max);
    }
  };

  private loop = () => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (this.phase === 'hangar') {
      this.updateHangar(dt);
    } else {
      this.updateFlight(dt);
    }

    this.renderer.render(this.scene, this.camera);

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.05) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.loop);
    } else {
      this.frameId = requestAnimationFrame(this.loop);
    }
  };

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private updateHangar(dt: number) {
    if (!this.rig) return;
    if (this.renderer.domElement.style.cursor === 'none') {
      this.renderer.domElement.style.cursor = '';
    }
    if (!this.dragging) {
      this.hangarYaw += dt * 0.12;
    }
    const tx = Math.sin(this.hangarYaw) * Math.cos(this.hangarPitch) * this.hangarDist;
    const ty = Math.max(1.2, Math.sin(this.hangarPitch) * this.hangarDist + 1.8);
    const tz = Math.cos(this.hangarYaw) * Math.cos(this.hangarPitch) * this.hangarDist;
    this.camera.position.lerp(_v1.set(tx, ty, tz), 1 - Math.exp(-8 * dt));
    this.camera.lookAt(0, Math.abs(this.rig.spec.wheelContactY) * 0.85, 0);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 48, 6, dt);
    this.camera.updateProjectionMatrix();

    // Gentle idle spin on props/fans in hangar
    if (this.rig.controls.extraPropellers && this.rig.controls.extraPropellers.length > 0) {
      for (const p of this.rig.controls.extraPropellers) {
        p.rotation.z += dt * 1.4;
      }
    } else if (this.rig.controls.propeller) {
      this.rig.controls.propeller.rotation.z += dt * 1.4;
    }
    for (const fan of this.rig.controls.fans) {
      fan.rotation.z += dt * 1.2;
    }
  }

  private updateFlight(dt: number) {
    if (!this.rig) return;
    const spec = this.rig.spec;

    // Gentle ocean ripple drift & drifting clouds
    this.world.oceanBump.offset.x += dt * 0.012;
    this.world.oceanBump.offset.y += dt * 0.008;
    this.world.cloudsGroup.rotation.y += dt * 0.0005;

    // Update enemy AI drones, neutral air traffic & dynamic runway PAPI lights
    this.updateTargets(dt);
    this.updateNeutralTraffic(dt);
    this.world.updatePapi(this.pos);

    if (!this.crashed) {
      // Read pilot controls (keyboard merged seamlessly with multi-touch virtual inputs)
      const throttleUp = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('Space');
      const braking = this.keys.has('KeyX') || this.keys.has('ControlLeft') || this.keys.has('ControlRight');

      // Classic flight pitch: S / ArrowDown = pull nose UP (climb), W / ArrowUp = push nose DOWN (dive)
      const pitchUpInput = (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ? 1 : 0;
      const pitchDownInput = (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ? 1 : 0;
      const keyPitch = pitchUpInput - pitchDownInput; // +1 nose up, -1 nose down

      const rollLeft = (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ? 1 : 0;
      const rollRight = (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ? 1 : 0;
      const keyRoll = rollRight - rollLeft; // +1 right bank, -1 left bank

      const keyYaw = (this.keys.has('KeyQ') ? 1 : 0) - (this.keys.has('KeyE') ? 1 : 0);
      const touchJoyActive = this.touchInput.active && (Math.abs(this.touchInput.pitch) > 0.04 || Math.abs(this.touchInput.roll) > 0.04);
      const manualOverride = Math.abs(keyPitch) > 0.01 || Math.abs(keyRoll) > 0.01 || touchJoyActive;

      // Sync aim vector gracefully when leaving manual keyboard/joystick override so plane won't snap back
      if (manualOverride) {
        this.aimYaw = this.yaw;
        this.aimPitch = THREE.MathUtils.clamp(this.pitch, -1.05, 1.05);
        this.hasMouseCursorAim = false;
      } else if (this.wasManualOverride && this.instructorEnabled) {
        this.aimYaw = this.yaw;
        this.aimPitch = THREE.MathUtils.clamp(this.pitch, -1.05, 1.05);
      }
      this.wasManualOverride = manualOverride;

      // Exact camera-ray Mouse Aim unprojection from viewport NDC (zero drift vs visible reticle!)
      const freeLookActiveNow = this.rightMouseDown || this.freeLookToggled;
      const desktopAimActive =
        this.instructorEnabled &&
        !this.crashed &&
        this.cameraMode !== 'orbit' &&
        !freeLookActiveNow &&
        !touchJoyActive &&
        !manualOverride;
      this.renderer.domElement.style.cursor = desktopAimActive && this.hasMouseCursorAim ? 'none' : '';
      if (desktopAimActive && this.hasMouseCursorAim) {
        this.camera.updateMatrixWorld();
        _v1.set(this.mouseNdcX, this.mouseNdcY, 0.5).unproject(this.camera);
        _v1.sub(this.camera.position).normalize();
        const worldYaw = Math.atan2(-_v1.x, -_v1.z);
        const worldPitch = Math.asin(THREE.MathUtils.clamp(_v1.y, -0.96, 0.96));
        this.aimYaw = worldYaw;
        this.aimPitch = THREE.MathUtils.clamp(worldPitch, -1.08, 1.08);
      }

      // Aircraft-calibrated Virtual Instructor profiles (War Thunder coordinated bank-then-pull)
      const prof = (() => {
        switch (spec.id) {
          case 'cessna':
            return { maxBank: 0.68, bankGain: 1.45, rollGain: 1.60, pitchGain: 1.45, yawGain: 1.25, maxSafeAoa: 14, smooth: 4.8 };
          case 'b737':
            return { maxBank: 0.48, bankGain: 1.15, rollGain: 1.05, pitchGain: 0.85, yawGain: 0.95, maxSafeAoa: 12, smooth: 2.8 };
          case 'b777':
            return { maxBank: 0.44, bankGain: 1.05, rollGain: 0.92, pitchGain: 0.78, yawGain: 0.88, maxSafeAoa: 12, smooth: 2.4 };
          case 'c130':
            return { maxBank: 0.56, bankGain: 1.22, rollGain: 1.15, pitchGain: 1.02, yawGain: 1.05, maxSafeAoa: 14, smooth: 3.4 };
          case 'p51d':
            return { maxBank: 1.32, bankGain: 2.20, rollGain: 2.30, pitchGain: 2.15, yawGain: 1.85, maxSafeAoa: 17, smooth: 7.4 };
          case 'f16c':
            return { maxBank: 1.44, bankGain: 2.55, rollGain: 2.75, pitchGain: 2.40, yawGain: 2.10, maxSafeAoa: 19, smooth: 9.2 };
          case 'typhoon':
            return { maxBank: 1.48, bankGain: 2.65, rollGain: 2.85, pitchGain: 2.55, yawGain: 2.15, maxSafeAoa: 23, smooth: 9.6 };
          case 'f22':
            return { maxBank: 1.50, bankGain: 2.72, rollGain: 2.90, pitchGain: 2.62, yawGain: 2.22, maxSafeAoa: 27, smooth: 9.8 };
          case 'fa18':
            return { maxBank: 1.42, bankGain: 2.45, rollGain: 2.65, pitchGain: 2.35, yawGain: 2.05, maxSafeAoa: 22, smooth: 8.6 };
          case 'a10':
            return { maxBank: 1.05, bankGain: 1.75, rollGain: 1.80, pitchGain: 1.75, yawGain: 1.55, maxSafeAoa: 16, smooth: 5.4 };
          case 'f4e':
            return { maxBank: 1.34, bankGain: 2.15, rollGain: 2.15, pitchGain: 2.05, yawGain: 1.75, maxSafeAoa: 18, smooth: 6.8 };
          case 'sr71':
          default:
            return { maxBank: 0.88, bankGain: 1.35, rollGain: 1.45, pitchGain: 1.15, yawGain: 1.10, maxSafeAoa: 13, smooth: 3.6 };
        }
      })();

      let pitchCmd = THREE.MathUtils.clamp(touchJoyActive ? this.touchInput.pitch : keyPitch, -1, 1);
      let rollCmd = THREE.MathUtils.clamp(touchJoyActive ? this.touchInput.roll : keyRoll, -1, 1);
      let yawCmd = keyYaw;

      const curMach = this.speed / 340;
      const effFlapStall = spec.vStall * (1 - this.flapsTransition * 0.18);
      const effFlapRotate = spec.vRotate * (1 - this.flapsTransition * 0.14);
      let nextInstState: InstructorState = this.instructorEnabled ? 'active' : 'off';

      if (this.instructorEnabled && !manualOverride) {
        // Compute shortest wrapped yaw error & pitch error toward world-space aim point
        const yawDiff = Math.atan2(Math.sin(this.aimYaw - this.yaw), Math.cos(this.aimYaw - this.yaw));
        const pitchDiff = this.aimPitch - this.pitch;

        // SR-71 high-speed damping prevents supersonic aim overshoot at Mach 2-3+
        const machDamp = spec.id === 'sr71' ? 1 / (1 + Math.max(0, curMach - 0.8) * 0.55) : 1.0;

        if (!this.onGround) {
          // For tiny errors keep wings level & snap with fine rudder; for wider turns bank smoothly first
          const absYaw = Math.abs(yawDiff);
          const desiredBank = absYaw < 0.06
            ? 0
            : THREE.MathUtils.clamp(yawDiff * prof.bankGain * machDamp, -prof.maxBank, prof.maxBank);

          const rollErr = desiredBank - this.roll;
          const bankReady = THREE.MathUtils.clamp(1 - Math.abs(rollErr) * 0.85, 0.35, 1.0);

          let rawInstRoll = THREE.MathUtils.clamp(-rollErr * prof.rollGain * machDamp, -1, 1);
          // P-51D Instructor actively counters propeller torque tendency so Mouse Aim flies hands-off straight
          if (spec.id === 'p51d') {
            rawInstRoll = THREE.MathUtils.clamp(rawInstRoll + this.throttle * 0.042, -1, 1);
          }

          let rawInstPitch = THREE.MathUtils.clamp(pitchDiff * prof.pitchGain * bankReady * machDamp, -1, 1);
          // Subtle coordinated bank-turn lift compensation so turning won't droop the nose
          if (absYaw > 0.25 && Math.abs(this.roll) > 0.28) {
            rawInstPitch = THREE.MathUtils.clamp(rawInstPitch + Math.sin(Math.abs(this.roll)) * 0.14, -1, 1);
          }

          // Fine rudder coordination for crisp aiming & crosshair alignment
          const rawInstYaw = Math.abs(keyYaw) > 0.01
            ? keyYaw
            : THREE.MathUtils.clamp(yawDiff * prof.yawGain * machDamp, -0.75, 0.75);

          // Safety limiter 1: AoA / stall protection
          if (this.speed < effFlapStall * 1.15 || this.aoaDeg > prof.maxSafeAoa) {
            nextInstState = 'aoa_limit';
            if (rawInstPitch > 0) rawInstPitch *= 0.22;
            if (this.speed < effFlapStall * 1.04) rawInstPitch = Math.min(rawInstPitch, -0.35);
          }
          // Safety limiter 2: G-load envelope smoothing
          if (this.gForce > spec.maxG * 0.86) {
            const gScale = THREE.MathUtils.clamp(1 - (this.gForce - spec.maxG * 0.86) / (spec.maxG * 0.25), 0.25, 1);
            rawInstPitch *= gScale;
          }

          this.aimSmoothRoll = THREE.MathUtils.damp(this.aimSmoothRoll, rawInstRoll, prof.smooth, dt);
          this.aimSmoothPitch = THREE.MathUtils.damp(this.aimSmoothPitch, rawInstPitch, prof.smooth, dt);
          this.aimSmoothYaw = THREE.MathUtils.damp(this.aimSmoothYaw, rawInstYaw, prof.smooth, dt);

          rollCmd = this.aimSmoothRoll;
          pitchCmd = this.aimSmoothPitch;
          yawCmd = this.aimSmoothYaw;
        } else {
          // On runway: respect 0 kt cold start & Vrotate safety; allow gentle takeoff rotation only above vRotate
          this.aimSmoothRoll = THREE.MathUtils.damp(this.aimSmoothRoll, 0, 8, dt);
          this.aimSmoothYaw = THREE.MathUtils.damp(this.aimSmoothYaw, keyYaw, 10, dt);
          const rotatePull = this.speed >= effFlapRotate && this.aimPitch > 0.14
            ? THREE.MathUtils.clamp((this.aimPitch - 0.10) * 1.6, 0, 0.85)
            : 0;
          this.aimSmoothPitch = THREE.MathUtils.damp(this.aimSmoothPitch, rotatePull, 6, dt);
          rollCmd = 0;
          pitchCmd = this.aimSmoothPitch;
          yawCmd = this.aimSmoothYaw;
        }
      } else if (this.instructorEnabled && manualOverride) {
        nextInstState = 'override';
        this.aimSmoothPitch = pitchCmd;
        this.aimSmoothRoll = rollCmd;
        this.aimSmoothYaw = yawCmd;
      } else {
        this.aimSmoothPitch = 0;
        this.aimSmoothRoll = 0;
        this.aimSmoothYaw = 0;
      }
      this.instructorState = nextInstState;

      // Engine cold-start spool-up sequence
      if (this.engineState === 'starting') {
        this.startupTimer -= dt;
        const frac = 1 - Math.max(0, this.startupTimer / 2.8);
        this.engineRpm = THREE.MathUtils.lerp(0.04, 0.28, frac * frac);
        if (this.startupTimer <= 0) {
          this.engineState = 'running';
          this.engineRpm = 0.28;
        }
      } else if (this.engineState === 'running') {
        const targetRpm = 0.28 + this.throttle * 0.72;
        this.engineRpm = THREE.MathUtils.damp(this.engineRpm, targetRpm, 3.8, dt);
      } else {
        this.engineRpm = THREE.MathUtils.damp(this.engineRpm, 0, 5, dt);
      }

      // Throttle control (slider directly overrides when touched; only accepts thrust once engine runs)
      if (this.touchInput.throttle !== null) {
        this.throttle = this.engineState === 'running' ? THREE.MathUtils.clamp(this.touchInput.throttle, 0, 1) : 0;
      } else if (throttleUp && this.engineState === 'running') {
        this.throttle = Math.min(1, this.throttle + dt * 0.42);
      } else if (braking) {
        this.throttle = Math.max(0, this.throttle - dt * 0.65);
      }

      // Auto-release parking brake notice is handled explicitly by P / button / quick-start;
      // keep landing suspension spring-damper ticking smoothly every frame
      const springK = 36;
      const springD = 7.4;
      const springAcc = -springK * this.suspensionOffset - springD * this.suspensionVel;
      this.suspensionVel += springAcc * dt;
      this.suspensionOffset = THREE.MathUtils.clamp(this.suspensionOffset + this.suspensionVel * dt, -0.75, 0.35);

      // Flaps smooth transition & aerodynamic modifiers
      this.flapsTransition = THREE.MathUtils.damp(this.flapsTransition, this.flapsLevel * 0.5, 4.5, dt);
      const effVRotate = spec.vRotate * (1 - this.flapsTransition * 0.14);
      const effVStall = spec.vStall * (1 - this.flapsTransition * 0.18);

      // Compute forward acceleration & aerodynamic drag
      const surfaceBelow = querySurfaceHeight(this.pos.x, this.pos.z);
      const gearOffset = Math.abs(spec.wheelContactY);
      const wheelY = surfaceBelow.height + gearOffset;

      const altitudeFactor = Math.max(0.5, 1 - this.pos.y / 28000);
      const sr71SupersonicBoost = spec.id === 'sr71' && this.speed > 260 ? 1.32 : 1.0;
      const f22SupercruiseBoost = spec.id === 'f22' && !this.onGround && this.throttle >= 0.72 && this.throttle <= 0.85 ? 1.24 : 1.0;
      const thrustAccel = (this.onGround && surfaceBelow.kind === 'carrier' && this.throttle > 0.72)
        ? spec.groundAccel * 1.58 // CVN-77 steam catapult boost
        : (this.onGround ? spec.groundAccel : (spec.groundAccel * 1.25 * sr71SupersonicBoost * f22SupercruiseBoost));

      // Spoilers / airbrakes deploy automatically on landing roll or when braking with X/Ctrl
      this.spoilersActive = braking || (this.onGround && !this.parkingBrake && this.speed > 20 && this.throttle < 0.25);
      const spoilerDrag = this.spoilersActive ? 0.00055 * this.speed * this.speed : 0;

      const flapsDrag = this.flapsTransition * 0.00022 * this.speed * this.speed;
      const gearDrag = !this.onGround && this.gearDown && spec.retractableGear ? 0.00014 * this.speed * this.speed : 0;
      const drag = spec.dragFactor * this.speed * this.speed + flapsDrag + gearDrag + spoilerDrag;
      const gravitySlope = this.onGround ? 0 : Math.sin(this.pitch) * -9.81;
      const brakeOn = braking || (this.onGround && this.parkingBrake);
      const rollingFriction = this.onGround ? (0.45 + (brakeOn ? spec.brakeDecel * 1.5 : 0)) : 0;

      // Engine produces thrust ONLY once running & fuel remains
      const hasFuel = this.fuel > 0.05;
      if (this.engineState === 'running' && hasFuel) {
        const fuelMult =
          spec.id === 'sr71'
            ? 1.25
            : spec.id === 'f22' || spec.id === 'typhoon'
              ? 0.92
              : spec.id === 'b777' || spec.id === 'c130'
                ? 0.58
                : 0.72;
        const burnRate = (0.045 + this.throttle * 0.14 + (spec.hasAfterburner && this.throttle > 0.85 ? 0.16 : 0)) * fuelMult;
        this.fuel = Math.max(0, this.fuel - burnRate * dt);
      }
      const effectiveThr = this.engineState === 'running' && hasFuel ? this.throttle : 0;
      const abBoost = spec.hasAfterburner && effectiveThr > 0.85 ? 1 + ((effectiveThr - 0.85) / 0.15) * 0.28 : 1.0;
      let netAccel = effectiveThr * thrustAccel * abBoost * (0.42 + 0.58 * altitudeFactor) - drag + gravitySlope;
      if (this.onGround) {
        netAccel -= rollingFriction;
      }

      if (this.onGround && this.parkingBrake) {
        this.speed = Math.max(0, this.speed - spec.brakeDecel * 2.2 * dt);
      } else {
        this.speed = Math.max(0, Math.min(spec.maxSpeed * (1 + (this.pos.y > 9000 ? 0.08 : 0)), this.speed + netAccel * dt));
      }
      if (this.onGround && brakeOn && this.speed < 2) this.speed = 0;

      // Dynamic-pressure control scaling: sluggish near stall, heavier effort at high speed
      const speedAuthority = THREE.MathUtils.clamp(this.speed / (effVStall * 1.15), 0.10, 1.0);
      const qStiffen = THREE.MathUtils.clamp(1.0 / (1 + Math.max(0, this.speed - spec.vRotate * 1.5) / 520), 0.62, 1.0);
      const mach = this.speed / 340;
      const heightAboveSurface = Math.max(0, this.pos.y - wheelY);
      const groundEffect = !this.onGround
        ? THREE.MathUtils.clamp(1 - heightAboveSurface / (spec.wingspan * 0.85), 0, 1)
        : 0;
      let stalling = false;

      if (this.onGround) {
        this.groundSiteName = surfaceBelow.name;
        this.rollVel = THREE.MathUtils.damp(this.rollVel, 0, 10, dt);
        this.roll = THREE.MathUtils.damp(this.roll, 0, 8.5, dt);
        this.aoaDeg = THREE.MathUtils.damp(this.aoaDeg, THREE.MathUtils.radToDeg(this.pitch), 8, dt);

        // Ground nosewheel steering with inertia
        const targetGroundYaw = this.speed > 1.5
          ? -(rollCmd * 0.52 - yawCmd * 0.65) * THREE.MathUtils.clamp(this.speed / 28, 0.2, 1)
          : 0;
        this.yawVel = THREE.MathUtils.damp(this.yawVel, targetGroundYaw, 5.5, dt);
        this.yaw += this.yawVel * dt;

        // If aircraft rolls off a carrier deck / cliff without lift, detach with realistic gravity sink!
        if (surfaceBelow.kind === 'water' && this.pos.y > wheelY + 2.5) {
          this.onGround = false;
          this.vertSpeed = Math.max(-6, (this.speed - effVStall) * 0.08);
        } else {
          // CRITICAL: Accelerating alone MUST NOT lift or rotate the airplane!
          // Nose rotates smoothly only when pilot pulls UP AND speed >= effVRotate.
          if (pitchCmd > 0 && this.speed >= effVRotate) {
            const wasFlat = this.pitch < 0.015;
            this.pitchVel = THREE.MathUtils.damp(this.pitchVel, pitchCmd * spec.pitchRate * 0.72, spec.inertia * 1.15, dt);
            this.pitch = Math.min(0.32, this.pitch + this.pitchVel * dt);
            if (wasFlat && this.pitchVel > 0.08) {
              // Brief main-gear oleo squat during rotation
              this.suspensionVel = -0.75;
            }
          } else {
            this.pitchVel = THREE.MathUtils.damp(this.pitchVel, 0, 7.5, dt);
            this.pitch = THREE.MathUtils.damp(this.pitch, 0, 5.8, dt);
          }

          // Smooth physical liftoff ONLY when nose is rotated up AND speed >= effVRotate
          const liftReady = this.pitch > 0.045 && this.speed >= effVRotate;
          if (liftReady) {
            const climbRate = Math.sin(this.pitch) * this.speed * (0.82 + this.flapsTransition * 0.20 + groundEffect * 0.14);
            this.vertSpeed = Math.max(0.2, climbRate);
            this.onGround = false;
            this.pos.y += Math.max(0.25, this.vertSpeed * dt);
            this.gForce = THREE.MathUtils.damp(this.gForce, 1.15 + this.pitch * 2.1, 6, dt);
          } else {
            this.pos.y = wheelY;
            this.vertSpeed = 0;
            this.gForce = THREE.MathUtils.damp(this.gForce, 1.0, 8, dt);

            if (surfaceBelow.kind === 'water' && this.pos.y <= wheelY + 0.5) {
              this.triggerCrash('Impacto en el océano');
            }
          }
        }
      } else {
        // Airborne physics with separated angular inertia (pitchVel / rollVel / yawVel)
        const angDamp = Math.max(2.6, spec.inertia * 1.25);
        const targetPitchRate = pitchCmd * spec.pitchRate * speedAuthority * qStiffen;
        const targetRollRate = rollCmd * spec.rollRate * speedAuthority * qStiffen;
        this.pitchVel = THREE.MathUtils.damp(this.pitchVel, targetPitchRate, angDamp, dt);
        this.rollVel = THREE.MathUtils.damp(this.rollVel, targetRollRate, angDamp * 1.1, dt);

        this.pitch = THREE.MathUtils.clamp(this.pitch + this.pitchVel * dt, -1.25, 1.25);
        this.roll = THREE.MathUtils.clamp(this.roll - this.rollVel * dt, -Math.PI * 0.92, Math.PI * 0.92);

        // P-51D propeller torque roll tendency scaled by throttle
        if (spec.id === 'p51d' && !this.instructorEnabled && Math.abs(rollCmd) < 0.05) {
          this.roll += this.throttle * 0.068 * dt;
        } else if (spec.id === 'p51d' && this.instructorEnabled && Math.abs(rollCmd) < 0.05) {
          this.roll += this.throttle * 0.012 * dt;
        }

        // Gently auto-level roll only when Instructor OFF & neutral input & slight banking
        if (!this.instructorEnabled && Math.abs(rollCmd) < 0.05 && Math.abs(this.roll) < 0.75) {
          this.roll = THREE.MathUtils.damp(this.roll, 0, spec.id === 'b737' || spec.id === 'b777' ? 0.62 : 0.42, dt);
        }

        // Banked turn coordination + rudder yaw with angular damping
        const sr71TurnScale = spec.id === 'sr71' && mach > 1.2 ? 0.68 : 1.0;
        const turnFromBank = Math.sin(this.roll) * spec.turnAgility * 0.88 * sr71TurnScale;
        const targetYawRate = turnFromBank + yawCmd * spec.yawRate * qStiffen;
        this.yawVel = THREE.MathUtils.damp(this.yawVel, targetYawRate, angDamp * 0.95, dt);
        this.yaw += this.yawVel * dt;

        // Angle of Attack estimate (degrees)
        const flightPathPitch = this.speed > 5 ? Math.asin(THREE.MathUtils.clamp(this.vertSpeed / this.speed, -0.98, 0.98)) : 0;
        const isAgileJet = spec.id === 'f16c' || spec.id === 'f4e' || spec.id === 'fa18' || spec.id === 'typhoon' || spec.id === 'f22';
        const rawAoA = THREE.MathUtils.radToDeg(this.pitch - flightPathPitch) + pitchCmd * (isAgileJet ? 9.5 : 4.2);
        this.aoaDeg = THREE.MathUtils.damp(this.aoaDeg, THREE.MathUtils.clamp(rawAoA, -18, 32), 7, dt);

        // Low-speed stall OR high-AoA stall/buffet on fighters
        const aoaLimit = spec.id === 'f22' ? 28 : spec.id === 'typhoon' || spec.id === 'fa18' ? 24 : 20;
        const highAoaStall = isAgileJet && this.aoaDeg > aoaLimit && this.speed < spec.vStall * 1.45;
        stalling = this.speed < effVStall || highAoaStall;
        if (stalling) {
          this.pitch = THREE.MathUtils.damp(this.pitch, -0.34, highAoaStall ? 0.55 : 0.85, dt);
        }

        // Vertical speed follows pitch vector + flaps lift + ground-effect cushion - stall sink
        const stallSink = stalling ? Math.max(4.5, (effVStall - this.speed) * 0.48) : 0;
        const flapsLift = this.flapsTransition * Math.min(8, this.speed * 0.08);
        const cushionLift = groundEffect * Math.min(4.2, this.speed * 0.055);
        const targetVz = Math.sin(this.pitch) * this.speed + flapsLift + cushionLift - stallSink;
        this.vertSpeed = THREE.MathUtils.damp(this.vertSpeed, targetVz, spec.inertia, dt);

        // Compute realistic G-load from pitch rate & banked turn
        const turnG = 1 / Math.max(0.28, Math.cos(Math.min(1.25, Math.abs(this.roll))));
        const pitchG = 1 + Math.abs(this.pitchVel) * (this.speed / 120) * 1.4;
        const rawG = Math.max(turnG, pitchG);
        this.gForce = THREE.MathUtils.damp(this.gForce, THREE.MathUtils.clamp(rawG, 0.2, spec.maxG), 6, dt);
        // Subtle atmospheric turbulence in overcast weather
        if (this.weather === 'overcast') {
          this.turbulenceTime += dt;
          const gustRoll = Math.sin(this.turbulenceTime * 2.3) * 0.035 + Math.cos(this.turbulenceTime * 5.1) * 0.018;
          const gustPitch = Math.sin(this.turbulenceTime * 1.7 + 1.2) * 0.022;
          this.roll = THREE.MathUtils.clamp(this.roll + gustRoll * dt, -Math.PI * 0.92, Math.PI * 0.92);
          this.pitch = THREE.MathUtils.clamp(this.pitch + gustPitch * dt, -1.25, 1.25);
          this.vertSpeed += Math.sin(this.turbulenceTime * 3.1) * 2.8 * dt;
        }
      }

      this.isStalling = stalling;

      // Move aircraft along forward vector
      _euler.set(this.pitch, this.yaw, this.roll, 'YXZ');
      _quat.setFromEuler(_euler);
      _forward.set(0, 0, -1).applyQuaternion(_quat);
      const horizSpeed = this.onGround ? this.speed : Math.cos(this.pitch) * this.speed;
      this.pos.x += -Math.sin(this.yaw) * horizSpeed * dt;
      this.pos.z += -Math.cos(this.yaw) * horizSpeed * dt;
      if (!this.onGround) {
        this.pos.y += this.vertSpeed * dt;
      }

      // Ceiling clamp
      const maxCeiling =
        spec.id === 'sr71'
          ? 26000
          : spec.id === 'f22'
            ? 19800
            : spec.id === 'typhoon'
              ? 17500
              : spec.id === 'b777'
                ? 13100
                : spec.id === 'b737'
                  ? 12500
                  : spec.id === 'c130'
                    ? 10000
                    : spec.id === 'cessna'
                      ? 4300
                      : spec.id === 'a10'
                        ? 13600
                        : 16500;
      if (this.pos.y > maxCeiling) {
        this.pos.y = maxCeiling;
        this.pitch = Math.min(0, this.pitch);
      }

      // World boundary gentle turn-back soft keep-in
      if (Math.abs(this.pos.x) > 12500 || Math.abs(this.pos.z) > 12500) {
        const toCenter = Math.atan2(-this.pos.x, -this.pos.z);
        this.yaw = THREE.MathUtils.lerp(this.yaw, toCenter + Math.PI, dt * 0.4);
      }

      // Surface / Landing / Crash collision check (exact geometry base for mountains & runways!)
      const newSurface = querySurfaceHeight(this.pos.x, this.pos.z);
      const minClearY = newSurface.height + (this.gearDown ? gearOffset : 1.0);
      if (this.pos.y <= minClearY) {
        const gentleLanding =
          this.gearDown &&
          (newSurface.kind === 'runway' || newSurface.kind === 'carrier' || newSurface.kind === 'island') &&
          Math.abs(this.roll) < 0.28 &&
          this.pitch > -0.22 &&
          this.pitch < 0.38 &&
          this.vertSpeed > -14;

        if (gentleLanding) {
          if (!this.onGround && this.vertSpeed < -1.5) {
            // Oleo hydraulic shock absorption bounce on touchdown
            this.suspensionVel = Math.max(-2.6, this.vertSpeed * 0.28);
            this.shakeIntensity = Math.min(0.35, Math.abs(this.vertSpeed) * 0.025);
          }
          this.pos.y = newSurface.height + gearOffset;
          this.onGround = true;
          this.groundSiteName = newSurface.name;
          this.vertSpeed = 0;
          this.roll = 0;
          if (newSurface.kind === 'carrier') {
            // Arresting cable slow-down (dramatically stronger with F-4E tailhook deployed!)
            const hasHook = Boolean(this.rig?.controls.tailhook);
            if (hasHook && this.tailhookDown && this.speed > 5) {
              if (!this.arrestedWire) {
                this.arrestedWire = true;
                this.spawnExplosion(this.pos, 0.28);
                this.audio.playGearToggle();
              }
              this.speed = Math.max(0, this.speed - 92 * dt);
            } else {
              this.speed = Math.max(0, this.speed - 36 * dt);
            }
          } else {
            this.arrestedWire = false;
          }
          this.onMissionTouchdown(newSurface.kind, newSurface.name);
        } else if (!this.onGround) {
          const reason =
            newSurface.kind === 'water'
              ? 'Impacto en el océano'
              : newSurface.kind === 'mountain'
              ? `Colisión contra ${newSurface.name}`
              : 'Impacto severo contra el terreno';
          this.triggerCrash(reason);
        }
      }

      // Check airborne mission state updates
      if (!this.onGround) {
        this.missionTookOff = true;
      }
      this.updateMissionLogic(dt, mach);

      // Animate control surfaces & cockpit levers
      this.animateControlSurfaces(dt, pitchCmd, rollCmd, yawCmd);

      // Mach 1 vapor cone & sonic boom shock ring
      const isSupersonic = mach >= 1.0;
      if (isSupersonic && !this.wasSupersonic) {
        this.audio.playSonicBoom();
        this.sonicConeTimer = 1.6;
        this.spawnShockRing(this.pos, _quat, Math.max(12, spec.wingspan * 1.1));
      }
      this.wasSupersonic = isSupersonic;
      if (this.sonicConeTimer > 0) this.sonicConeTimer -= dt;

      const showCone = (mach > 0.94 && mach < 1.08) || this.sonicConeTimer > 0;
      this.vaporCone.visible = showCone;
      if (showCone) {
        const scale = spec.wingspan * (0.75 + Math.sin(performance.now() * 0.025) * 0.06);
        this.vaporCone.scale.set(scale, scale, spec.length * 0.45);
        this.vaporCone.position.copy(this.pos).addScaledVector(_forward, -spec.length * 0.08);
        this.vaporCone.quaternion.copy(_quat);
      }

      // Gun heat cooldown & cannon firing (F or touch fire button)
      const coolRate = this.gunOverheated ? 0.36 : 0.28;
      this.gunHeat = Math.max(0, this.gunHeat - coolRate * dt);
      if (this.gunOverheated && this.gunHeat <= 0.24) {
        this.gunOverheated = false;
      }

      if (this.cannonCooldown > 0) this.cannonCooldown -= dt;
      const wantFire = this.keys.has('KeyF') || this.touchInput.firing;
      if (wantFire && spec.hasCannon && !this.gunOverheated && this.cannonAmmo > 0 && this.cannonCooldown <= 0) {
        this.fireCannon(_forward, _quat);
      }
      if (this.missileCooldown > 0) this.missileCooldown -= dt;

      // Dynamic camera shake accumulator (runway rumble, afterburner >85%, transonic, stall buffet, gunfire)
      let targetShake = 0;
      if (this.onGround && this.speed > 4) {
        targetShake += THREE.MathUtils.clamp(this.speed / Math.max(20, spec.vRotate), 0, 1) * 0.085;
      }
      if (spec.hasAfterburner && this.throttle > 0.85) targetShake += ((this.throttle - 0.85) / 0.15) * 0.11;
      if (mach > 0.94 && mach < 1.08) targetShake += 0.16;
      if (stalling) targetShake += 0.22;
      if (wantFire && spec.hasCannon && !this.gunOverheated && this.cannonAmmo > 0) targetShake += 0.1;
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, targetShake, 10, dt);

      // Update missile lock acquisition
      this.updateTargetLock(dt, _forward);

      // Damage smoke when HP < 60%
      if (this.hp < spec.maxHp * 0.6) {
        this.playerSmokeTimer -= dt;
        if (this.playerSmokeTimer <= 0) {
          this.playerSmokeTimer = 0.06;
          this.spawnSmoke(this.pos, 3.2, 1.4);
        }
      }

      // Update audio (includes stall horn)
      const lockState = !spec.hasMissiles
        ? 'none'
        : this.lockedTargetId && this.lockProgress >= 1
        ? 'locked'
        : this.lockedTargetId
        ? 'acquiring'
        : 'none';
      this.audio.update(dt, this.engineState === 'running', this.throttle, this.speed, mach, lockState, stalling);
    } else {
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 5, dt);
      this.audio.update(dt, false, 0, 0, 0, 'none', false);
    }

    // Apply transform & update camera
    this.applyAircraftTransform();
    this.updateCamera(dt);
    this.updateWingTrails(dt);
    this.updateProjectiles(dt);
    this.updateParticles(dt);

    // Follow player aircraft with shadow-casting sun frustum
    this.sunLight.position.copy(this.pos).addScaledVector(this.world.sunDir, 1800);
    this.sunLight.target.position.copy(this.pos);
    this.sunLight.target.updateMatrixWorld();

    // Update live cockpit canvas instruments & holographic HUD when in cockpit view
    if (this.cameraMode === 'cockpit' && this.rig.controls.cockpitCtx && this.rig.controls.cockpitTexture) {
      this.cockpitDrawTimer += dt;
      if (this.cockpitDrawTimer >= 0.06) {
        this.cockpitDrawTimer = 0;
        const hdg = (((-THREE.MathUtils.radToDeg(this.yaw)) % 360) + 360) % 360;
        const lockState: 'none' | 'acquiring' | 'locked' = !spec.hasMissiles
          ? 'none'
          : this.lockedTargetId && this.lockProgress >= 1
          ? 'locked'
          : this.lockedTargetId
          ? 'acquiring'
          : 'none';
        drawCockpitInstruments(
          this.rig.controls.cockpitCtx,
          this.rig.controls.cockpitTexture,
          this.speed * 1.94384,
          this.pos.y * 3.28084,
          THREE.MathUtils.radToDeg(this.pitch),
          THREE.MathUtils.radToDeg(this.roll),
          hdg,
          this.throttle * 100,
          spec.accentColor,
          this.isStalling,
          lockState,
          this.fuel,
        );

        if (this.rig.controls.hudCtx && this.rig.controls.hudTexture) {
          let normX = 0;
          let normY = 0;
          let leadNx = 0;
          let leadNy = 0;
          let hasLead = false;
          const focusTgt = this.lockedTargetId
            ? this.targets.find((t) => t.id === this.lockedTargetId && t.alive)
            : this.targets.find((t) => t.alive && t.kind === 'air' && this.pos.distanceTo(t.position) < 2500);
          if (focusTgt) {
            _v1.copy(focusTgt.position).project(this.camera);
            normX = THREE.MathUtils.clamp(_v1.x, -0.85, 0.85);
            normY = THREE.MathUtils.clamp(_v1.y, -0.85, 0.85);
            const dist = this.pos.distanceTo(focusTgt.position);
            if (dist < 2500 && spec.hasCannon) {
              const tof = dist / Math.max(250, this.speed + spec.cannonSpeed);
              _v2.copy(focusTgt.position).addScaledVector(focusTgt.velocity, tof);
              _v2.y += 0.5 * 9.81 * tof * tof;
              _v2.project(this.camera);
              if (_v2.z < 1) {
                leadNx = THREE.MathUtils.clamp(_v2.x, -0.82, 0.82);
                leadNy = THREE.MathUtils.clamp(-_v2.y, -0.82, 0.82);
                hasLead = true;
              }
            }
          }
          drawHolographicHud(
            this.rig.controls.hudCtx,
            this.rig.controls.hudTexture,
            this.speed * 1.94384,
            this.pos.y * 3.28084,
            THREE.MathUtils.radToDeg(this.pitch),
            THREE.MathUtils.radToDeg(this.roll),
            this.aoaDeg,
            lockState,
            normX,
            normY,
            leadNx,
            leadNy,
            hasLead,
          );
        }
      }
    }
  }

  private applyAircraftTransform() {
    if (!this.rig) return;
    this.rig.root.position.set(this.pos.x, this.pos.y + (this.onGround ? this.suspensionOffset : 0), this.pos.z);
    this.rig.root.rotation.order = 'YXZ';
    this.rig.root.rotation.set(this.pitch, this.yaw, this.roll);
  }

  private animateControlSurfaces(dt: number, pitchCmd: number, rollCmd: number, yawCmd: number) {
    if (!this.rig) return;
    const c = this.rig.controls;

    // Propeller / turbofan spin gated strictly by actual engine RPM (stationary when OFF!)
    const rpmSpeed = this.engineRpm * 76;
    if (c.extraPropellers && c.extraPropellers.length > 0) {
      for (const prop of c.extraPropellers) {
        prop.rotation.z += rpmSpeed * dt;
      }
    } else if (c.propeller) {
      c.propeller.rotation.z += rpmSpeed * dt;
    }

    const targetDiscOp = THREE.MathUtils.clamp((this.engineRpm - 0.32) * 1.25, 0, 0.85);
    if (c.extraPropDiscs && c.extraPropDiscs.length > 0) {
      for (const disc of c.extraPropDiscs) {
        disc.rotation.z -= rpmSpeed * 0.4 * dt;
        const mat = disc.material as THREE.MeshBasicMaterial;
        mat.opacity = THREE.MathUtils.damp(mat.opacity, targetDiscOp, 6, dt);
      }
    } else if (c.propDisc) {
      c.propDisc.rotation.z -= rpmSpeed * 0.4 * dt;
      const mat = c.propDisc.material as THREE.MeshBasicMaterial;
      mat.opacity = THREE.MathUtils.damp(mat.opacity, targetDiscOp, 6, dt);
    }
    for (const fan of c.fans) fan.rotation.z += rpmSpeed * dt;

    // Smooth aileron, flap, elevator, canard, rudder deflection
    const ailAngle = rollCmd * 0.38;
    if (c.leftAileron) c.leftAileron.rotation.x = THREE.MathUtils.damp(c.leftAileron.rotation.x, ailAngle, 12, dt);
    if (c.rightAileron) c.rightAileron.rotation.x = THREE.MathUtils.damp(c.rightAileron.rotation.x, -ailAngle, 12, dt);

    const flapAngle = -this.flapsTransition * 0.62;
    if (c.leftFlap) c.leftFlap.rotation.x = THREE.MathUtils.damp(c.leftFlap.rotation.x, flapAngle, 8, dt);
    if (c.rightFlap) c.rightFlap.rotation.x = THREE.MathUtils.damp(c.rightFlap.rotation.x, flapAngle, 8, dt);

    const elevAngle = -pitchCmd * 0.36;
    if (c.leftElevator) c.leftElevator.rotation.x = THREE.MathUtils.damp(c.leftElevator.rotation.x, elevAngle, 12, dt);
    if (c.rightElevator) c.rightElevator.rotation.x = THREE.MathUtils.damp(c.rightElevator.rotation.x, elevAngle, 12, dt);

    const canardAngle = pitchCmd * 0.42;
    if (c.leftCanard) c.leftCanard.rotation.x = THREE.MathUtils.damp(c.leftCanard.rotation.x, canardAngle, 14, dt);
    if (c.rightCanard) c.rightCanard.rotation.x = THREE.MathUtils.damp(c.rightCanard.rotation.x, canardAngle, 14, dt);

    const rudAngle = yawCmd * 0.34 - rollCmd * 0.14;
    if (c.rudder) c.rudder.rotation.y = THREE.MathUtils.damp(c.rudder.rotation.y, rudAngle, 12, dt);
    if (c.rudder2) c.rudder2.rotation.y = THREE.MathUtils.damp(c.rudder2.rotation.y, rudAngle, 12, dt);

    // Retractable landing gear + animated gear bay doors
    const targetGear = this.gearDown ? 1 : 0;
    this.gearTransition = THREE.MathUtils.damp(this.gearTransition, targetGear, 4.2, dt);
    for (const gg of c.gearGroups) {
      gg.rotation.x = (1 - this.gearTransition) * (Math.PI * 0.52);
      gg.visible = this.gearTransition > 0.08;
    }
    const doorOpen = this.gearTransition > 0.06 ? THREE.MathUtils.clamp(this.gearTransition * 1.4, 0, 1) : 0;
    c.gearDoors.forEach((door, i) => {
      const sign = i % 2 === 0 ? -1 : 1;
      door.rotation.z = THREE.MathUtils.damp(door.rotation.z, sign * doorOpen * 1.35, 8, dt);
    });

    // Animated upper-wing spoilers / airbrakes
    this.spoilersTransition = THREE.MathUtils.damp(this.spoilersTransition, this.spoilersActive ? 1 : 0, 8, dt);
    for (const sp of c.spoilers) {
      sp.rotation.x = this.spoilersTransition * 0.72;
    }

    // Animated F-4E arresting tailhook
    this.tailhookTransition = THREE.MathUtils.damp(this.tailhookTransition, this.tailhookDown ? 1 : 0, 6.5, dt);
    if (c.tailhook) {
      c.tailhook.rotation.x = this.tailhookTransition * 0.56;
    }

    // Cockpit moving control stick/yoke & throttle lever
    if (c.cockpitStick) {
      c.cockpitStick.rotation.x = THREE.MathUtils.damp(c.cockpitStick.rotation.x, pitchCmd * 0.24, 14, dt);
      c.cockpitStick.rotation.z = THREE.MathUtils.damp(c.cockpitStick.rotation.z, -rollCmd * 0.32, 14, dt);
    }
    if (c.cockpitThrottle) {
      c.cockpitThrottle.rotation.x = THREE.MathUtils.damp(c.cockpitThrottle.rotation.x, 0.38 - this.throttle * 0.85, 10, dt);
    }

    // Variable exhaust nozzles & progressive afterburner plumes (>65% glow, >85% full crackle/flame)
    const abActive = this.rig.spec.hasAfterburner && this.throttle > 0.65;
    const abPower = abActive ? (this.throttle - 0.65) / 0.35 : 0;
    const nozzleScale = 0.88 + this.throttle * 0.14 + abPower * 0.18;
    for (const noz of c.nozzles) {
      noz.scale.set(nozzleScale, nozzleScale, 1);
    }
    if (c.vectorNozzles && c.vectorNozzles.length > 0) {
      const vecPitch = pitchCmd * 0.30;
      for (const vn of c.vectorNozzles) {
        vn.rotation.x = THREE.MathUtils.damp(vn.rotation.x, vecPitch, 14, dt);
      }
    }

    const flicker = 0.88 + Math.random() * 0.24;
    c.afterburners.forEach((ab, idx) => {
      ab.visible = abActive;
      if (abActive) {
        const boostLen = this.throttle > 0.85 ? 1.45 : 0.9;
        ab.scale.set(0.75 + abPower * 0.38, 0.75 + abPower * 0.38, (0.35 + abPower * boostLen) * flicker);
        if (c.afterburnerLights[idx]) c.afterburnerLights[idx].intensity = (this.throttle > 0.85 ? 3.8 : 1.9) * abPower * flicker;
      } else if (c.afterburnerLights[idx]) {
        c.afterburnerLights[idx].intensity = 0;
      }
    });

    // Subtle navigation strobe blink
    const strobeOn = Math.floor(performance.now() / 650) % 2 === 0;
    c.navStrobes.forEach((s) => (s.visible = strobeOn));
  }

  private updateCamera(dt: number) {
    if (!this.rig) return;
    const spec = this.rig.spec;
    _euler.set(this.pitch, this.yaw, this.roll, 'YXZ');
    _quat.setFromEuler(_euler);
    _forward.set(0, 0, -1).applyQuaternion(_quat);
    _up.set(0, 1, 0).applyQuaternion(_quat);
    _right.set(1, 0, 0).applyQuaternion(_quat);

    const shakeX = (Math.random() - 0.5) * this.shakeIntensity * 0.85;
    const shakeY = (Math.random() - 0.5) * this.shakeIntensity * 0.85;

    const freeLooking = this.rightMouseDown || this.freeLookToggled;
    if (!freeLooking) {
      this.freeLookYaw = THREE.MathUtils.damp(this.freeLookYaw, 0, 7.5, dt);
      this.freeLookPitch = THREE.MathUtils.damp(this.freeLookPitch, 0, 7.5, dt);
    }

    if (this.cameraMode === 'cockpit') {
      const [ex, ey, ez] = spec.cockpitEye;
      _v1.set(ex + shakeX * 0.08, ey + shakeY * 0.08, ez).applyQuaternion(_quat).add(this.pos);
      this.camera.position.copy(_v1);
      // Apply pilot head free-look rotation seamlessly inside cockpit
      _euler.set(this.freeLookPitch * -0.85, this.freeLookYaw * 1.15, 0, 'YXZ');
      const headQuat = _quat.clone().multiply(new THREE.Quaternion().setFromEuler(_euler));
      this.camera.quaternion.copy(headQuat);
      const targetFov = 68 + Math.min(10, (this.speed / 500) * 10);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
      this.camera.updateProjectionMatrix();
    } else if (this.cameraMode === 'orbit') {
      const tx = this.pos.x + Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist;
      const ty = this.pos.y + Math.sin(this.orbitPitch) * this.orbitDist + 1.5;
      const tz = this.pos.z + Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist;
      _v2.set(tx, ty, tz);
      const groundAtCam = querySurfaceHeight(_v2.x, _v2.z).height + 2.2;
      if (_v2.y < groundAtCam) _v2.y = groundAtCam;

      this.camPos.lerp(_v2, 1 - Math.exp(-10 * dt));
      this.camLook.lerp(this.pos, 1 - Math.exp(-12 * dt));
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      this.camera.up.set(0, 1, 0);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 54, 5, dt);
      this.camera.updateProjectionMatrix();
    } else {
      // Elastic chase camera reacting to speed, G-load, shake & optional free-look pan
      const speedRatio = THREE.MathUtils.clamp(this.speed / Math.max(120, spec.maxSpeed), 0, 1);
      const gPullBack = Math.max(0, (this.gForce - 1) * 0.45);
      const desiredDist = spec.chaseDistance * (1 + speedRatio * 0.14 + gPullBack * 0.04);

      if (Math.abs(this.freeLookYaw) > 0.004 || Math.abs(this.freeLookPitch) > 0.004) {
        const yawWorld = this.yaw + this.freeLookYaw;
        const elev = THREE.MathUtils.clamp(0.18 + this.freeLookPitch, -0.32, 1.12);
        const fx = Math.sin(yawWorld) * Math.cos(elev) * desiredDist;
        const fy = Math.sin(elev) * desiredDist + spec.chaseHeight * 0.45;
        const fz = Math.cos(yawWorld) * Math.cos(elev) * desiredDist;
        _v2.set(this.pos.x + fx, this.pos.y + fy, this.pos.z + fz);
        _v1.copy(this.pos).add(_v3.set(0, 1.2, 0));
      } else {
        _v2
          .copy(this.pos)
          .addScaledVector(_forward, -desiredDist)
          .addScaledVector(_up, spec.chaseHeight * 0.68)
          .add(_v3.set(0, spec.chaseHeight * 0.34, 0));
        _v1.copy(this.pos).addScaledVector(_forward, 26);
      }

      // Keep chase cam above ocean/terrain
      const groundAtCam = querySurfaceHeight(_v2.x, _v2.z).height + 2.2;
      if (_v2.y < groundAtCam) _v2.y = groundAtCam;

      this.camPos.lerp(_v2, 1 - Math.exp(-8.5 * dt));
      this.camLook.lerp(_v1, 1 - Math.exp(-12 * dt));

      this.camera.position.copy(this.camPos).add(_v3.set(shakeX, shakeY, 0));
      this.camera.lookAt(this.camLook);
      this.camera.up.set(0, 1, 0);

      const targetFov = 58 + speedRatio * 14 + (this.throttle > 0.85 && spec.hasAfterburner ? 3.5 : 0);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  private updateWingTrails(dt: number) {
    if (!this.rig) return;
    this.rig.root.updateMatrixWorld(true);
    const active = !this.onGround && (this.gForce > 1.65 || this.speed > 260);
    const targetOpacity = active ? THREE.MathUtils.clamp((this.gForce - 1.45) * 0.35 + (this.speed > 260 ? 0.18 : 0), 0, 0.58) : 0;

    for (let i = 0; i < 2; i++) {
      const trail = this.wingTrails[i];
      trail.mat.opacity = THREE.MathUtils.damp(trail.mat.opacity, targetOpacity, 6, dt);
      const localTip = this.rig.wingtipLocal[i];
      if (!localTip) continue;
      _v1.copy(localTip).applyMatrix4(this.rig.root.matrixWorld);
      for (let k = trail.history.length - 1; k > 0; k--) {
        trail.history[k].copy(trail.history[k - 1]);
      }
      trail.history[0].copy(_v1);
      for (let k = 0; k < trail.history.length; k++) {
        trail.positions[k * 3] = trail.history[k].x;
        trail.positions[k * 3 + 1] = trail.history[k].y;
        trail.positions[k * 3 + 2] = trail.history[k].z;
      }
      trail.line.geometry.attributes.position.needsUpdate = true;
    }
  }

  private fireCannon(forward: THREE.Vector3, quat: THREE.Quaternion) {
    if (!this.rig) return;
    const spec = this.rig.spec;
    this.cannonCooldown = 1 / spec.cannonFireRate;
    this.cannonAmmo = Math.max(0, this.cannonAmmo - 1);
    this.gunHeat = Math.min(1, this.gunHeat + (spec.cannonDamage >= 12 ? 0.048 : 0.03));
    if (this.gunHeat >= 1) {
      this.gunOverheated = true;
    }
    this.audio.playCannonShot(spec.cannonDamage >= 12);

    this.rig.root.updateMatrixWorld(true);
    const muzzleIdx = this.cannonAmmo % Math.max(1, this.rig.muzzleLocal.length);
    const muzzleLocal = this.rig.muzzleLocal[muzzleIdx] || _v1.set(0, 0, -4);
    const spawnPos = muzzleLocal.clone().applyMatrix4(this.rig.root.matrixWorld);

    const mesh = new THREE.Mesh(this.tracerGeo, this.tracerMat);
    mesh.position.copy(spawnPos);
    mesh.quaternion.copy(quat);
    this.scene.add(mesh);

    const spread = 0.012 + this.gunHeat * 0.012;
    const vel = forward
      .clone()
      .add(new THREE.Vector3((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread))
      .multiplyScalar(this.speed + spec.cannonSpeed);

    this.tracers.push({ mesh, pos: spawnPos, vel, life: 1.6, damage: spec.cannonDamage });
  }

  private tryFireMissile() {
    if (!this.rig || !this.rig.spec.hasMissiles || this.missileAmmo <= 0 || this.missileCooldown > 0 || this.crashed) return;
    const spec = this.rig.spec;
    this.missileCooldown = 0.85;
    this.missileAmmo -= 1;
    this.audio.playMissileLaunch();

    this.rig.root.updateMatrixWorld(true);
    const pylonIdx = this.missileAmmo % Math.max(1, this.rig.missileLocal.length);
    const mLocal = this.rig.missileLocal[pylonIdx] || new THREE.Vector3(2, -0.5, 0);
    const spawnPos = mLocal.clone().applyMatrix4(this.rig.root.matrixWorld);

    _euler.set(this.pitch, this.yaw, this.roll, 'YXZ');
    _quat.setFromEuler(_euler);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(_quat);

    const g = new THREE.Group();
    const body = new THREE.Mesh(this.missileBodyGeo, this.missileBodyMat);
    g.add(body);
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 1.8, 8),
      new THREE.MeshBasicMaterial({ color: 0xfb923c }),
    );
    flame.rotation.x = Math.PI / 2;
    flame.position.z = 2.2;
    g.add(flame);
    g.position.copy(spawnPos);
    g.quaternion.copy(_quat);
    this.scene.add(g);

    this.missiles.push({
      mesh: g,
      pos: spawnPos,
      vel: fwd.multiplyScalar(this.speed + 120),
      targetId: this.lockedTargetId && this.lockProgress >= 0.85 ? this.lockedTargetId : null,
      speed: spec.missileSpeed,
      turnRate: spec.missileTurnRate,
      life: 9.0,
      smokeTimer: 0,
      prevLos: null,
    });
  }

  private updateTargetLock(dt: number, forward: THREE.Vector3) {
    if (!this.rig?.spec.hasMissiles) {
      this.lockedTargetId = null;
      this.lockProgress = 0;
      return;
    }

    let bestId: string | null = null;
    let bestAngle = 0.28; // ~16 deg lock cone
    for (const t of this.targets) {
      if (!t.alive) continue;
      _v1.copy(t.position).sub(this.pos);
      const dist = _v1.length();
      if (dist > 5500 || dist < 60) continue;
      _v1.normalize();
      const angle = Math.acos(THREE.MathUtils.clamp(forward.dot(_v1), -1, 1));
      if (angle < bestAngle) {
        bestAngle = angle;
        bestId = t.id;
      }
    }

    if (bestId && bestId === this.lockedTargetId) {
      this.lockProgress = Math.min(1, this.lockProgress + dt * 0.95);
    } else if (bestId) {
      this.lockedTargetId = bestId;
      this.lockProgress = 0.2;
    } else {
      this.lockedTargetId = null;
      this.lockProgress = 0;
    }
  }

  private updateTargets(dt: number) {
    for (const t of this.targets) {
      if (!t.alive) {
        t.respawnTimer -= dt;
        if (t.respawnTimer <= 0) {
          t.alive = true;
          t.hp = t.maxHp;
          t.mesh.visible = true;
        }
        continue;
      }

      if (t.kind === 'air') {
        t.prevPos.copy(t.position);
        // Tactical AI state machine: patrol -> evade when missile/player closes in -> break turn
        const distToPlayer = t.position.distanceTo(this.pos);
        const missileTargeting = this.missiles.some((m) => m.targetId === t.id);
        if ((missileTargeting || distToPlayer < 850 || t.hp < t.maxHp * 0.75) && t.evadeTimer <= 0) {
          t.aiState = missileTargeting ? 'evade' : 'break';
          t.evadeTimer = 3.2 + Math.random() * 2.2;
          t.evadeDir = Math.random() > 0.5 ? 1 : -1;
        }
        if (t.evadeTimer > 0) {
          t.evadeTimer -= dt;
          if (t.evadeTimer <= 0) t.aiState = 'patrol';
        }

        const speedMul = t.aiState === 'evade' ? 1.65 : t.aiState === 'break' ? 1.35 : 1.0;
        const dirSign = t.aiState === 'patrol' ? Math.sign(t.orbitSpeed) : t.evadeDir;
        t.orbitAngle += Math.abs(t.orbitSpeed) * speedMul * dirSign * dt;

        const radOffset = t.aiState === 'evade' ? Math.sin(t.evadeTimer * 2.6) * 140 : 0;
        const nx = t.center.x + Math.cos(t.orbitAngle) * (t.orbitRadius + radOffset);
        const nz = t.center.z + Math.sin(t.orbitAngle) * (t.orbitRadius + radOffset);
        const dx = nx - t.position.x;
        const dz = nz - t.position.z;
        const altJink = t.aiState === 'evade'
          ? Math.sin(t.evadeTimer * 3.1) * 95
          : t.aiState === 'break'
          ? Math.cos(t.evadeTimer * 1.8) * 60
          : Math.sin(t.orbitAngle * 2) * 28;
        t.position.set(nx, Math.max(220, t.altitude + altJink), nz);
        t.velocity.copy(t.position).sub(t.prevPos).divideScalar(Math.max(0.008, dt));
        t.mesh.position.copy(t.position);
        t.mesh.rotation.y = Math.atan2(-dx, -dz);
        const targetBank = t.aiState === 'evade' ? dirSign * 0.92 : t.aiState === 'break' ? dirSign * 0.68 : dirSign * 0.35;
        t.mesh.rotation.z = THREE.MathUtils.damp(t.mesh.rotation.z, targetBank, 5, dt);
        t.mesh.rotation.x = THREE.MathUtils.damp(t.mesh.rotation.x, THREE.MathUtils.clamp(t.velocity.y * 0.004, -0.35, 0.35), 4, dt);
      }

      if (t.hp < t.maxHp * 0.65) {
        t.smokeTimer -= dt;
        if (t.smokeTimer <= 0) {
          t.smokeTimer = 0.14;
          this.spawnSmoke(t.position, 5, 2.2);
        }
      }
    }
  }

  private updateNeutralTraffic(dt: number) {
    const strobeOn = Math.floor(performance.now() / 700) % 2 === 0;
    for (const c of this.neutralTraffic) {
      const target = c.route[c.wpIndex];
      _v1.copy(target).sub(c.position);
      const dist = _v1.length();
      if (dist < 140) {
        c.wpIndex = (c.wpIndex + 1) % c.route.length;
      } else {
        _v1.divideScalar(dist);
        c.position.addScaledVector(_v1, c.speed * dt);
        const desiredYaw = Math.atan2(-_v1.x, -_v1.z);
        const diff = Math.atan2(Math.sin(desiredYaw - c.yaw), Math.cos(desiredYaw - c.yaw));
        c.yaw += diff * Math.min(1, dt * 1.4);
        c.mesh.position.copy(c.position);
        c.mesh.rotation.y = c.yaw;
        c.mesh.rotation.z = THREE.MathUtils.clamp(-diff * 0.5, -0.32, 0.32);
      }
      c.strobe.visible = strobeOn;
    }
  }

  private updateProjectiles(dt: number) {
    // Ballistic tracers with gravity drop & metallic hit marker feedback
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= dt;
      tr.vel.y -= 9.81 * dt;
      tr.pos.addScaledVector(tr.vel, dt);
      tr.mesh.position.copy(tr.pos);
      let hit = false;
      for (const t of this.targets) {
        if (!t.alive) continue;
        if (tr.pos.distanceToSquared(t.position) <= t.hitRadius * t.hitRadius) {
          this.audio.playHitMarker();
          this.damageTarget(t, tr.damage, false);
          this.spawnExplosion(tr.pos, 0.32);
          hit = true;
          break;
        }
      }
      if (hit || tr.life <= 0) {
        this.scene.remove(tr.mesh);
        this.tracers.splice(i, 1);
      }
    }

    // Homing missiles with Proportional Navigation (PN) guidance
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.life -= dt;
      let targetPos: THREE.Vector3 | null = null;
      if (m.targetId) {
        const tgt = this.targets.find((t) => t.id === m.targetId && t.alive);
        if (tgt) targetPos = tgt.position;
      }
      if (targetPos) {
        const los = _v1.copy(targetPos).sub(m.pos).normalize();
        const curDir = _v2.copy(m.vel).normalize();
        if (m.prevLos) {
          // Proportional navigation: turn proportional to line-of-sight angular rate
          const losRate = _v3.copy(los).sub(m.prevLos).divideScalar(Math.max(0.004, dt));
          const navCmd = los.clone().addScaledVector(losRate, 0.24).normalize();
          curDir.lerp(navCmd, Math.min(1, m.turnRate * 1.15 * dt)).normalize();
        } else {
          curDir.lerp(los, Math.min(1, m.turnRate * dt)).normalize();
        }
        if (!m.prevLos) m.prevLos = los.clone();
        else m.prevLos.copy(los);
        m.vel.copy(curDir).multiplyScalar(m.speed);
      } else {
        _v2.copy(m.vel).normalize();
        m.vel.copy(_v2).multiplyScalar(Math.min(m.speed, m.vel.length() + 450 * dt));
      }

      m.pos.addScaledVector(m.vel, dt);
      m.mesh.position.copy(m.pos);
      m.mesh.lookAt(_v3.copy(m.pos).add(m.vel));
      m.mesh.rotateY(Math.PI);

      m.smokeTimer -= dt;
      if (m.smokeTimer <= 0) {
        m.smokeTimer = 0.025;
        this.spawnSmoke(m.pos, 2.8, 1.15);
      }

      let hit = false;
      for (const t of this.targets) {
        if (!t.alive) continue;
        if (m.pos.distanceToSquared(t.position) <= (t.hitRadius + 11) * (t.hitRadius + 11)) {
          this.damageTarget(t, 120, true);
          hit = true;
          break;
        }
      }

      if (hit || m.life <= 0 || m.pos.y <= 0) {
        if (!hit && m.pos.y <= 0) {
          this.spawnExplosion(m.pos, 1.1);
          this.spawnShockRing(m.pos, _quat, 6);
        }
        this.scene.remove(m.mesh);
        this.missiles.splice(i, 1);
      }
    }
  }

  private damageTarget(t: TargetEntity, dmg: number, fromMissile = false) {
    t.hp -= dmg;
    if (fromMissile) {
      this.spawnExplosion(t.position, 1.1);
      this.spawnShockRing(t.position, this.camera.quaternion, 8);
    } else {
      this.spawnExplosion(t.position, 0.42);
    }
    if (t.hp <= 0) {
      t.alive = false;
      t.mesh.visible = false;
      t.respawnTimer = 24;
      this.score += t.kind === 'air' ? 250 : 400;
      this.kills += 1;
      if (this.activeMissionId === 'air_combat' && !this.missionCompleted && t.kind === 'air') {
        this.missionProgress = Math.min(this.missionTotal, this.missionProgress + 1);
        if (this.missionProgress >= this.missionTotal) {
          this.missionCompleted = true;
          this.audio.playMissionComplete();
        }
      }
      this.audio.playExplosion();
      this.spawnExplosion(t.position, 2.5);
      this.spawnShockRing(t.position, this.camera.quaternion, 12);
      if (this.lockedTargetId === t.id) {
        this.lockedTargetId = null;
        this.lockProgress = 0;
      }
    }
  }

  private triggerCrash(reason: string) {
    if (this.crashed) return;
    this.crashed = true;
    this.crashReason = reason;
    this.hp = 0;
    this.speed = 0;
    this.throttle = 0;
    this.audio.playExplosion();
    this.spawnExplosion(this.pos, 2.6);
    this.emitHud();
  }

  private spawnSmoke(origin: THREE.Vector3, endScale: number, maxLife: number) {
    if (this.particles.length > 140) return;
    const mat = new THREE.MeshBasicMaterial({
      map: this.smokeTex,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(this.particleGeo, mat);
    mesh.position.copy(origin);
    this.scene.add(mesh);
    this.particles.push({
      mesh,
      vel: new THREE.Vector3((Math.random() - 0.5) * 4, 2 + Math.random() * 4, (Math.random() - 0.5) * 4),
      life: maxLife,
      maxLife,
      startScale: 1.2,
      endScale,
    });
  }

  private spawnExplosion(origin: THREE.Vector3, scale: number) {
    const count = scale > 1.2 ? 12 : 4;
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 160) break;
      const mat = new THREE.MeshBasicMaterial({
        map: i % 3 === 0 ? this.smokeTex : this.fireTex,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: i % 3 === 0 ? THREE.NormalBlending : THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.copy(origin);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 38 * scale,
          (Math.random() - 0.2) * 34 * scale,
          (Math.random() - 0.5) * 38 * scale,
        ),
        life: 0.65 + Math.random() * 0.6,
        maxLife: 1.2,
        startScale: 4 * scale,
        endScale: 24 * scale,
      });
    }
  }

  private spawnShockRing(origin: THREE.Vector3, quat: THREE.Quaternion, radius: number) {
    const geo = new THREE.RingGeometry(radius * 0.72, radius * 0.96, 32);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(origin);
    mesh.quaternion.copy(quat);
    this.scene.add(mesh);
    this.shockRings.push({ mesh, life: 0.85, maxLife: 0.85 });
  }

  private updateParticles(dt: number) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      const frac = 1 - p.life / p.maxLife;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.quaternion.copy(this.camera.quaternion);
      const s = THREE.MathUtils.lerp(p.startScale, p.endScale, frac);
      p.mesh.scale.set(s, s, 1);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - frac) * 0.75;
    }

    for (let i = this.shockRings.length - 1; i >= 0; i--) {
      const r = this.shockRings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        r.mesh.geometry.dispose();
        (r.mesh.material as THREE.Material).dispose();
        this.shockRings.splice(i, 1);
        continue;
      }
      const frac = 1 - r.life / r.maxLife;
      const sc = 1 + frac * 5.2;
      r.mesh.scale.set(sc, sc, 1);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - frac) * 0.65;
    }
  }

  private computeIls(): IlsIndicator {
    const sites = Object.values(SURFACE_SITES);
    let nearest = sites[0];
    let bestDist = Infinity;
    for (const s of sites) {
      const d = Math.hypot(s.x - this.pos.x, s.z - this.pos.z);
      if (d < bestDist) {
        bestDist = d;
        nearest = s;
      }
    }

    const dx = nearest.x - this.pos.x;
    const dz = nearest.z - this.pos.z;
    const bearingDeg = ((THREE.MathUtils.radToDeg(Math.atan2(-dx, -dz)) % 360) + 360) % 360;
    const rwyHdg = ((THREE.MathUtils.radToDeg(nearest.heading) % 360) + 360) % 360;

    // Cross-track localizer error relative to runway centerline
    const cos = Math.cos(nearest.heading);
    const sin = Math.sin(nearest.heading);
    const crossTrack = (this.pos.x - nearest.x) * cos - (this.pos.z - nearest.z) * sin;
    const localizer = THREE.MathUtils.clamp(crossTrack / Math.max(250, bestDist * 0.14), -1, 1);

    // 3.5-degree ideal glide slope
    const idealAlt = nearest.y + Math.max(0, bestDist - nearest.length * 0.4) * 0.068;
    const glideSlope = THREE.MathUtils.clamp((this.pos.y - idealAlt) / Math.max(60, bestDist * 0.08), -1, 1);

    return {
      active: bestDist < 8500,
      siteId: nearest.id,
      siteName: nearest.name,
      distanceNm: bestDist / 1852,
      distanceM: bestDist,
      headingDeg: rwyHdg,
      bearingDeg,
      localizer,
      glideSlope,
      aligned: Math.abs(localizer) < 0.22 && Math.abs(glideSlope) < 0.24,
    };
  }

  private computeTargetProjections(): TargetProjection[] {
    if (this.phase !== 'flight') return [];
    const out: TargetProjection[] = [];
    for (const t of this.targets) {
      if (!t.alive) continue;
      const dist = this.pos.distanceTo(t.position);
      if (dist > 9000) continue;
      _v1.copy(t.position).project(this.camera);
      const visible = _v1.z > -1 && _v1.z < 1 && Math.abs(_v1.x) < 1.05 && Math.abs(_v1.y) < 1.05;
      const isTarget = this.lockedTargetId === t.id;
      let leadX: number | undefined;
      let leadY: number | undefined;
      let leadVisible = false;
      if (this.rig?.spec.hasCannon && t.kind === 'air' && dist < 2500) {
        const tof = dist / Math.max(260, this.speed + this.rig.spec.cannonSpeed);
        _v2.copy(t.position).addScaledVector(t.velocity, tof);
        _v2.y += 0.5 * 9.81 * tof * tof;
        _v2.project(this.camera);
        if (_v2.z > -1 && _v2.z < 1 && Math.abs(_v2.x) < 1.05 && Math.abs(_v2.y) < 1.05) {
          leadX = (_v2.x * 0.5 + 0.5) * 100;
          leadY = (-_v2.y * 0.5 + 0.5) * 100;
          leadVisible = true;
        }
      }
      out.push({
        id: t.id,
        name: t.name,
        kind: t.kind,
        x: (_v1.x * 0.5 + 0.5) * 100,
        y: (-_v1.y * 0.5 + 0.5) * 100,
        visible,
        distance: dist,
        hpRatio: Math.max(0, t.hp / t.maxHp),
        locked: isTarget && this.lockProgress >= 1,
        locking: isTarget && this.lockProgress < 1,
        lockProgress: isTarget ? this.lockProgress : 0,
        inRange: dist < 5500,
        leadX,
        leadY,
        leadVisible,
      });
    }
    return out;
  }

  private computeRadarContacts(): RadarContact[] {
    const range = 4500;
    const contacts: RadarContact[] = [];
    const cos = Math.cos(-this.yaw);
    const sin = Math.sin(-this.yaw);

    const project = (wx: number, wz: number) => {
      const rx = wx - this.pos.x;
      const rz = wz - this.pos.z;
      const dx = (rx * cos - rz * sin) / range;
      const dz = (rx * sin + rz * cos) / range;
      return { dx, dz, inside: dx * dx + dz * dz <= 0.96 };
    };

    for (const s of Object.values(SURFACE_SITES)) {
      const p = project(s.x, s.z);
      if (p.inside) {
        contacts.push({
          id: s.id,
          dx: p.dx,
          dz: p.dz,
          kind: s.type === 'carrier' ? 'carrier' : 'runway',
          label: s.type === 'carrier' ? 'CVN-77' : s.id.toUpperCase().slice(0, 3),
        });
      }
    }

    for (const t of this.targets) {
      if (!t.alive) continue;
      const p = project(t.position.x, t.position.z);
      if (p.inside) {
        contacts.push({
          id: t.id,
          dx: p.dx,
          dz: p.dz,
          kind: t.kind,
          label: t.name,
          locked: this.lockedTargetId === t.id,
        });
      }
    }

    for (const c of this.neutralTraffic) {
      const p = project(c.position.x, c.position.z);
      if (p.inside) {
        contacts.push({
          id: c.id,
          dx: p.dx,
          dz: p.dz,
          kind: 'neutral',
          label: c.label,
        });
      }
    }

    return contacts;
  }

  private emitHud() {
    if (this.disposed || !this.rig) return;
    const spec = this.rig.spec;
    const mach = this.speed / 340;
    const hdg = (((-THREE.MathUtils.radToDeg(this.yaw)) % 360) + 360) % 360;
    const stalling = !this.onGround && this.speed < spec.vStall;

    let warningText = '';
    if (this.crashed) warningText = this.crashReason;
    else if (this.engineState === 'off' && this.onGround) warningText = 'MOTOR APAGADO · ENCENDER (I)';
    else if (this.engineState === 'starting') warningText = 'ENCENDIENDO MOTOR...';
    else if (this.parkingBrake && this.onGround) warningText = 'FRENO PUESTO · SOLTAR (P)';
    else if (stalling) warningText = 'PÉRDIDA DE SUSTENTACIÓN';
    else if (this.onGround && this.speed >= spec.vRotate) warningText = 'ROTACIÓN (S / ↓)';
    else if (!this.onGround && this.pos.y < 140 && this.vertSpeed < -25) warningText = 'TIRAR ARRIBA (PULL UP)';
    else if (mach >= 1.0) warningText = 'SUPERSÓNICO';

    const lockState: FlightHudData['lockState'] = !spec.hasMissiles
      ? 'none'
      : this.lockedTargetId && this.lockProgress >= 1
      ? 'locked'
      : this.lockedTargetId
      ? 'acquiring'
      : 'none';

    // Project Mouse Aim world direction & aircraft nose boresight onto viewport %
    this.camera.updateMatrixWorld();
    _euler.set(this.pitch, this.yaw, this.roll, 'YXZ');
    _quat.setFromEuler(_euler);
    _forward.set(0, 0, -1).applyQuaternion(_quat);

    _v1.copy(this.pos).addScaledVector(_forward, 1200).project(this.camera);
    const noseScreenX = _v1.z <= 1 ? THREE.MathUtils.clamp((_v1.x * 0.5 + 0.5) * 100, 4, 96) : 50;
    const noseScreenY = _v1.z <= 1 ? THREE.MathUtils.clamp((-_v1.y * 0.5 + 0.5) * 100, 6, 94) : 50;

    const freeLookActive = this.rightMouseDown || this.freeLookToggled;
    const touchJoystickActive = this.touchInput.active && this.touchMode === 'joy';
    let aimScreenX = 50;
    let aimScreenY = 50;
    let aimClamped = false;

    if (this.hasMouseCursorAim && !freeLookActive && !touchJoystickActive && !this.wasManualOverride && this.cameraMode !== 'orbit') {
      // Exact 1:1 pixel lock to the real mouse cursor NDC position (zero HUD/aspect offset)
      aimScreenX = (this.mouseNdcX * 0.5 + 0.5) * 100;
      aimScreenY = (-this.mouseNdcY * 0.5 + 0.5) * 100;
    } else {
      const aimDir = _v2.set(0, 0, -1).applyEuler(_euler.set(this.aimPitch, this.aimYaw, 0, 'YXZ')).normalize();
      _v3.copy(this.pos).addScaledVector(aimDir, 1200).project(this.camera);
      let ax = _v3.x;
      let ay = _v3.y;
      if (_v3.z > 1) {
        ax = -ax;
        ay = -ay;
        const m = Math.hypot(ax, ay) || 1;
        ax = (ax / m) * 0.9;
        ay = (ay / m) * 0.86;
        aimClamped = true;
      } else if (Math.abs(ax) > 0.92 || Math.abs(ay) > 0.88) {
        ax = THREE.MathUtils.clamp(ax, -0.92, 0.92);
        ay = THREE.MathUtils.clamp(ay, -0.88, 0.88);
        aimClamped = true;
      }
      aimScreenX = (ax * 0.5 + 0.5) * 100;
      aimScreenY = (-ay * 0.5 + 0.5) * 100;
    }

    // Detect target inside forward aim cone (especially emphasized on F-16C / F-4E / P-51D)
    let inAimCone = false;
    if (spec.hasCannon || spec.hasMissiles) {
      for (const t of this.targets) {
        if (!t.alive) continue;
        _v1.copy(t.position).sub(this.pos);
        const dist = _v1.length();
        if (dist > 4500) continue;
        _v1.divideScalar(dist || 1);
        if (_v1.dot(_forward) > 0.962) {
          inAimCone = true;
          break;
        }
      }
    }
    this.aimConeTarget = inAimCone;

    const mouseAimVisible =
      this.instructorEnabled &&
      this.cameraMode !== 'orbit' &&
      !freeLookActive &&
      !this.crashed &&
      !touchJoystickActive;

    this.onHudUpdate({
      phase: this.phase,
      aircraftId: spec.id,
      aircraftName: spec.name,
      speedKt: this.speed * 1.94384,
      speedKmh: this.speed * 3.6,
      altFt: Math.max(0, this.pos.y * 3.28084),
      altM: Math.max(0, this.pos.y),
      throttlePct: this.throttle * 100,
      mach,
      gForce: this.gForce,
      aoaDeg: this.aoaDeg,
      hp: Math.round(this.hp),
      maxHp: spec.maxHp,
      gearDown: this.gearDown,
      gearTransition: this.gearTransition,
      retractableGear: spec.retractableGear,
      flapsLevel: this.flapsLevel,
      onGround: this.onGround,
      groundSiteName: this.groundSiteName,
      canRotate: this.onGround && this.speed >= spec.vRotate * (1 - this.flapsTransition * 0.14),
      vRotateKt: spec.vRotate * (1 - this.flapsTransition * 0.14) * 1.94384,
      stalling,
      supersonic: mach >= 1.0,
      afterburnerActive: spec.hasAfterburner && this.throttle > 0.85,
      headingDeg: hdg,
      pitchDeg: THREE.MathUtils.radToDeg(this.pitch),
      rollDeg: THREE.MathUtils.radToDeg(this.roll),
      climbFpm: this.vertSpeed * 196.85,
      cameraMode: this.cameraMode,
      cannonAmmo: this.cannonAmmo,
      maxCannonAmmo: spec.cannonAmmo,
      gunHeat: this.gunHeat,
      gunOverheated: this.gunOverheated,
      missileAmmo: this.missileAmmo,
      maxMissileAmmo: spec.missileAmmo,
      hasCannon: spec.hasCannon,
      hasMissiles: spec.hasMissiles,
      score: this.score,
      kills: this.kills,
      crashed: this.crashed,
      crashReason: this.crashReason,
      braking: this.keys.has('KeyX') || this.keys.has('ControlLeft') || this.keys.has('ControlRight'),
      ils: this.computeIls(),
      targets: this.computeTargetProjections(),
      radarContacts: this.computeRadarContacts(),
      muted: this.audio.isMuted(),
      lockState,
      warningText,
      engineState: this.engineState,
      engineRpmPct: Math.round(this.engineRpm * 100),
      parkingBrake: this.parkingBrake,
      activeMissionId: this.activeMissionId,
      mission: this.computeMissionStatus(),
      instructorEnabled: this.instructorEnabled,
      instructorState: this.instructorState,
      freeLookActive,
      mouseAimVisible,
      aimScreenX,
      aimScreenY,
      aimClamped,
      noseScreenX,
      noseScreenY,
      aimConeTarget: this.aimConeTarget,
      touchJoystickActive,
      weather: this.weather,
      fuelPct: this.fuel,
      spoilersActive: this.spoilersActive,
      hasTailhook: Boolean(this.rig.controls.tailhook),
      tailhookDown: this.tailhookDown,
      arrestedWire: this.arrestedWire,
      turbulenceActive: this.weather === 'overcast' && !this.onGround,
    });
  }

  private onMissionTouchdown(kind: 'water' | 'runway' | 'carrier' | 'island' | 'mountain', siteName: string) {
    if (this.missionCompleted || !this.missionTookOff) return;
    if (this.activeMissionId === 'free' && (kind === 'runway' || kind === 'carrier')) {
      this.missionProgress = 1;
      this.missionCompleted = true;
      this.audio.playMissionComplete();
    } else if (this.activeMissionId === 'commercial_route' && kind === 'runway') {
      if (siteName.includes('Costa Sur') || siteName.includes('Loma Verde')) {
        if (!this.missionVisitedSites.has(siteName)) {
          this.missionVisitedSites.add(siteName);
          this.missionProgress = this.missionVisitedSites.size;
          if (this.missionProgress >= this.missionTotal) {
            this.missionCompleted = true;
            this.audio.playMissionComplete();
          }
        }
      }
    } else if (this.activeMissionId === 'carrier_ops' && kind === 'carrier' && this.missionCarrierLoopDone) {
      this.missionProgress = 2;
      this.missionCompleted = true;
      this.audio.playMissionComplete();
    }
  }

  private updateMissionLogic(dt: number, mach: number) {
    // Animate active checkpoint ring pulsing scale
    const pulse = 1 + Math.sin(performance.now() * 0.004) * 0.04;
    this.missionGateMeshes.forEach((g) => g.scale.setScalar(pulse));

    if (this.missionCompleted) return;

    if (this.activeMissionId === 'canyon_run') {
      const wp = CANYON_WAYPOINTS[this.missionProgress];
      if (wp && this.pos.distanceTo(_v1.set(wp[0], wp[1], wp[2])) < 86) {
        const doneGate = this.missionGateMeshes[this.missionProgress];
        if (doneGate) doneGate.visible = false;
        this.missionProgress += 1;
        this.audio.playHitMarker();
        const nextGate = this.missionGateMeshes[this.missionProgress];
        if (nextGate) {
          const mat = nextGate.material as THREE.MeshBasicMaterial;
          mat.color.setHex(0xf59e0b);
          mat.opacity = 0.92;
        }
        if (this.missionProgress >= this.missionTotal) {
          this.missionCompleted = true;
          this.audio.playMissionComplete();
        }
      }
    } else if (this.activeMissionId === 'carrier_ops' && !this.missionCarrierLoopDone) {
      if (this.pos.distanceTo(_v1.set(CARRIER_CIRCUIT_POINT[0], CARRIER_CIRCUIT_POINT[1], CARRIER_CIRCUIT_POINT[2])) < 140) {
        this.missionCarrierLoopDone = true;
        this.missionProgress = 1;
        if (this.missionGateMeshes[0]) this.missionGateMeshes[0].visible = false;
        this.audio.playHitMarker();
      }
    } else if (this.activeMissionId === 'mach_run') {
      if (this.pos.y >= 9000 && mach >= 2.5) {
        this.missionProgress = Math.min(1, this.missionProgress + dt * 0.35);
        if (this.missionProgress >= 1) {
          this.missionCompleted = true;
          this.audio.playMissionComplete();
        }
      }
    }
  }

  private getMissionTarget(): { x: number; y: number; z: number; label: string } | null {
    if (this.missionCompleted) return null;
    if (this.activeMissionId === 'canyon_run') {
      const wp = CANYON_WAYPOINTS[this.missionProgress];
      return wp ? { x: wp[0], y: wp[1], z: wp[2], label: `Puerta ${this.missionProgress + 1}/${this.missionTotal}` } : null;
    }
    if (this.activeMissionId === 'carrier_ops') {
      if (!this.missionCarrierLoopDone) {
        return { x: CARRIER_CIRCUIT_POINT[0], y: CARRIER_CIRCUIT_POINT[1], z: CARRIER_CIRCUIT_POINT[2], label: 'Punto de retorno' };
      }
      const c = SURFACE_SITES.carrier;
      return { x: c.x, y: c.y, z: c.z, label: 'Apontar CVN-77' };
    }
    if (this.activeMissionId === 'commercial_route') {
      const civil = SURFACE_SITES.civil;
      const airf = SURFACE_SITES.airfield;
      if (!this.missionVisitedSites.has(civil.name)) {
        return { x: civil.x, y: civil.y, z: civil.z, label: 'Costa Sur' };
      }
      return { x: airf.x, y: airf.y, z: airf.z, label: 'Loma Verde' };
    }
    if (this.activeMissionId === 'air_combat') {
      let best: TargetEntity | null = null;
      let bestD = Infinity;
      for (const t of this.targets) {
        if (!t.alive || t.kind !== 'air') continue;
        const d = this.pos.distanceTo(t.position);
        if (d < bestD) {
          bestD = d;
          best = t;
        }
      }
      return best ? { x: best.position.x, y: best.position.y, z: best.position.z, label: best.name } : null;
    }
    return null;
  }

  private computeMissionStatus(): MissionHudStatus {
    const def = MISSIONS_BY_ID[this.activeMissionId];
    const tgt = this.getMissionTarget();
    let objectiveText = def.subtitle;
    if (this.missionCompleted) objectiveText = '¡Misión completada!';
    else if (this.activeMissionId === 'canyon_run') objectiveText = `Puerta ${Math.min(this.missionProgress + 1, this.missionTotal)} de ${this.missionTotal}`;
    else if (this.activeMissionId === 'commercial_route') objectiveText = tgt ? `Destino: ${tgt.label}` : 'Aterriza en destino';
    else if (this.activeMissionId === 'carrier_ops') objectiveText = this.missionCarrierLoopDone ? 'Regresa y aponta en CVN-77' : 'Cruza la baliza de retorno';
    else if (this.activeMissionId === 'air_combat') objectiveText = `Drones derribados: ${this.missionProgress}/${this.missionTotal}`;
    else if (this.activeMissionId === 'mach_run') objectiveText = 'Sube > 9.000 m y supera Mach 2.5';
    else if (this.activeMissionId === 'free') objectiveText = this.missionTookOff ? 'Completa un aterrizaje suave' : 'Enciende, despega y aterriza';

    let distanceM = 0;
    let bearingDeg = 0;
    let relBearingDeg = 0;
    let targetDx = 0;
    let targetDz = 0;
    if (tgt) {
      const rx = tgt.x - this.pos.x;
      const rz = tgt.z - this.pos.z;
      distanceM = Math.hypot(rx, rz);
      bearingDeg = ((THREE.MathUtils.radToDeg(Math.atan2(-rx, -rz)) % 360) + 360) % 360;
      const hdg = (((-THREE.MathUtils.radToDeg(this.yaw)) % 360) + 360) % 360;
      relBearingDeg = ((bearingDeg - hdg + 540) % 360) - 180;

      const cos = Math.cos(-this.yaw);
      const sin = Math.sin(-this.yaw);
      const dx = (rx * cos - rz * sin) / Math.max(4500, distanceM * 1.15);
      const dz = (rx * sin + rz * cos) / Math.max(4500, distanceM * 1.15);
      targetDx = dx;
      targetDz = dz;
    }

    return {
      id: def.id,
      title: def.title,
      objectiveText,
      progress: this.missionProgress,
      total: this.missionTotal,
      completed: this.missionCompleted,
      hasTarget: tgt !== null,
      distanceM,
      bearingDeg,
      relBearingDeg,
      targetDx,
      targetDz,
    };
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    window.removeEventListener('blur', this.onWindowBlur);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('webglcontextlost', this.onContextLost);

    this.clearProjectiles();
    this.rig?.dispose();
    this.world.dispose();
    this.hangar.dispose();
    this.smokeTex.dispose();
    this.fireTex.dispose();
    this.particleGeo.dispose();
    this.tracerGeo.dispose();
    this.tracerMat.dispose();
    this.missileBodyGeo.dispose();
    this.missileBodyMat.dispose();
    this.envTexture.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (dom.parentNode) {
      dom.remove();
    }
  }
}

import type * as THREE from 'three';

export type AircraftId =
  | 'cessna'
  | 'b737'
  | 'b777'
  | 'p51d'
  | 'c130'
  | 'f4e'
  | 'fa18'
  | 'f16c'
  | 'a10'
  | 'typhoon'
  | 'f22'
  | 'sr71';

export type AircraftForwardAxis = '+X' | '-X' | '+Z' | '-Z';

export type HangarCategory = 'all' | 'civil' | 'classic_transport' | 'naval' | 'superiority_stealth';

export type SpawnSiteId =
  | 'civil'
  | 'commercial'
  | 'airfield'
  | 'military'
  | 'carrier'
  | 'military_long';

export type AppPhase = 'hangar' | 'flight';
export type CameraMode = 'chase' | 'cockpit' | 'orbit';
export type EngineSoundType =
  | 'piston_light'
  | 'piston_heavy'
  | 'turboprop_heavy'
  | 'turbofan'
  | 'turbofan_heavy'
  | 'jet_afterburner'
  | 'sr71_j58';
export type EngineStartupPhase = 'off' | 'starting' | 'running';
export type MissionId = 'free' | 'commercial_route' | 'canyon_run' | 'air_combat' | 'carrier_ops' | 'mach_run';
export type InstructorState = 'active' | 'aoa_limit' | 'override' | 'off';
export type WeatherMode = 'day' | 'sunset' | 'night' | 'overcast';

export interface MissionDefinition {
  id: MissionId;
  title: string;
  subtitle: string;
  objective: string;
  recommendedLabel: string;
  recommendedAircraft: AircraftId[];
  defaultAircraft: AircraftId;
  difficulty: 'Fácil' | 'Media' | 'Difícil';
  accent: string;
}

export interface MissionHudStatus {
  id: MissionId;
  title: string;
  objectiveText: string;
  progress: number;
  total: number;
  completed: boolean;
  hasTarget: boolean;
  distanceM: number;
  bearingDeg: number;
  relBearingDeg: number;
  targetDx: number; // radar normalized -1..1
  targetDz: number;
}

export interface TouchInputState {
  active: boolean;
  pitch: number; // -1..1 (+ nose up, - nose down)
  roll: number; // -1..1 (+ right, - left)
  throttle: number | null; // 0..1 when slider touched
  firing: boolean;
}

export interface AircraftSpec {
  id: AircraftId;
  name: string;
  shortName: string;
  role: string;
  category: string;
  spawnSite: SpawnSiteId;
  spawnLabel: string;
  description: string;
  registration: string;
  modelUrl: string;
  modelForwardAxis?: AircraftForwardAxis;
  dracoDecoderPath?: string;
  // Dimensions / camera
  length: number;
  wingspan: number;
  chaseDistance: number;
  chaseHeight: number;
  hangarDistance: number;
  cockpitEye: [number, number, number];
  wheelContactY: number; // local Y of lowest wheel tire bottom (negative)
  // Flight physics (SI units: m/s, m/s^2, rad/s)
  mass: number;
  maxThrust: number; // N (normalized scaling via mass)
  maxSpeed: number; // m/s
  maxMach: number;
  vRotate: number; // m/s rotation speed (nose can lift only above this)
  vStall: number; // m/s
  wingLiftFactor: number;
  dragFactor: number;
  pitchRate: number; // rad/s
  rollRate: number; // rad/s
  yawRate: number; // rad/s
  groundAccel: number; // m/s^2 at 100% throttle
  brakeDecel: number; // m/s^2
  turnAgility: number; // 0.3..1.2
  inertia: number; // response damping (higher = heavier)
  maxG: number;
  maxHp: number;
  // Gear & weapons
  retractableGear: boolean;
  hasCannon: boolean;
  cannonLabel: string;
  cannonAmmo: number;
  cannonFireRate: number; // shots/sec
  cannonDamage: number;
  cannonSpeed: number;
  hasMissiles: boolean;
  missileAmmo: number;
  missileSpeed: number;
  missileTurnRate: number;
  // Audio / visual style
  soundType: EngineSoundType;
  afterburnerColor: number;
  hasAfterburner: boolean;
  cruiseMachNote: string;
  rangeNote: string;
  accentColor: string;
  // Stats 0..100 for Hangar comparison
  stats: {
    speed: number;
    agility: number;
    armor: number;
    firepower: number;
  };
}

export interface SurfaceSite {
  id: SpawnSiteId;
  name: string;
  type: 'airport' | 'carrier';
  x: number;
  z: number;
  y: number; // deck or tarmac Y elevation
  heading: number; // radians, direction aircraft faces on spawn (0 = -Z)
  length: number;
  width: number;
  spawnOffsetBack: number; // meters back from center toward start of runway
}

export interface MountainCollider {
  name: string;
  x: number;
  z: number;
  baseY: number;
  baseRadius: number;
  height: number;
  // Smooth radial profile helper: returns surface Y at (px, pz)
}

export interface TargetProjection {
  id: string;
  name: string;
  kind: 'air' | 'sea';
  x: number; // 0..1 screen NDC mapped to %
  y: number;
  visible: boolean;
  distance: number; // meters
  hpRatio: number;
  locked: boolean;
  locking: boolean;
  lockProgress: number; // 0..1
  inRange: boolean;
  leadX?: number;
  leadY?: number;
  leadVisible?: boolean;
}

export interface IlsIndicator {
  active: boolean;
  siteId: SpawnSiteId;
  siteName: string;
  distanceNm: number;
  distanceM: number;
  headingDeg: number;
  bearingDeg: number;
  localizer: number; // -1..1 (left/right deviation)
  glideSlope: number; // -1..1 (below/above ideal 3 deg path)
  aligned: boolean;
}

export interface RadarContact {
  id: string;
  dx: number; // normalized -1..1 relative to aircraft heading
  dz: number;
  kind: 'air' | 'sea' | 'runway' | 'carrier' | 'neutral';
  label: string;
  locked?: boolean;
}

export interface FlightHudData {
  phase: AppPhase;
  aircraftId: AircraftId;
  aircraftName: string;
  speedKt: number;
  speedKmh: number;
  altFt: number;
  altM: number;
  throttlePct: number;
  mach: number;
  gForce: number;
  aoaDeg: number;
  hp: number;
  maxHp: number;
  gearDown: boolean;
  gearTransition: number;
  retractableGear: boolean;
  flapsLevel: 0 | 1 | 2;
  onGround: boolean;
  groundSiteName: string;
  canRotate: boolean;
  vRotateKt: number;
  stalling: boolean;
  supersonic: boolean;
  afterburnerActive: boolean;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  climbFpm: number;
  cameraMode: CameraMode;
  cannonAmmo: number;
  maxCannonAmmo: number;
  gunHeat: number; // 0..1
  gunOverheated: boolean;
  missileAmmo: number;
  maxMissileAmmo: number;
  hasCannon: boolean;
  hasMissiles: boolean;
  score: number;
  kills: number;
  crashed: boolean;
  crashReason: string;
  braking: boolean;
  ils: IlsIndicator;
  targets: TargetProjection[];
  radarContacts: RadarContact[];
  muted: boolean;
  lockState: 'none' | 'acquiring' | 'locked';
  warningText: string;
  engineState: EngineStartupPhase;
  engineRpmPct: number;
  parkingBrake: boolean;
  activeMissionId: MissionId;
  mission: MissionHudStatus;
  // War Thunder-style Mouse Aim & Virtual Instructor telemetry
  instructorEnabled: boolean;
  instructorState: InstructorState;
  freeLookActive: boolean;
  mouseAimVisible: boolean;
  aimScreenX: number; // 0..100 viewport %
  aimScreenY: number; // 0..100 viewport %
  aimClamped: boolean;
  noseScreenX: number; // 0..100 viewport %
  noseScreenY: number; // 0..100 viewport %
  aimConeTarget: boolean; // target inside forward fighter aim cone
  touchJoystickActive: boolean;
  // Weather, fuel, ground spoilers & carrier tailhook
  weather: WeatherMode;
  fuelPct: number;
  spoilersActive: boolean;
  hasTailhook: boolean;
  tailhookDown: boolean;
  arrestedWire: boolean;
  turbulenceActive: boolean;
}

export interface ControlSurfaceRefs {
  leftAileron?: THREE.Object3D;
  rightAileron?: THREE.Object3D;
  leftFlap?: THREE.Object3D;
  rightFlap?: THREE.Object3D;
  leftElevator?: THREE.Object3D;
  rightElevator?: THREE.Object3D;
  leftCanard?: THREE.Object3D;
  rightCanard?: THREE.Object3D;
  rudder?: THREE.Object3D;
  rudder2?: THREE.Object3D;
  propeller?: THREE.Object3D;
  propDisc?: THREE.Mesh;
  canopy?: THREE.Object3D;
  extraPropellers?: THREE.Object3D[];
  extraPropDiscs?: THREE.Mesh[];
  fans: THREE.Object3D[];
  gearGroups: THREE.Object3D[];
  gearDoors: THREE.Object3D[];
  tailhook?: THREE.Object3D;
  spoilers: THREE.Object3D[];
  nozzles: THREE.Object3D[];
  vectorNozzles?: THREE.Object3D[];
  afterburners: THREE.Mesh[];
  afterburnerLights: THREE.PointLight[];
  navStrobes: THREE.Mesh[];
  cockpitGroup: THREE.Group;
  cockpitStick?: THREE.Object3D;
  cockpitThrottle?: THREE.Object3D;
  cockpitLight?: THREE.PointLight;
  cockpitCanvas?: HTMLCanvasElement;
  cockpitCtx?: CanvasRenderingContext2D;
  cockpitTexture?: THREE.CanvasTexture;
  hudCanvas?: HTMLCanvasElement;
  hudCtx?: CanvasRenderingContext2D;
  hudTexture?: THREE.CanvasTexture;
}

export interface AircraftRig {
  root: THREE.Group;
  model: THREE.Group;
  spec: AircraftSpec;
  controls: ControlSurfaceRefs;
  wingtipLocal: THREE.Vector3[];
  muzzleLocal: THREE.Vector3[];
  missileLocal: THREE.Vector3[];
  dispose: () => void;
}

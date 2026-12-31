import * as THREE from 'three';
import { SURFACE_SITES } from './worldConfig';
import {
  createCarrierDeckTexture,
  createHangarFloorTexture,
  createOceanBumpTexture,
  createRunwayTexture,
  createSoftRadialTexture,
  createTerrainTexture,
  type PbrTextureSet,
} from '../aircraft/textures';
import type { MountainCollider, SurfaceSite } from '../types';

export interface IslandPlate {
  name: string;
  x: number;
  z: number;
  radiusX: number;
  radiusZ: number;
  elevation: number;
  rotation: number;
}

export interface PapiArray {
  site: SurfaceSite;
  lights: THREE.Mesh[]; // 4 PAPI lamps left-to-right (farther left = steeper threshold)
  materials: THREE.MeshBasicMaterial[];
}

export interface WorldData {
  group: THREE.Group;
  oceanMesh: THREE.Mesh;
  oceanMat: THREE.MeshPhysicalMaterial;
  oceanBump: THREE.CanvasTexture;
  cloudsGroup: THREE.Group;
  cloudMat: THREE.MeshLambertMaterial;
  skyMesh: THREE.Mesh;
  skyUniforms: {
    uSunDir: { value: THREE.Vector3 };
    uZenith: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uGround: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uStars: { value: number };
  };
  terminalGlass: THREE.MeshStandardMaterial;
  papiArrays: PapiArray[];
  updatePapi: (playerPos: THREE.Vector3) => void;
  carrierGroup: THREE.Group;
  islands: IslandPlate[];
  mountains: MountainCollider[];
  sites: SurfaceSite[];
  sunDir: THREE.Vector3;
  dispose: () => void;
}

export interface HangarData {
  group: THREE.Group;
  turntable: THREE.Group;
  contactShadow: THREE.Mesh;
  wheelShadows: THREE.Mesh[];
  dispose: () => void;
}

export const ISLANDS: IslandPlate[] = [
  { name: 'Isla Costa Sur', x: -1600, z: 1800, radiusX: 620, radiusZ: 760, elevation: 7.4, rotation: 0.08 },
  { name: 'Isla Bahía Azul', x: 400, z: 2400, radiusX: 880, radiusZ: 1450, elevation: 11.4, rotation: 0 },
  { name: 'Loma Verde', x: -2900, z: -400, radiusX: 680, radiusZ: 740, elevation: 13.4, rotation: Math.PI * 0.25 },
  { name: 'Península Norte', x: 2340, z: -1300, radiusX: 1150, radiusZ: 2150, elevation: 14.4, rotation: 0 },
  { name: 'Archipiélago Este', x: 3200, z: 1400, radiusX: 680, radiusZ: 540, elevation: 10, rotation: 0.4 },
  { name: 'Islote Oeste', x: -2800, z: -2600, radiusX: 620, radiusZ: 580, elevation: 9, rotation: -0.2 },
];

export const MOUNTAINS: MountainCollider[] = [
  // Carefully placed well clear of every runway centerline & approach path
  { name: 'Pico Águila', x: 1150, z: -2100, baseY: 0, baseRadius: 540, height: 560 },
  { name: 'Monte Centinela', x: 1220, z: 850, baseY: 0, baseRadius: 440, height: 430 },
  { name: 'Cumbre Alta', x: 3480, z: -1150, baseY: 14, baseRadius: 470, height: 610 },
  { name: 'Volcán del Sur', x: -2350, z: 2350, baseY: 7, baseRadius: 360, height: 360 },
  { name: 'Cresta Loma Verde', x: -3550, z: -850, baseY: 13, baseRadius: 380, height: 390 },
  { name: 'Peñasco del Este', x: 3250, z: 1450, baseY: 10, baseRadius: 400, height: 440 },
  { name: 'Aguja Norte', x: -2850, z: -2650, baseY: 9, baseRadius: 410, height: 420 },
  { name: 'Roca Gris', x: -850, z: -420, baseY: 0, baseRadius: 310, height: 270 },
  { name: 'Sierra Marina', x: 1650, z: 3200, baseY: 0, baseRadius: 450, height: 460 },
  // Twin ridges framing the dramatic NW Canyon Run valley (corridor along x≈-1200..-1900, z≈-1380..-2780)
  { name: 'Muralla Oeste I', x: -1780, z: -1480, baseY: 0, baseRadius: 340, height: 390 },
  { name: 'Muralla Oeste II', x: -2140, z: -2060, baseY: 0, baseRadius: 390, height: 450 },
  { name: 'Muralla Oeste III', x: -2360, z: -2660, baseY: 0, baseRadius: 360, height: 420 },
  { name: 'Muralla Este I', x: -940, z: -1740, baseY: 0, baseRadius: 330, height: 370 },
  { name: 'Muralla Este II', x: -1160, z: -2320, baseY: 0, baseRadius: 360, height: 430 },
  { name: 'Muralla Este III', x: -1380, z: -2880, baseY: 0, baseRadius: 340, height: 400 },
];

/** Deterministic ridged trig-fractal displacement shared 1:1 between visual mesh & collision */
function ridgeDetail(wx: number, wz: number): number {
  const n1 = Math.sin(wx * 0.0085 + wz * 0.0052) * Math.cos(wz * 0.0079 - wx * 0.0041);
  const n2 = Math.sin(wx * 0.0175 - wz * 0.0142 + 1.3) * Math.cos(wx * 0.011 + wz * 0.016);
  const r1 = 1 - Math.abs(n1); // sharp ridge crests
  const r2 = 1 - Math.abs(n2);
  return 0.68 + 0.28 * (r1 * r1) + 0.14 * r2;
}

/** Exact mountain height matching rendered geometry (no invisible distant collision box) */
export function mountainSurfaceY(m: MountainCollider, px: number, pz: number): number {
  const dx = px - m.x;
  const dz = pz - m.z;
  const distSq = dx * dx + dz * dz;
  if (distSq >= m.baseRadius * m.baseRadius) return -9999;
  const dist = Math.sqrt(distSq);
  const t = 1 - dist / m.baseRadius;
  // Elliptical shoulder + sharp ridge spurs using world coords for natural rock silhouettes
  const angle = Math.atan2(dz, dx);
  const spur = 1 + 0.14 * Math.sin(angle * 3 + m.x * 0.01) + 0.09 * Math.cos(angle * 5 - m.z * 0.01);
  const baseProfile = Math.pow(Math.max(0, t), 1.32) * spur;
  const ridged = baseProfile * ridgeDetail(px, pz);
  // Smooth falloff to zero strictly at the base perimeter
  const edgeFade = Math.min(1, t * 4.5);
  return m.baseY + m.height * ridged * edgeFade;
}

/** Checks if (px, pz) is inside a rotated rectangle centered at (cx, cz) */
function pointInSiteRect(site: SurfaceSite, px: number, pz: number, padX = 0, padZ = 0): boolean {
  const dx = px - site.x;
  const dz = pz - site.z;
  const cos = Math.cos(site.heading);
  const sin = Math.sin(site.heading);
  // Rotate world delta into site local frame
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  return Math.abs(lx) <= site.width * 0.5 + padX && Math.abs(lz) <= site.length * 0.5 + padZ;
}

export interface SurfaceQuery {
  height: number;
  kind: 'water' | 'runway' | 'carrier' | 'island' | 'mountain';
  name: string;
}

export function querySurfaceHeight(x: number, z: number): SurfaceQuery {
  // 1) Exact runway & carrier decks
  for (const key of Object.keys(SURFACE_SITES) as Array<keyof typeof SURFACE_SITES>) {
    const site = SURFACE_SITES[key];
    if (pointInSiteRect(site, x, z, site.type === 'carrier' ? 4 : 10, site.type === 'carrier' ? 4 : 16)) {
      return {
        height: site.y,
        kind: site.type === 'carrier' ? 'carrier' : 'runway',
        name: site.name,
      };
    }
  }

  let bestH = 0;
  let bestKind: SurfaceQuery['kind'] = 'water';
  let bestName = 'Océano';

  // 2) Exact mountain cone collision matching visible mesh base
  for (const m of MOUNTAINS) {
    const my = mountainSurfaceY(m, x, z);
    if (my > bestH) {
      bestH = my;
      bestKind = 'mountain';
      bestName = m.name;
    }
  }

  // 3) Flat island plateaus
  for (const isl of ISLANDS) {
    const dx = x - isl.x;
    const dz = z - isl.z;
    const cos = Math.cos(isl.rotation);
    const sin = Math.sin(isl.rotation);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const norm = Math.sqrt((lx * lx) / (isl.radiusX * isl.radiusX) + (lz * lz) / (isl.radiusZ * isl.radiusZ));
    if (norm < 1.0) {
      const h = norm < 0.84 ? isl.elevation : isl.elevation * (1 - (norm - 0.84) / 0.16);
      if (h > bestH) {
        bestH = h;
        bestKind = 'island';
        bestName = isl.name;
      }
    }
  }

  return { height: bestH, kind: bestKind, name: bestName };
}

function buildSkyDome(sunDir: THREE.Vector3) {
  const geo = new THREE.SphereGeometry(24000, 32, 20);
  const skyUniforms = {
    uSunDir: { value: sunDir.clone().normalize() },
    uZenith: { value: new THREE.Color('#255c99') },
    uHorizon: { value: new THREE.Color('#b8d5eb') },
    uGround: { value: new THREE.Color('#476b87') },
    uSunColor: { value: new THREE.Color('#fff2d4') },
    uStars: { value: 0.0 },
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunColor;
      uniform float uStars;
      varying vec3 vWorldDir;
      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = dir.y;
        vec3 col;
        if (h >= 0.0) {
          float t = pow(clamp(h, 0.0, 1.0), 0.52);
          col = mix(uHorizon, uZenith, t);
        } else {
          col = mix(uHorizon, uGround, clamp(-h * 3.0, 0.0, 1.0));
        }
        float sunAmt = max(dot(dir, uSunDir), 0.0);
        float sunFactor = step(0.01, dot(uSunColor, uSunColor));
        col += uSunColor * pow(sunAmt, 14.0) * 0.30 * sunFactor;
        col += uSunColor * smoothstep(0.9983, 0.9995, sunAmt) * 1.45 * sunFactor;
        if (uStars > 0.01 && h > 0.04) {
          float st = hash(floor(dir * 260.0));
          float star = smoothstep(0.9965, 0.9998, st) * smoothstep(0.04, 0.25, h);
          col += vec3(0.85, 0.92, 1.0) * star * uStars * 1.1;
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return { mesh: new THREE.Mesh(geo, mat), uniforms: skyUniforms };
}

function buildControlTower(height: number, wallMat: THREE.Material, roofMat: THREE.Material, glassMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(10, height, 10), wallMat);
  shaft.position.y = height * 0.5;
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  g.add(shaft);

  const cab = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 6.2, 6.5, 8), glassMat);
  cab.position.y = height + 3.2;
  g.add(cab);

  const roof = new THREE.Mesh(new THREE.CylinderGeometry(9.4, 8.8, 1.6, 8), roofMat);
  roof.position.y = height + 7.1;
  roof.castShadow = true;
  g.add(roof);

  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.45, 9, 6), roofMat);
  antenna.position.y = height + 12.2;
  g.add(antenna);

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.65, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xef4444 }),
  );
  beacon.position.y = height + 16.9;
  g.add(beacon);

  return g;
}

function buildHangarBuilding(w: number, h: number, d: number, wallMat: THREE.Material, roofMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  body.position.y = h * 0.5;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const roof = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.5, w * 0.5, d, 16, 1, false, 0, Math.PI), roofMat);
  roof.rotation.z = Math.PI / 2;
  roof.rotation.y = Math.PI / 2;
  roof.scale.set(0.32, 1, 1);
  roof.position.y = h;
  roof.castShadow = true;
  g.add(roof);

  const door = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 0.72, h * 0.78),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7, metalness: 0.4 }),
  );
  door.position.set(0, h * 0.39, d * 0.5 + 0.15);
  g.add(door);
  return g;
}

function buildRunwayLights(site: SurfaceSite): THREE.Group {
  const g = new THREE.Group();
  const edgeGeo = new THREE.SphereGeometry(0.7, 6, 6);
  const whiteMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
  const greenMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
  const redMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const amberMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });

  const steps = Math.max(8, Math.floor(site.length / 80));
  for (let i = 0; i <= steps; i++) {
    const z = -site.length * 0.5 + (i / steps) * site.length;
    const isNearEnd = Math.abs(z) > site.length * 0.38;
    const mat = isNearEnd ? amberMat : whiteMat;
    const l = new THREE.Mesh(edgeGeo, mat);
    l.position.set(-site.width * 0.5 - 1.5, 0.7, z);
    const r = l.clone();
    r.position.x = site.width * 0.5 + 1.5;
    g.add(l, r);
  }

  // Threshold green & end red bars
  for (let i = -3; i <= 3; i++) {
    const x = i * (site.width / 8);
    const sLight = new THREE.Mesh(edgeGeo, greenMat);
    sLight.position.set(x, 0.75, site.length * 0.5 + 1);
    const eLight = new THREE.Mesh(edgeGeo, redMat);
    eLight.position.set(x, 0.75, -site.length * 0.5 - 1);
    g.add(sLight, eLight);
  }

  // ILS approach lead-in strobe poles south of threshold (+Z)
  for (let i = 1; i <= 6; i++) {
    const pole = new THREE.Mesh(new THREE.SphereGeometry(1.1, 6, 6), amberMat);
    pole.position.set(0, 1.6, site.length * 0.5 + i * 42);
    g.add(pole);
  }
  return g;
}

/** Real 4-lamp Precision Approach Path Indicator (PAPI) beside the runway touchdown zone */
function buildPapiArray(site: SurfaceSite): { group: THREE.Group; entry: PapiArray } {
  const group = new THREE.Group();
  const housingMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7, metalness: 0.35 });
  const lights: THREE.Mesh[] = [];
  const materials: THREE.MeshBasicMaterial[] = [];
  const sideX = -site.width * 0.5 - 12;
  const zPos = site.length * 0.34;

  for (let i = 0; i < 4; i++) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.5, 2.2), housingMat);
    const lx = sideX - i * 4.8;
    box.position.set(lx, 0.95, zPos);
    group.add(box);

    // First 2 white, last 2 red by default (ideal 3° glide slope)
    const mat = new THREE.MeshBasicMaterial({ color: i < 2 ? 0xf8fafc : 0xef4444 });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.05, 8, 8), mat);
    lamp.position.set(lx, 1.05, zPos + 1.0);
    group.add(lamp);
    lights.push(lamp);
    materials.push(mat);
  }

  return { group, entry: { site, lights, materials } };
}

function buildCarrier(site: SurfaceSite, deckTex: PbrTextureSet): THREE.Group {
  const carrier = new THREE.Group();
  carrier.position.set(site.x, 0, site.z);
  carrier.rotation.y = site.heading;

  const hullMat = new THREE.MeshStandardMaterial({ color: 0x3f4752, roughness: 0.72, metalness: 0.45 });
  const redBootMat = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.78, metalness: 0.2 });
  const deckMat = new THREE.MeshStandardMaterial({
    map: deckTex.map,
    bumpMap: deckTex.bumpMap,
    bumpScale: 0.08,
    roughnessMap: deckTex.roughnessMap,
    roughness: 0.88,
    metalness: 0.2,
  });
  const islandMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.65, metalness: 0.35 });
  const bridgeGlass = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2, metalness: 0.8 });

  // Lower hull + waterline red boot
  const boot = new THREE.Mesh(new THREE.BoxGeometry(44, 5, site.length * 0.92), redBootMat);
  boot.position.y = 1.5;
  carrier.add(boot);

  const hull = new THREE.Mesh(new THREE.BoxGeometry(50, 17, site.length * 0.94), hullMat);
  hull.position.y = 12.2;
  hull.castShadow = true;
  hull.receiveShadow = true;
  carrier.add(hull);

  // Flared flight deck sitting exactly at y = site.y (22m)
  const deck = new THREE.Mesh(new THREE.BoxGeometry(site.width + 6, 1.8, site.length + 6), deckMat);
  deck.position.y = site.y - 0.9;
  deck.receiveShadow = true;
  carrier.add(deck);

  // Bow ramp taper
  const bow = new THREE.Mesh(new THREE.ConeGeometry(28, 32, 4), hullMat);
  bow.rotation.x = -Math.PI / 2;
  bow.rotation.z = Math.PI / 4;
  bow.scale.set(1, 1, 0.52);
  bow.position.set(0, 13.5, -site.length * 0.52);
  carrier.add(bow);

  // Detailed multi-tier Starboard Island superstructure
  const island = new THREE.Group();
  island.position.set(site.width * 0.40, site.y, -12);
  const darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x2a333e, roughness: 0.58, metalness: 0.5 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(11.5, 16, 46), islandMat);
  base.position.y = 8;
  base.castShadow = true;
  base.receiveShadow = true;
  island.add(base);

  // Upper flight deck control level (Pri-Fly) + wraparound gallery balconies
  const tier2 = new THREE.Mesh(new THREE.BoxGeometry(10.5, 7, 26), islandMat);
  tier2.position.set(-0.4, 19.5, -6);
  tier2.castShadow = true;
  island.add(tier2);

  const balcony = new THREE.Mesh(new THREE.BoxGeometry(13.8, 0.8, 18), darkTrimMat);
  balcony.position.set(-1.1, 16.2, -8);
  island.add(balcony);

  const bridge = new THREE.Mesh(new THREE.BoxGeometry(13.2, 3.8, 15.5), bridgeGlass);
  bridge.position.set(-0.9, 18.6, -8.5);
  island.add(bridge);

  const priFly = new THREE.Mesh(new THREE.BoxGeometry(12.2, 3.2, 9.5), bridgeGlass);
  priFly.position.set(-0.7, 22.8, -5.5);
  island.add(priFly);

  // Hull pennant number '77' panel on island flank
  const hullBadge = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 5.2, 9.5),
    new THREE.MeshBasicMaterial({ color: 0xe2e8f0 }),
  );
  hullBadge.position.set(-5.85, 10.5, -4);
  island.add(hullBadge);

  // Twin angled radar masts + SPS radar bars + dome satcom antennas
  const mastMain = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.9, 24, 8), islandMat);
  mastMain.position.set(0.2, 31, 4);
  island.add(mastMain);

  const mastAft = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.15, 16, 8), darkTrimMat);
  mastAft.position.set(0.2, 26, 15);
  mastAft.rotation.x = 0.14;
  island.add(mastAft);

  const radarBar = new THREE.Mesh(new THREE.BoxGeometry(16, 1.5, 2.4), hullMat);
  radarBar.position.set(0.2, 39.5, 4);
  island.add(radarBar);

  const radarDish = new THREE.Mesh(new THREE.BoxGeometry(9.5, 2.8, 1.1), darkTrimMat);
  radarDish.position.set(0.2, 33, 16.5);
  island.add(radarDish);

  for (const dz of [-14, 10]) {
    const radome = new THREE.Mesh(new THREE.SphereGeometry(2.0, 12, 10), new THREE.MeshStandardMaterial({ color: 0xdbe2ea, roughness: 0.45 }));
    radome.position.set(1.2, 23.6, dz);
    island.add(radome);
  }

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.85, 8, 8), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  beacon.position.set(0.2, 43.4, 4);
  island.add(beacon);

  carrier.add(island);

  // Angled Jet Blast Deflectors (JBDs) behind catapult launch spots
  const jbdMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.65 });
  for (const jx of [-9.5, 8.2]) {
    const jbd = new THREE.Mesh(new THREE.BoxGeometry(9.5, 0.38, 6.2), jbdMat);
    jbd.position.set(jx, site.y + 0.18, 4);
    jbd.rotation.x = 0.08;
    carrier.add(jbd);
  }

  // Port stern LSO platform + optical landing system ("meatball") beacon
  const lsoPlat = new THREE.Mesh(new THREE.BoxGeometry(8.5, 1.1, 14), darkTrimMat);
  lsoPlat.position.set(-site.width * 0.5 - 3.6, site.y - 0.3, site.length * 0.25);
  carrier.add(lsoPlat);
  const meatballFrame = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.2, 0.6), new THREE.MeshBasicMaterial({ color: 0x111827 }));
  meatballFrame.position.set(-site.width * 0.5 - 2.6, site.y + 2.4, site.length * 0.14);
  carrier.add(meatballFrame);
  const meatballCore = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 8), new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
  meatballCore.position.set(-site.width * 0.5 - 2.6, site.y + 2.4, site.length * 0.14 + 0.35);
  carrier.add(meatballCore);

  // Deck edge perimeter lights
  const lightGeo = new THREE.SphereGeometry(0.65, 6, 6);
  const amberMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  const greenMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
  for (let i = 0; i <= 10; i++) {
    const z = -site.length * 0.48 + (i / 10) * site.length * 0.96;
    const lp = new THREE.Mesh(lightGeo, i === 10 ? greenMat : amberMat);
    lp.position.set(-site.width * 0.5 - 1, site.y + 0.7, z);
    const rp = lp.clone();
    rp.position.x = site.width * 0.5 + 1;
    carrier.add(lp, rp);
  }

  // 4 steel arresting cables across aft CVN-77 landing zone (functional hook target)
  const wireMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3, metalness: 0.85 });
  for (let i = 0; i < 4; i++) {
    const wire = new THREE.Mesh(new THREE.BoxGeometry(site.width * 0.86, 0.24, 0.32), wireMat);
    wire.position.set(0, site.y + 0.14, site.length * 0.18 + i * 16);
    carrier.add(wire);
  }

  // White stern wake foam trail
  const wakeMat = new THREE.MeshBasicMaterial({
    color: 0xe2e8f0,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const wake = new THREE.Mesh(new THREE.PlaneGeometry(46, 380), wakeMat);
  wake.rotation.x = -Math.PI / 2;
  wake.position.set(0, 0.25, site.length * 0.5 + 185);
  carrier.add(wake);

  return carrier;
}

export function buildWorld(anisotropy: number): WorldData {
  const group = new THREE.Group();
  const textureSets: PbrTextureSet[] = [];
  const extraTextures: THREE.Texture[] = [];

  const sunDir = new THREE.Vector3(0.55, 0.58, -0.6).normalize();
  const { mesh: skyMesh, uniforms: skyUniforms } = buildSkyDome(sunDir);
  group.add(skyMesh);
  const papiArrays: PapiArray[] = [];

  // Ocean with scrolling bump map & strong specular sun glint
  const oceanBump = createOceanBumpTexture(anisotropy);
  extraTextures.push(oceanBump);
  const oceanMat = new THREE.MeshPhysicalMaterial({
    color: 0x0a4870,
    roughness: 0.14,
    metalness: 0.22,
    bumpMap: oceanBump,
    bumpScale: 0.78,
    clearcoat: 0.88,
    clearcoatRoughness: 0.12,
    reflectivity: 0.9,
  });
  const oceanMesh = new THREE.Mesh(new THREE.PlaneGeometry(46000, 46000), oceanMat);
  oceanMesh.rotation.x = -Math.PI / 2;
  oceanMesh.position.y = 0;
  oceanMesh.receiveShadow = true;
  group.add(oceanMesh);

  // Shared terrain textures
  const grassTex = createTerrainTexture(anisotropy, 'grass');
  const rockTex = createTerrainTexture(anisotropy, 'rock');
  const runwayTex = createRunwayTexture(anisotropy, '36');
  const carrierTex = createCarrierDeckTexture(anisotropy);
  textureSets.push(grassTex, rockTex, runwayTex, carrierTex);

  const grassMat = new THREE.MeshStandardMaterial({
    map: grassTex.map,
    bumpMap: grassTex.bumpMap,
    bumpScale: 0.18,
    roughnessMap: grassTex.roughnessMap,
    roughness: 0.94,
    metalness: 0.02,
  });
  const sandMat = new THREE.MeshStandardMaterial({ color: 0xc2b28b, roughness: 0.95, metalness: 0.02 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.72, metalness: 0.12 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.58, metalness: 0.45 });
  const terminalGlass = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0c4a6e,
    emissiveIntensity: 0.45,
    roughness: 0.15,
    metalness: 0.78,
  });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.88, metalness: 0.05 });

  // Build islands with flat upper plateaus
  for (const isl of ISLANDS) {
    const islGroup = new THREE.Group();
    islGroup.position.set(isl.x, 0, isl.z);
    islGroup.rotation.y = isl.rotation;

    // Sandy beach ring
    const beach = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.06, 2.8, 32), sandMat);
    beach.scale.set(isl.radiusX, 1, isl.radiusZ);
    beach.position.y = 0.8;
    beach.receiveShadow = true;
    islGroup.add(beach);

    // Grass plateau top
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.95, isl.elevation, 32), grassMat);
    top.scale.set(isl.radiusX, 1, isl.radiusZ);
    top.position.y = isl.elevation * 0.5;
    top.receiveShadow = true;
    islGroup.add(top);

    group.add(islGroup);
  }

  // Build ridged procedural mountain meshes with altitude & slope vertex colors (exact 1:1 collision!)
  const terrainColorMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    bumpMap: rockTex.bumpMap,
    bumpScale: 0.42,
    roughnessMap: rockTex.roughnessMap,
    roughness: 0.92,
    metalness: 0.04,
  });

  const colSand = new THREE.Color('#c2b289');
  const colForest = new THREE.Color('#3c5c34');
  const colAlpineGrass = new THREE.Color('#5a7342');
  const colRock = new THREE.Color('#6b6660');
  const colDarkRock = new THREE.Color('#4d4a46');
  const colSnow = new THREE.Color('#f1f5f9');
  const tmpColor = new THREE.Color();

  for (const m of MOUNTAINS) {
    const seg = 34;
    const size = m.baseRadius * 2;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const wx = m.x + lx;
      const wz = m.z + lz;
      const h = mountainSurfaceY(m, wx, wz);
      // Tuck skirt slightly below water/ground outside circular perimeter so zero floating edges
      pos.setY(i, h > -1000 ? h : m.baseY - 4);
    }
    geo.computeVertexNormals();

    const norm = geo.attributes.normal;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const wx = m.x + pos.getX(i);
      const wy = pos.getY(i);
      const wz = m.z + pos.getZ(i);
      const ny = norm.getY(i); // 1 = flat, 0 = vertical cliff
      const elev = Math.max(0, wy - m.baseY);
      const jitter = Math.sin(wx * 0.031 + wz * 0.027) * 24;

      if (elev < 14) {
        tmpColor.copy(colSand).lerp(colForest, elev / 14);
      } else if (elev + jitter < 135) {
        const f = Math.min(1, (elev - 14) / 120);
        tmpColor.copy(colForest).lerp(colAlpineGrass, f);
        if (ny < 0.72) tmpColor.lerp(colRock, Math.min(1, (0.72 - ny) * 3.2));
      } else if (elev + jitter < 295 || m.height < 365) {
        const r = Math.min(1, (elev + jitter - 135) / 120);
        tmpColor.copy(colAlpineGrass).lerp(colRock, r);
        if (ny < 0.68) tmpColor.lerp(colDarkRock, Math.min(1, (0.68 - ny) * 2.5));
      } else {
        const s = Math.min(1, (elev + jitter - 295) / 85);
        tmpColor.copy(ny < 0.6 ? colDarkRock : colRock).lerp(colSnow, ny < 0.56 ? s * 0.35 : s);
      }

      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mesh = new THREE.Mesh(geo, terrainColorMat);
    mesh.position.set(m.x, 0, m.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // Runways, aprons, hangars, terminals, towers & approach lights
  const sites = Object.values(SURFACE_SITES);
  const runwayMat = new THREE.MeshStandardMaterial({
    map: runwayTex.map,
    bumpMap: runwayTex.bumpMap,
    bumpScale: 0.06,
    roughnessMap: runwayTex.roughnessMap,
    roughness: 0.88,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  for (const site of sites) {
    if (site.type === 'carrier') continue;

    const sg = new THREE.Group();
    sg.position.set(site.x, site.y, site.z);
    sg.rotation.y = site.heading;

    // Paved runway strip
    const rMesh = new THREE.Mesh(new THREE.BoxGeometry(site.width, 0.5, site.length), runwayMat);
    rMesh.position.y = -0.25;
    rMesh.receiveShadow = true;
    sg.add(rMesh);

    // Edge approach lights + dynamic 4-light PAPI glide-slope array
    sg.add(buildRunwayLights(site));
    const papi = buildPapiArray(site);
    sg.add(papi.group);
    papiArrays.push(papi.entry);

    // Side apron
    const apronW = site.id === 'commercial' ? 140 : 84;
    const apronL = site.id === 'commercial' ? 380 : 180;
    const apron = new THREE.Mesh(new THREE.BoxGeometry(apronW, 0.4, apronL), concreteMat);
    apron.position.set(site.width * 0.5 + apronW * 0.5 + 18, -0.22, site.id === 'civil' ? 60 : 0);
    apron.receiveShadow = true;
    sg.add(apron);

    // Hangars & control tower customized per site
    if (site.id === 'civil') {
      const h1 = buildHangarBuilding(32, 11, 26, wallMat, roofMat);
      h1.position.set(site.width * 0.5 + 78, 0, -20);
      h1.rotation.y = -Math.PI / 2;
      sg.add(h1);
      const h2 = buildHangarBuilding(28, 10, 24, wallMat, roofMat);
      h2.position.set(site.width * 0.5 + 78, 0, 50);
      h2.rotation.y = -Math.PI / 2;
      sg.add(h2);
      const tower = buildControlTower(28, wallMat, roofMat, terminalGlass);
      tower.position.set(site.width * 0.5 + 72, 0, -90);
      sg.add(tower);
    } else if (site.id === 'commercial') {
      // Modern airline passenger terminal + jetways
      const term = new THREE.Mesh(new THREE.BoxGeometry(62, 22, 260), wallMat);
      term.position.set(site.width * 0.5 + 146, 11, 0);
      term.castShadow = true;
      term.receiveShadow = true;
      sg.add(term);

      const glassBand = new THREE.Mesh(new THREE.BoxGeometry(63.2, 8.5, 246), terminalGlass);
      glassBand.position.set(site.width * 0.5 + 146, 13, 0);
      sg.add(glassBand);

      for (let i = -3; i <= 3; i++) {
        const jw = new THREE.Mesh(new THREE.BoxGeometry(36, 4.2, 5.2), roofMat);
        jw.position.set(site.width * 0.5 + 98, 9, i * 34);
        sg.add(jw);
      }

      const tower = buildControlTower(52, wallMat, roofMat, terminalGlass);
      tower.position.set(site.width * 0.5 + 146, 0, -175);
      sg.add(tower);
    } else if (site.id === 'airfield') {
      const h1 = buildHangarBuilding(34, 11, 28, new THREE.MeshStandardMaterial({ color: 0x4b5548, roughness: 0.85 }), roofMat);
      h1.position.set(site.width * 0.5 + 76, 0, -10);
      h1.rotation.y = -Math.PI / 2;
      sg.add(h1);
      const tower = buildControlTower(22, concreteMat, roofMat, terminalGlass);
      tower.position.set(site.width * 0.5 + 68, 0, -76);
      sg.add(tower);
    } else if (site.id === 'military') {
      // Hardened aircraft shelters + tall radar tower
      const milWall = new THREE.MeshStandardMaterial({ color: 0x525a52, roughness: 0.82, metalness: 0.2 });
      for (let i = 0; i < 3; i++) {
        const has = buildHangarBuilding(36, 13, 30, milWall, roofMat);
        has.position.set(-site.width * 0.5 - 64, 0, -180 + i * 110);
        has.rotation.y = Math.PI / 2;
        sg.add(has);
      }
      const tower = buildControlTower(40, milWall, roofMat, terminalGlass);
      tower.position.set(-site.width * 0.5 - 70, 0, -300);
      sg.add(tower);
    }

    group.add(sg);
  }

  // Carrier CVN-77
  const carrierGroup = buildCarrier(SURFACE_SITES.carrier, carrierTex);
  group.add(carrierGroup);

  // Instanced coastal trees scattered across islands clear of runways & mountains
  const treePositions: { x: number; y: number; z: number; s: number }[] = [];
  for (const isl of ISLANDS) {
    for (let i = 0; i < 110; i++) {
      const angle = (i / 110) * Math.PI * 2 + (i % 7) * 0.43;
      const rad = 0.42 + ((i * 37) % 100) / 100 * 0.4;
      const lx = Math.cos(angle) * isl.radiusX * rad;
      const lz = Math.sin(angle) * isl.radiusZ * rad;
      const cos = Math.cos(isl.rotation);
      const sin = Math.sin(isl.rotation);
      const wx = isl.x + lx * cos + lz * sin;
      const wz = isl.z - lx * sin + lz * cos;

      // Skip if near any runway
      let blocked = false;
      for (const s of sites) {
        if (s.type === 'carrier') continue;
        if (pointInSiteRect(s, wx, wz, 180, 120)) {
          blocked = true;
          break;
        }
      }
      for (const m of MOUNTAINS) {
        const d = Math.hypot(wx - m.x, wz - m.z);
        if (d < m.baseRadius * 0.85) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        treePositions.push({ x: wx, y: isl.elevation, z: wz, s: 0.78 + ((i * 19) % 100) / 100 * 0.65 });
      }
    }
  }

  if (treePositions.length > 0) {
    const trunkGeo = new THREE.CylinderGeometry(1.1, 1.5, 9, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x523a28, roughness: 0.92 });
    const crownGeo = new THREE.ConeGeometry(7.5, 22, 7);
    const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treePositions.length);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    treePositions.forEach((tp, idx) => {
      dummy.position.set(tp.x, tp.y + 4.5 * tp.s, tp.z);
      dummy.scale.set(tp.s, tp.s, tp.s);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(tp.x, tp.y + 15.5 * tp.s, tp.z);
      dummy.updateMatrix();
      crowns.setMatrixAt(idx, dummy.matrix);

      color.setHSL(0.28 + (idx % 5) * 0.012, 0.36, 0.24 + (idx % 4) * 0.04);
      crowns.setColorAt(idx, color);
    });
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    group.add(trunks, crowns);
  }

  // Volumetric-feeling layered clouds floating over the archipelago
  const cloudsGroup = new THREE.Group();
  const puffGeo = new THREE.IcosahedronGeometry(1, 1);
  const cloudMat = new THREE.MeshLambertMaterial({
    color: 0xf8fafc,
    transparent: true,
    opacity: 0.78,
  });

  const cloudCenters = [
    [-2200, 620, 800],
    [-400, 760, 1200],
    [1100, 680, 1500],
    [2600, 840, 200],
    [900, 920, -1400],
    [-1200, 720, -1200],
    [-2600, 860, -1800],
    [400, 1180, -300],
    [2100, 1260, -2400],
    [-1400, 1340, 2400],
    [3200, 760, 2200],
    [-3400, 680, 1400],
    [0, 1650, -3200],
    [1800, 1780, 3100],
  ];

  cloudCenters.forEach(([cx, cy, cz], ci) => {
    const cg = new THREE.Group();
    cg.position.set(cx, cy, cz);
    const puffCount = 5 + (ci % 3);
    for (let p = 0; p < puffCount; p++) {
      const puff = new THREE.Mesh(puffGeo, cloudMat);
      const px = (p - puffCount * 0.5) * 95 + ((ci * 17 + p * 31) % 40) - 20;
      const py = ((p * 23) % 36) - 12;
      const pz = ((ci * 11 + p * 19) % 70) - 35;
      puff.position.set(px, py, pz);
      const sx = 95 + ((p * 37 + ci * 13) % 80);
      const sy = 36 + ((p * 19) % 24);
      const sz = 75 + ((p * 29) % 60);
      puff.scale.set(sx, sy, sz);
      cg.add(puff);
    }
    cloudsGroup.add(cg);
  });
  group.add(cloudsGroup);

  const dispose = () => {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => m.dispose());
      }
    });
    textureSets.forEach((t) => t.dispose());
    extraTextures.forEach((t) => t.dispose());
  };

  // Dynamic PAPI update based on actual 3° approach angle from player to threshold
  const updatePapi = (playerPos: THREE.Vector3) => {
    for (const p of papiArrays) {
      const dist = Math.hypot(playerPos.x - p.site.x, playerPos.z - p.site.z);
      if (dist > 6500 || dist < 60) continue;
      const elev = Math.max(0, playerPos.y - p.site.y);
      const angleDeg = THREE.MathUtils.radToDeg(Math.atan2(elev, Math.max(60, dist - p.site.length * 0.34)));
      // Ideal 3° = 2 white / 2 red; >4° = 4 white (too high); <2° = 4 red (too low)
      const whiteCount = angleDeg >= 3.8 ? 4 : angleDeg >= 3.25 ? 3 : angleDeg >= 2.7 ? 2 : angleDeg >= 2.2 ? 1 : 0;
      p.materials.forEach((mat, i) => {
        mat.color.setHex(i < whiteCount ? 0xf8fafc : 0xef4444);
      });
    }
  };

  return {
    group,
    oceanMesh,
    oceanMat,
    oceanBump,
    cloudsGroup,
    cloudMat,
    skyMesh,
    skyUniforms,
    terminalGlass,
    papiArrays,
    updatePapi,
    carrierGroup,
    islands: ISLANDS,
    mountains: MOUNTAINS,
    sites,
    sunDir,
    dispose,
  };
}

/** Realistic bright sunlit aviation hangar showroom with open sky doorway & studio lighting */
export function buildHangarStage(anisotropy: number): HangarData {
  const group = new THREE.Group();
  const floorTex = createHangarFloorTexture(anisotropy);
  const shadowTex = createSoftRadialTexture('rgba(0,0,0,0.48)', 'rgba(0,0,0,0)');
  const wheelShadowTex = createSoftRadialTexture('rgba(0,0,0,0.78)', 'rgba(0,0,0,0)');

  // Bright morning sky gradient backdrop visible through open hangar bay doors
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 512;
  skyCanvas.height = 256;
  const sCtx = skyCanvas.getContext('2d')!;
  const sGrad = sCtx.createLinearGradient(0, 0, 0, 256);
  sGrad.addColorStop(0, '#3b82d6');
  sGrad.addColorStop(0.55, '#8ec5f0');
  sGrad.addColorStop(0.84, '#dceefa');
  sGrad.addColorStop(1, '#eef5fa');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 512, 256);
  // Soft sunlit cirrus clouds
  sCtx.fillStyle = 'rgba(255,255,255,0.45)';
  for (let i = 0; i < 6; i++) {
    sCtx.beginPath();
    sCtx.ellipse(65 + i * 82, 84 + (i % 3) * 26, 70 + (i % 2) * 32, 14, 0, 0, Math.PI * 2);
    sCtx.fill();
  }
  const skyBackdropTex = new THREE.CanvasTexture(skyCanvas);
  skyBackdropTex.colorSpace = THREE.SRGBColorSpace;

  // Polished epoxy concrete hangar floor (catches crisp studio reflections)
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex.map,
    bumpMap: floorTex.bumpMap,
    bumpScale: 0.02,
    roughnessMap: floorTex.roughnessMap,
    roughness: 0.34,
    metalness: 0.16,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(104, 104), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  // Subtle turntable platform
  const turntable = new THREE.Group();
  group.add(turntable);

  // Soft ambient belly contact shadow under fuselage
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 24),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.48 }),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.025;
  turntable.add(contactShadow);

  // Crisp per-wheel radial contact shadows grounded tightly under nose & main gear
  const wheelShadows: THREE.Mesh[] = [];
  const wsMat = new THREE.MeshBasicMaterial({
    map: wheelShadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.85,
  });
  for (let i = 0; i < 3; i++) {
    const ws = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), wsMat);
    ws.rotation.x = -Math.PI / 2;
    ws.position.y = 0.032;
    turntable.add(ws);
    wheelShadows.push(ws);
  }

  // Sunlit outdoor concrete apron visible beyond the open hangar door
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(280, 150),
    new THREE.MeshStandardMaterial({ color: 0x8f99a6, roughness: 0.82, metalness: 0.05 }),
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(0, -0.04, -124);
  apron.receiveShadow = true;
  group.add(apron);

  // Distant airfield sky backdrop & horizon wall outside the open hangar doorway
  const skyWall = new THREE.Mesh(
    new THREE.PlaneGeometry(340, 110),
    new THREE.MeshBasicMaterial({ map: skyBackdropTex }),
  );
  skyWall.position.set(0, 52, -196);
  group.add(skyWall);

  // Subtle distant airfield treeline silhouette across the sunny tarmac horizon
  const ridgeMat = new THREE.MeshBasicMaterial({ color: 0x6b889c });
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(340, 7.5, 4), ridgeMat);
  ridge.position.set(0, 3.6, -194);
  group.add(ridge);

  // Clean modern architectural hangar interior walls & structural steel ribs
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x333f4e, roughness: 0.44, metalness: 0.62 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x5c6876, roughness: 0.66, metalness: 0.18 });
  const trimYellowMat = new THREE.MeshStandardMaterial({ color: 0xd99b18, roughness: 0.55, metalness: 0.15 });
  const windowGlowMat = new THREE.MeshBasicMaterial({ color: 0xdbeeff });
  const ledMat = new THREE.MeshBasicMaterial({ color: 0xf8fbff });

  const backWall = new THREE.Mesh(new THREE.BoxGeometry(104, 30, 1.5), wallMat);
  backWall.position.set(0, 15, 48);
  backWall.receiveShadow = true;
  group.add(backWall);

  // Subtle yellow safety bumper stripe along base walls
  const backStripe = new THREE.Mesh(new THREE.BoxGeometry(104, 0.9, 1.7), trimYellowMat);
  backStripe.position.set(0, 0.85, 47.9);
  group.add(backStripe);

  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(1.5, 30, 98), wallMat);
    wall.position.set(side * 52, 15, -1);
    wall.receiveShadow = true;
    group.add(wall);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.9, 98), trimYellowMat);
    stripe.position.set(side * 51.9, 0.85, -1);
    group.add(stripe);

    // Tall daylight clerestory windows bringing crisp blue sky reflection onto aircraft sides
    for (let z = -34; z <= 34; z += 17) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(12.5, 6.2), windowGlowMat);
      win.position.set(side * 51.1, 20.5, z);
      win.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
      group.add(win);

      // Structural vertical I-beam column
      const col = new THREE.Mesh(new THREE.BoxGeometry(2.2, 30, 1.4), steelMat);
      col.position.set(side * 50.6, 15, z + 8.5);
      group.add(col);
    }
  }

  // Overhead steel roof trusses + longitudinal studio LED softboxes (creates glossy fuselage streaks!)
  for (let z = -36; z <= 36; z += 18) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(104, 1.35, 1.5), steelMat);
    beam.position.set(0, 28.5, z);
    group.add(beam);
  }
  for (const lx of [-18, 0, 18]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.25, 64), ledMat);
    strip.position.set(lx, 27.6, -2);
    group.add(strip);
  }

  // Hangar ceiling
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(106, 102), steelMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = 29.5;
  group.add(ceiling);

  // Calibrated 3-point + bounce studio lighting rig
  const key = new THREE.DirectionalLight(0xfff5e4, 2.45);
  key.position.set(-24, 26, -32);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -28;
  key.shadow.camera.right = 28;
  key.shadow.camera.top = 28;
  key.shadow.camera.bottom = -28;
  key.shadow.camera.near = 6;
  key.shadow.camera.far = 96;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.03;
  group.add(key);

  const fill = new THREE.HemisphereLight(0xd1e8ff, 0x4c5664, 1.15);
  group.add(fill);

  const rim = new THREE.DirectionalLight(0x9ec5f8, 1.25);
  rim.position.set(28, 16, 28);
  group.add(rim);

  const bounce = new THREE.DirectionalLight(0xf1f5f9, 0.72);
  bounce.position.set(22, 6, -26);
  group.add(bounce);

  const dispose = () => {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => m.dispose());
      }
    });
    floorTex.dispose();
    shadowTex.dispose();
    wheelShadowTex.dispose();
    skyBackdropTex.dispose();
  };

  return { group, turntable, contactShadow, wheelShadows, dispose };
}

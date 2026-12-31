import * as THREE from 'three';
import { AIRCRAFT_SPECS } from './aircraftSpecs';
import {
  createA10Skin,
  createB777Skin,
  createBoeingSkin,
  createC130Skin,
  createCessnaSkin,
  createF16Skin,
  createF22Skin,
  createF4JungleCamoSkin,
  createFa18Skin,
  createMustangMetalSkin,
  createSr71Skin,
  createTyphoonSkin,
  type PbrTextureSet,
} from './textures';
import type { AircraftId, AircraftRig, ControlSurfaceRefs } from './types';

function makeWingGeo(
  rootChord: number,
  tipChord: number,
  halfSpan: number,
  sweepBack: number,
  thickness: number,
  side: 1 | -1,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, rootChord * 0.45);
  shape.lineTo(halfSpan * side, tipChord * 0.45 - sweepBack);
  shape.lineTo(halfSpan * side, -tipChord * 0.55 - sweepBack);
  shape.lineTo(0, -rootChord * 0.55);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.35,
    bevelSize: Math.min(0.08, thickness * 0.4),
    bevelSegments: 2,
  });
  // Map shape X->X, Y->-Z (so sweepBack goes toward +Z tail), extrude depth->Y
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -thickness * 0.5, 0);
  geo.computeVertexNormals();
  return geo;
}

function makeWheelAssembly(
  strutLength: number,
  wheelRadius: number,
  wheelWidth: number,
  strutMat: THREE.Material,
  tireMat: THREE.Material,
  hubMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.16, metalness: 0.94 });

  // Upper outer oleo cylinder housing
  const upperLen = strutLength * 0.56;
  const upper = new THREE.Mesh(
    new THREE.CylinderGeometry(wheelRadius * 0.22, wheelRadius * 0.2, upperLen, 12),
    strutMat,
  );
  upper.position.y = -upperLen * 0.5;
  upper.castShadow = true;
  g.add(upper);

  // Lower chrome hydraulic shock piston
  const lowerLen = strutLength * 0.52;
  const piston = new THREE.Mesh(
    new THREE.CylinderGeometry(wheelRadius * 0.14, wheelRadius * 0.13, lowerLen, 12),
    chromeMat,
  );
  piston.position.y = -strutLength + lowerLen * 0.5;
  piston.castShadow = true;
  g.add(piston);

  // Oleo collar seal ring + torque scissor link
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(wheelRadius * 0.26, wheelRadius * 0.26, wheelRadius * 0.14, 12),
    tireMat,
  );
  collar.position.y = -upperLen;
  g.add(collar);

  const linkTop = new THREE.Mesh(
    new THREE.BoxGeometry(wheelRadius * 0.1, wheelRadius * 0.42, wheelRadius * 0.08),
    strutMat,
  );
  linkTop.position.set(0, -upperLen - wheelRadius * 0.14, wheelRadius * 0.22);
  linkTop.rotation.x = 0.48;
  g.add(linkTop);

  const linkBot = linkTop.clone();
  linkBot.position.y = -upperLen - wheelRadius * 0.36;
  linkBot.rotation.x = -0.48;
  g.add(linkBot);

  // Axle fork + main tire + detailed hub cap
  const axle = new THREE.Mesh(
    new THREE.CylinderGeometry(wheelRadius * 0.11, wheelRadius * 0.11, wheelWidth * 1.18, 10),
    strutMat,
  );
  axle.rotation.z = Math.PI / 2;
  axle.position.y = -strutLength;
  g.add(axle);

  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 20),
    tireMat,
  );
  tire.rotation.z = Math.PI / 2;
  tire.position.y = -strutLength;
  tire.castShadow = true;
  g.add(tire);

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(wheelRadius * 0.54, wheelRadius * 0.54, wheelWidth + 0.025, 16),
    hubMat,
  );
  hub.rotation.z = Math.PI / 2;
  hub.position.y = -strutLength;
  g.add(hub);

  return g;
}

function makeSweptTailWithRudder(
  rootChord: number,
  tipChord: number,
  height: number,
  sweepBack: number,
  thickness: number,
  rudderFrac: number,
  finMat: THREE.Material,
  rudderMat: THREE.Material,
  leadingEdgeMat?: THREE.Material,
): { group: THREE.Group; rudder: THREE.Group } {
  const group = new THREE.Group();
  const rLead = -rootChord * 0.4;
  const rTrail = rootChord * 0.6;
  const tLead = sweepBack - tipChord * 0.45;
  const tTrail = sweepBack + tipChord * 0.55;
  const rHinge = rLead + (rTrail - rLead) * (1 - rudderFrac);
  const tHinge = tLead + (tTrail - tLead) * (1 - rudderFrac);

  // Fixed forward vertical stabilizer
  const finShape = new THREE.Shape();
  finShape.moveTo(rLead, 0);
  finShape.lineTo(rHinge, 0);
  finShape.lineTo(tHinge, height);
  finShape.lineTo(tLead, height);
  finShape.closePath();

  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.34,
    bevelSize: Math.min(0.055, thickness * 0.3),
    bevelSegments: 2,
  });
  finGeo.rotateY(-Math.PI / 2);
  finGeo.translate(thickness * 0.5, 0, 0);
  finGeo.computeVertexNormals();
  const finMesh = new THREE.Mesh(finGeo, finMat);
  finMesh.castShadow = true;
  finMesh.receiveShadow = true;
  group.add(finMesh);

  // Optional metallic de-icing leading edge strip
  if (leadingEdgeMat) {
    const dx = tLead - rLead;
    const len = Math.hypot(dx, height);
    const strip = new THREE.Mesh(
      new THREE.CylinderGeometry(thickness * 0.42, thickness * 0.52, len, 10),
      leadingEdgeMat,
    );
    strip.position.set(0, height * 0.5, (rLead + tLead) * 0.5);
    strip.rotation.x = Math.atan2(dx, height);
    group.add(strip);
  }

  // Flush swept rudder pivoted directly along the trailing-edge hinge line
  const rudder = new THREE.Group();
  const pivotZ = (rHinge + tHinge) * 0.5;
  rudder.position.set(0, 0, pivotZ);

  const rudShape = new THREE.Shape();
  rudShape.moveTo(rHinge - pivotZ - 0.02, 0.04);
  rudShape.lineTo(rTrail - pivotZ, 0.04);
  rudShape.lineTo(tTrail - pivotZ, height - 0.06);
  rudShape.lineTo(tHinge - pivotZ - 0.02, height - 0.06);
  rudShape.closePath();

  const rudGeo = new THREE.ExtrudeGeometry(rudShape, {
    depth: thickness * 0.86,
    bevelEnabled: true,
    bevelThickness: thickness * 0.25,
    bevelSize: Math.min(0.04, thickness * 0.2),
    bevelSegments: 2,
  });
  rudGeo.rotateY(-Math.PI / 2);
  rudGeo.translate(thickness * 0.43, 0, 0);
  rudGeo.computeVertexNormals();
  const rudMesh = new THREE.Mesh(rudGeo, rudderMat);
  rudMesh.castShadow = true;
  rudder.add(rudMesh);

  group.add(rudder);
  return { group, rudder };
}

function makeDualWheelAssembly(
  strutLength: number,
  wheelRadius: number,
  wheelWidth: number,
  trackGap: number,
  strutMat: THREE.Material,
  tireMat: THREE.Material,
  hubMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.14, metalness: 0.95 });

  // Upper oleo housing
  const upperLen = strutLength * 0.56;
  const upper = new THREE.Mesh(
    new THREE.CylinderGeometry(wheelRadius * 0.26, wheelRadius * 0.24, upperLen, 14),
    strutMat,
  );
  upper.position.y = -upperLen * 0.5;
  upper.castShadow = true;
  g.add(upper);

  // Diagonal drag brace strut forward
  const brace = new THREE.Mesh(
    new THREE.CylinderGeometry(wheelRadius * 0.08, wheelRadius * 0.08, strutLength * 0.85, 8),
    strutMat,
  );
  brace.position.set(0, -upperLen * 0.65, -strutLength * 0.24);
  brace.rotation.x = 0.56;
  g.add(brace);

  // Lower chrome piston
  const lowerLen = strutLength * 0.52;
  const piston = new THREE.Mesh(
    new THREE.CylinderGeometry(wheelRadius * 0.17, wheelRadius * 0.16, lowerLen, 14),
    chromeMat,
  );
  piston.position.y = -strutLength + lowerLen * 0.5;
  piston.castShadow = true;
  g.add(piston);

  // Oleo seal collar + torque scissor links
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(wheelRadius * 0.3, wheelRadius * 0.3, wheelRadius * 0.14, 14),
    tireMat,
  );
  collar.position.y = -upperLen;
  g.add(collar);

  const linkTop = new THREE.Mesh(
    new THREE.BoxGeometry(wheelRadius * 0.11, wheelRadius * 0.44, wheelRadius * 0.09),
    strutMat,
  );
  linkTop.position.set(0, -upperLen - wheelRadius * 0.16, wheelRadius * 0.24);
  linkTop.rotation.x = 0.48;
  g.add(linkTop);
  const linkBot = linkTop.clone();
  linkBot.position.y = -upperLen - wheelRadius * 0.38;
  linkBot.rotation.x = -0.48;
  g.add(linkBot);

  // Dual-wheel cross axle
  const axle = new THREE.Mesh(
    new THREE.CylinderGeometry(wheelRadius * 0.13, wheelRadius * 0.13, trackGap + wheelWidth * 1.1, 12),
    strutMat,
  );
  axle.rotation.z = Math.PI / 2;
  axle.position.y = -strutLength;
  g.add(axle);

  const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(wheelRadius * 0.52, wheelRadius * 0.52, wheelWidth + 0.03, 18);
  hubGeo.rotateZ(Math.PI / 2);

  for (const s of [-1, 1]) {
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.position.set(s * trackGap * 0.5, -strutLength, 0);
    tire.castShadow = true;
    g.add(tire);
    const hub = new THREE.Mesh(hubGeo, hubMat);
    hub.position.set(s * trackGap * 0.5, -strutLength, 0);
    g.add(hub);
  }
  return g;
}

/** Builds a unified Boeing 737-800 fuselage half-shell with seamless longitudinal dual-side UV mapping */
function buildBoeingFuselageHalf(side: 'port' | 'starboard'): THREE.BufferGeometry {
  // Station definitions: [z (nose=-17.4 .. tail=+18.4), radius, yCenter]
  const stations: [number, number, number][] = [
    [-17.4, 0.008, 0.14],
    [-17.1, 0.36, 0.16],
    [-16.5, 0.78, 0.21],
    [-15.6, 1.18, 0.28],
    [-14.6, 1.49, 0.36],
    [-13.5, 1.72, 0.44],
    [-12.4, 1.88, 0.49],
    [-11.2, 1.94, 0.50],
    [-8.0, 1.94, 0.50],
    [-4.0, 1.94, 0.50],
    [0.0, 1.94, 0.50],
    [4.0, 1.94, 0.50],
    [8.2, 1.94, 0.50],
    [10.2, 1.84, 0.57],
    [12.2, 1.62, 0.72],
    [14.2, 1.28, 0.90],
    [16.0, 0.88, 1.09],
    [17.5, 0.50, 1.25],
    [18.4, 0.22, 1.34],
  ];

  const zMin = stations[0][0];
  const zMax = stations[stations.length - 1][0];
  const len = zMax - zMin;
  const ringSegs = 28;
  const sCount = stations.length;
  const isPort = side === 'port';
  const signX = isPort ? -1 : 1;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < sCount; i++) {
    const [z, r, yc] = stations[i];
    const t = (z - zMin) / len; // 0 = nose, 1 = tail
    for (let j = 0; j <= ringSegs; j++) {
      const h = j / ringSegs; // 0 = crown (+Y), 1 = belly (-Y)
      const theta = h * Math.PI;
      const x = signX * r * Math.sin(theta);
      // Slight subtle real-world double-bubble cabin squash on bottom belly
      const ySquash = Math.cos(theta) < 0 ? 0.96 : 1.0;
      const y = yc + r * Math.cos(theta) * ySquash;
      positions.push(x, y, z);

      // Exact un-mirrored atlas mapping:
      // Port top half of canvas (v: 1.0 crown -> 0.5 belly), u: nose(0) -> tail(1)
      // Starboard bottom half of canvas (v: 0.5 crown -> 0.0 belly), u: tail(0) -> nose(1)
      const u = isPort ? t : 1 - t;
      const v = isPort ? 1.0 - h * 0.5 : 0.5 - h * 0.5;
      uvs.push(u, v);
    }
  }

  const stride = ringSegs + 1;
  for (let i = 0; i < sCount - 1; i++) {
    for (let j = 0; j < ringSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = i * stride + (j + 1);
      const d = (i + 1) * stride + (j + 1);
      if (isPort) {
        indices.push(a, c, b, b, c, d);
      } else {
        indices.push(a, b, c, b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Weld shading normals smoothly across crown (j=0) and belly (j=ringSegs) seams
  const norm = geo.attributes.normal;
  for (let i = 0; i < sCount; i++) {
    for (const jSeam of [0, ringSegs]) {
      const idx = i * stride + jSeam;
      const ny = norm.getY(idx);
      const nz = norm.getZ(idx);
      const inv = 1 / Math.hypot(ny, nz || 1);
      norm.setXYZ(idx, 0, ny * inv, nz * inv);
    }
  }
  norm.needsUpdate = true;
  return geo;
}

/** Smooth curved blended winglet lofted seamlessly from the wingtip airfoil */
function buildBlendedWingletGeo(side: 1 | -1): THREE.BufferGeometry {
  const segU = 12; // along winglet curve height
  const segV = 12; // around airfoil cross-section
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segU; i++) {
    const t = i / segU;
    // Smooth outward-to-vertical cubic sweep matching Boeing 737-800 blended winglet
    const xOut = Math.sin(t * Math.PI * 0.5) * 1.15 + t * 0.45;
    const yUp = Math.pow(t, 1.35) * 2.85;
    const zSweep = t * 1.55;
    const chord = 1.65 * (1 - t * 0.62);
    const thick = 0.16 * (1 - t * 0.68);
    // Tangent angle of curve in XY plane to tilt cross-section cleanly
    const tilt = Math.min(Math.PI * 0.46, t * Math.PI * 0.48);

    for (let j = 0; j <= segV; j++) {
      const a = (j / segV) * Math.PI * 2;
      // Sleek symmetric airfoil oval cross-section
      const localZ = (Math.cos(a) * 0.5 + 0.05) * chord;
      const localN = Math.sin(a) * thick;
      const nx = -Math.sin(tilt) * localN * side;
      const ny = Math.cos(tilt) * localN;
      positions.push(side * xOut + nx, yUp + ny, zSweep + localZ);
      uvs.push(Math.cos(a) * 0.5 + 0.5, t);
    }
  }

  const stride = segV + 1;
  for (let i = 0; i < segU; i++) {
    for (let j = 0; j < segV; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = i * stride + (j + 1);
      const d = (i + 1) * stride + (j + 1);
      if (side === 1) indices.push(a, b, c, b, d, c);
      else indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Realistic contoured CFM56 turbofan outer cowl + recessed inner barrel */
function buildTurbofanCowlingGeo(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.84, -1.35), // deep inner intake wall behind fan
    new THREE.Vector2(0.88, -1.85), // inner intake lip throat
    new THREE.Vector2(0.95, -2.02), // rounded leading lip front
    new THREE.Vector2(1.06, -1.90), // lip outer shoulder
    new THREE.Vector2(1.16, -1.35), // forward fan cowl bulge
    new THREE.Vector2(1.18, -0.35), // max diameter waist
    new THREE.Vector2(1.12, 0.72), // rear bypass taper
    new THREE.Vector2(0.98, 1.55), // bypass nozzle trailing edge
    new THREE.Vector2(0.90, 1.55), // inner nozzle lip thickness
    new THREE.Vector2(0.84, 0.90),
  ];
  const geo = new THREE.LatheGeometry(pts, 32);
  geo.rotateX(Math.PI / 2); // axis along Z (front = -Z)
  geo.computeVertexNormals();
  return geo;
}

function addWingRootFairing(
  model: THREE.Group,
  width: number,
  height: number,
  length: number,
  y: number,
  z: number,
  mat: THREE.Material,
) {
  const geo = new THREE.SphereGeometry(1, 22, 16);
  geo.scale(width * 0.5, height * 0.5, length * 0.5);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  model.add(mesh);
}

/**
 * Station tuple: [z, rx, ryTop, yCenter, ryBot?, chinePower?]
 * chinePower < 1 pulls horizontal flanks out into a crisp blended chine edge (ideal for SR-71 / F-16).
 */
type FuselageStation = [number, number, number, number, number?, number?];

function buildLoftedFuselageHalf(
  side: 'port' | 'starboard',
  stations: FuselageStation[],
  ringSegs = 28,
): THREE.BufferGeometry {
  const zMin = stations[0][0];
  const zMax = stations[stations.length - 1][0];
  const len = Math.max(0.001, zMax - zMin);
  const sCount = stations.length;
  const isPort = side === 'port';
  const signX = isPort ? -1 : 1;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < sCount; i++) {
    const st = stations[i];
    const z = st[0];
    const rx = st[1];
    const ryTop = st[2];
    const yc = st[3];
    const ryBot = st[4] ?? ryTop;
    const chine = st[5] ?? 0; // 0 = smooth ellipse, >0 sharpens horizontal mid-cheek flare
    const t = (z - zMin) / len;

    for (let j = 0; j <= ringSegs; j++) {
      const h = j / ringSegs; // 0 = crown (+Y), 1 = belly (-Y)
      const theta = h * Math.PI;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const xFlare = chine > 0 ? Math.pow(sinT, 1.0 - Math.min(0.7, chine * 0.5)) * (1 + chine * Math.pow(sinT, 4) * 0.25) : sinT;
      const x = signX * rx * xFlare;
      const ry = cosT >= 0 ? ryTop : ryBot;
      const yShape = chine > 0 ? Math.sign(cosT) * Math.pow(Math.abs(cosT), 1 + chine * 0.65) : cosT;
      const y = yc + ry * yShape;
      positions.push(x, y, z);

      const u = isPort ? t : 1 - t;
      const v = isPort ? 1.0 - h * 0.5 : 0.5 - h * 0.5;
      uvs.push(u, v);
    }
  }

  const stride = ringSegs + 1;
  for (let i = 0; i < sCount - 1; i++) {
    for (let j = 0; j < ringSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = i * stride + (j + 1);
      const d = (i + 1) * stride + (j + 1);
      if (isPort) {
        indices.push(a, c, b, b, c, d);
      } else {
        indices.push(a, b, c, b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Weld shading normals smoothly along crown (j=0) and belly (j=ringSegs) centerline seams
  const norm = geo.attributes.normal;
  for (let i = 0; i < sCount; i++) {
    for (const jSeam of [0, ringSegs]) {
      const idx = i * stride + jSeam;
      const ny = norm.getY(idx);
      const nz = norm.getZ(idx);
      const inv = 1 / Math.hypot(ny, nz || 1);
      norm.setXYZ(idx, 0, ny * inv, nz * inv);
    }
  }
  norm.needsUpdate = true;
  return geo;
}

function addUnifiedFuselage(
  model: THREE.Group,
  stations: FuselageStation[],
  mat: THREE.Material,
  ringSegs = 28,
) {
  for (const side of ['port', 'starboard'] as const) {
    const mesh = new THREE.Mesh(buildLoftedFuselageHalf(side, stations, ringSegs), mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    model.add(mesh);
  }
}

/** Exact endpoint-anchored cylindrical/streamlined strut — zero floating ends */
function makeAnchoredStrut(
  pA: THREE.Vector3,
  pB: THREE.Vector3,
  radius: number,
  mat: THREE.Material,
  scaleZ = 1.6,
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(pB, pA);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(radius, radius * 0.92, len, 10);
  geo.scale(1, 1, scaleZ);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(pA).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  return mesh;
}

/** Swept beveled pylon connecting wing underside (yTop) cleanly into tank/missile (yBot) */
function makeAnchoredPylon(
  x: number,
  yTop: number,
  yBot: number,
  zFrontTop: number,
  zBackTop: number,
  zFrontBot: number,
  zBackBot: number,
  thickness: number,
  mat: THREE.Material,
): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(-zFrontTop, yTop);
  shape.lineTo(-zBackTop, yTop);
  shape.lineTo(-zBackBot, yBot);
  shape.lineTo(-zFrontBot, yBot);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.25,
    bevelSize: 0.015,
    bevelSegments: 2,
  });
  // Shape X -> -Z, Shape Y -> Y, depth -> X
  geo.translate(0, 0, -thickness * 0.5);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.x = x;
  mesh.castShadow = true;
  return mesh;
}

/** Sleek aerodynamic missile with dark seeker tip and cruciform front/rear fins */
function makeDetailedMissile(
  length: number,
  radius: number,
  bodyMat: THREE.Material,
  finMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length * 0.84, 12), bodyMat);
  body.rotation.x = Math.PI / 2;
  body.position.z = length * 0.08;
  body.castShadow = true;
  g.add(body);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(radius, length * 0.16, 12), finMat);
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -length * 0.42;
  g.add(nose);

  const rearFinGeo = new THREE.BoxGeometry(radius * 4.8, 0.025, length * 0.15);
  const rearFinH = new THREE.Mesh(rearFinGeo, finMat);
  rearFinH.position.z = length * 0.42;
  const rearFinV = rearFinH.clone();
  rearFinV.rotation.z = Math.PI / 2;
  g.add(rearFinH, rearFinV);

  const fwdFinGeo = new THREE.BoxGeometry(radius * 3.1, 0.02, length * 0.08);
  const fwdFinH = new THREE.Mesh(fwdFinGeo, finMat);
  fwdFinH.position.z = -length * 0.24;
  const fwdFinV = fwdFinH.clone();
  fwdFinV.rotation.z = Math.PI / 2;
  g.add(fwdFinH, fwdFinV);
  return g;
}

/** Streamlined external fuel tank with rounded ogive nose and tapered tail */
function makeDropTank(length: number, maxRadius: number, mat: THREE.Material): THREE.Mesh {
  const half = length * 0.5;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.005, -half),
    new THREE.Vector2(maxRadius * 0.48, -half * 0.82),
    new THREE.Vector2(maxRadius * 0.88, -half * 0.50),
    new THREE.Vector2(maxRadius, -half * 0.18),
    new THREE.Vector2(maxRadius, half * 0.25),
    new THREE.Vector2(maxRadius * 0.80, half * 0.62),
    new THREE.Vector2(maxRadius * 0.38, half * 0.88),
    new THREE.Vector2(0.005, half),
  ];
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

/** Smooth sculpted canopy dome with flush metallic structural bow arches */
function makeFramedCanopy(
  rx: number,
  ry: number,
  rz: number,
  glassMat: THREE.Material,
  frameMat: THREE.Material,
  archPositions: number[],
): THREE.Group {
  const g = new THREE.Group();
  const domeGeo = new THREE.SphereGeometry(1, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.58);
  domeGeo.scale(rx, ry, rz);
  const dome = new THREE.Mesh(domeGeo, glassMat);
  g.add(dome);

  // Flush perimeter sill frame anchoring canopy cleanly to fuselage spine
  const sillGeo = new THREE.TorusGeometry(1, 0.042, 8, 28);
  sillGeo.rotateX(Math.PI / 2);
  sillGeo.scale(rx * 1.01, 1, rz * 1.01);
  const sill = new THREE.Mesh(sillGeo, frameMat);
  sill.position.y = -0.02;
  g.add(sill);

  for (const t of archPositions) {
    const zLocal = t * rz;
    const radScale = Math.sqrt(Math.max(0.05, 1 - t * t));
    const archGeo = new THREE.TorusGeometry(1, 0.036, 8, 20, Math.PI);
    archGeo.scale(rx * radScale * 1.015, ry * radScale * 1.015, 1);
    const arch = new THREE.Mesh(archGeo, frameMat);
    arch.position.z = zLocal;
    g.add(arch);
  }
  return g;
}

function makeAfterburnerFlame(radius: number, length: number, colorHex: number): { mesh: THREE.Mesh; light: THREE.PointLight } {
  const geo = new THREE.ConeGeometry(radius, length, 16, 1, true);
  geo.rotateX(Math.PI / 2); // apex points toward +Z (rear)
  geo.translate(0, 0, length * 0.5);
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.visible = false;

  // Inner bright white-hot core
  const innerGeo = new THREE.ConeGeometry(radius * 0.52, length * 0.72, 12, 1, true);
  innerGeo.rotateX(Math.PI / 2);
  innerGeo.translate(0, 0, length * 0.36);
  const innerMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  mesh.add(new THREE.Mesh(innerGeo, innerMat));

  const light = new THREE.PointLight(colorHex, 0, 16);
  light.position.set(0, 0, 1.2);
  mesh.add(light);

  return { mesh, light };
}

function makeGlassMaterial(tint = 0x93c5fd, opacity = 0.42): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: tint,
    metalness: 0.1,
    roughness: 0.06,
    transparent: true,
    opacity,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    depthWrite: false,
  });
}

function addNavLights(model: THREE.Group, leftTip: THREE.Vector3, rightTip: THREE.Vector3, tailTip: THREE.Vector3): THREE.Mesh[] {
  const red = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xef4444 }),
  );
  red.position.copy(leftTip);
  model.add(red);

  const green = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0x22c55e }),
  );
  green.position.copy(rightTip);
  model.add(green);

  const strobe = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xf8fafc }),
  );
  strobe.position.copy(tailTip);
  model.add(strobe);

  return [strobe];
}

function makePropBlurDisc(radius: number): THREE.Mesh {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  const grad = ctx.createRadialGradient(cx, cy, radius * 4, cx, cy, cx);
  grad.addColorStop(0, 'rgba(30,36,44,0.08)');
  grad.addColorStop(0.75, 'rgba(20,24,30,0.42)');
  grad.addColorStop(0.95, 'rgba(220,226,235,0.48)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, cx, 0, Math.PI * 2);
  ctx.fill();

  // Subtle spinning blade streak arcs
  ctx.strokeStyle = 'rgba(240,244,248,0.22)';
  ctx.lineWidth = 10;
  for (let i = 0; i < 4; i++) {
    const start = (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, cx * 0.72, start, start + 0.55);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  return new THREE.Mesh(new THREE.CircleGeometry(radius, 32), mat);
}

function makeGearDoor(w: number, l: number, mat: THREE.Material, side: -1 | 1): THREE.Group {
  const pivot = new THREE.Group();
  const panel = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, l), mat);
  panel.position.x = side * w * 0.5;
  pivot.add(panel);
  return pivot;
}

function createCockpitDashboard(
  eye: [number, number, number],
  width: number,
  isCombatHud: boolean,
  isYoke: boolean,
  accent: string,
  anisotropy: number,
): {
  group: THREE.Group;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  stick: THREE.Group;
  throttle: THREE.Group;
  cockpitLight: THREE.PointLight;
  hudCanvas?: HTMLCanvasElement;
  hudCtx?: CanvasRenderingContext2D;
  hudTexture?: THREE.CanvasTexture;
} {
  const group = new THREE.Group();
  const [ex, ey, ez] = eye;

  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(anisotropy, 8);

  const dashMat = new THREE.MeshStandardMaterial({
    color: 0x161b22,
    roughness: 0.72,
    metalness: 0.22,
  });

  // Glare shield & dashboard cowl just ahead of cockpit eye
  const dash = new THREE.Mesh(new THREE.BoxGeometry(width, 0.34, 0.58), dashMat);
  dash.position.set(ex, ey - 0.34, ez - 0.78);
  group.add(dash);

  const panelScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 0.92, 0.3),
    new THREE.MeshBasicMaterial({ map: texture }),
  );
  panelScreen.position.set(ex, ey - 0.32, ez - 0.48);
  panelScreen.rotation.x = -0.14;
  group.add(panelScreen);

  // Side console armrests
  const leftConsole = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.26, 0.96), dashMat);
  leftConsole.position.set(ex - width * 0.48, ey - 0.42, ez - 0.28);
  group.add(leftConsole);
  const rightConsole = leftConsole.clone();
  rightConsole.position.x = ex + width * 0.48;
  group.add(rightConsole);

  // Animated 3D Throttle lever on left console
  const throttle = new THREE.Group();
  throttle.position.set(ex - width * 0.46, ey - 0.28, ez - 0.32);
  const thrArm = new THREE.Mesh(
    new THREE.BoxGeometry(0.03, 0.16, 0.03),
    new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.4, metalness: 0.8 }),
  );
  thrArm.position.y = 0.08;
  const thrGrip = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.04, 0.055),
    new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.55, metalness: 0.2 }),
  );
  thrGrip.position.y = 0.16;
  throttle.add(thrArm, thrGrip);
  group.add(throttle);

  // Animated 3D Control Stick or Yoke centered in front of pilot
  const stick = new THREE.Group();
  stick.position.set(ex, ey - 0.56, ez - 0.34);
  const stickShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.024, 0.34, 10),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.6 }),
  );
  stickShaft.position.y = 0.17;
  stick.add(stickShaft);
  if (isYoke) {
    const crossbar = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.035, 0.035),
      new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.6 }),
    );
    crossbar.position.y = 0.33;
    const hL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.04), crossbar.material);
    hL.position.set(-0.15, 0.38, 0);
    const hR = hL.clone();
    hR.position.x = 0.15;
    stick.add(crossbar, hL, hR);
  } else {
    const grip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.032, 0.11, 10),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.55 }),
    );
    grip.position.set(0, 0.36, 0.02);
    const triggerCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.016, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 }),
    );
    triggerCap.position.set(0, 0.42, 0.02);
    stick.add(grip, triggerCap);
  }
  group.add(stick);

  // Canopy framing struts + top arch + subtle reflective glass sheen
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x11161d,
    roughness: 0.52,
    metalness: 0.48,
  });
  const strutGeo = new THREE.BoxGeometry(0.045, 0.78, 0.05);
  const leftStrut = new THREE.Mesh(strutGeo, frameMat);
  leftStrut.position.set(ex - width * 0.46, ey + 0.02, ez - 0.56);
  leftStrut.rotation.z = -0.22;
  leftStrut.rotation.x = -0.35;
  group.add(leftStrut);
  const rightStrut = leftStrut.clone();
  rightStrut.position.x = ex + width * 0.46;
  rightStrut.rotation.z = 0.22;
  group.add(rightStrut);

  const topArch = new THREE.Mesh(new THREE.BoxGeometry(width * 0.9, 0.045, 0.055), frameMat);
  topArch.position.set(ex, ey + 0.34, ez - 0.46);
  group.add(topArch);

  const canopyTint = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 0.94, 0.7),
    new THREE.MeshBasicMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.05,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  canopyTint.position.set(ex, ey + 0.04, ez - 0.55);
  canopyTint.rotation.x = -0.24;
  group.add(canopyTint);

  let hudCanvas: HTMLCanvasElement | undefined;
  let hudCtx: CanvasRenderingContext2D | undefined;
  let hudTexture: THREE.CanvasTexture | undefined;

  if (isCombatHud) {
    // Live green holographic combiner HUD glass for fighters (F-16C, F-4E, P-51D)
    hudCanvas = document.createElement('canvas');
    hudCanvas.width = 512;
    hudCanvas.height = 512;
    hudCtx = hudCanvas.getContext('2d')!;
    hudTexture = new THREE.CanvasTexture(hudCanvas);
    hudTexture.colorSpace = THREE.SRGBColorSpace;
    hudTexture.anisotropy = Math.min(anisotropy, 8);

    const hudGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(0.36, 0.32),
      new THREE.MeshBasicMaterial({
        map: hudTexture,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    hudGlass.position.set(ex, ey - 0.05, ez - 0.58);
    group.add(hudGlass);

    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.015, 0.03),
      new THREE.MeshStandardMaterial({ color: accent, roughness: 0.4, metalness: 0.5 }),
    );
    bar.position.set(ex, ey - 0.21, ez - 0.6);
    group.add(bar);
  }

  // Subtle warm/green cockpit night backlight (auto-brightened in night weather mode)
  const cockpitLight = new THREE.PointLight(isCombatHud ? 0x34d399 : 0xfde68a, 0.25, 3.8, 1.8);
  cockpitLight.position.set(ex, ey + 0.14, ez - 0.35);
  group.add(cockpitLight);

  group.visible = false;
  return { group, canvas, ctx, texture, stick, throttle, cockpitLight, hudCanvas, hudCtx, hudTexture };
}

export function drawCockpitInstruments(
  ctx: CanvasRenderingContext2D,
  texture: THREE.CanvasTexture,
  speedKt: number,
  altFt: number,
  pitchDeg: number,
  rollDeg: number,
  headingDeg: number,
  throttlePct: number,
  accent: string,
  stalling = false,
  lockState: 'none' | 'acquiring' | 'locked' = 'none',
  fuelPct = 100,
) {
  const w = 768;
  const h = 256;
  ctx.fillStyle = '#0c1218';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  // 1) Airspeed dial
  drawDial(ctx, 108, 128, 76, 'SPD KT', Math.round(speedKt).toString(), (speedKt % 600) / 600, '#38bdf8');

  // 2) Artificial Horizon (pitch + roll)
  const hx = 290;
  const hy = 128;
  const hr = 82;
  ctx.save();
  ctx.beginPath();
  ctx.arc(hx, hy, hr, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(hx, hy);
  ctx.rotate((rollDeg * Math.PI) / 180);
  const py = Math.max(-56, Math.min(56, pitchDeg * 1.8));
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(-hr * 1.5, -hr * 2 + py, hr * 3, hr * 2);
  ctx.fillStyle = '#78350f';
  ctx.fillRect(-hr * 1.5, py, hr * 3, hr * 2);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-hr, py);
  ctx.lineTo(hr, py);
  ctx.stroke();
  // Pitch ladder ticks
  ctx.lineWidth = 1.5;
  for (const deg of [-20, -10, 10, 20]) {
    const ty = py - deg * 1.8;
    ctx.beginPath();
    ctx.moveTo(-24, ty);
    ctx.lineTo(24, ty);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(hx, hy, hr, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(hx - 28, hy);
  ctx.lineTo(hx - 8, hy);
  ctx.moveTo(hx + 8, hy);
  ctx.lineTo(hx + 28, hy);
  ctx.stroke();

  // 3) Altimeter dial
  drawDial(ctx, 472, 128, 76, 'ALT FT', Math.round(altFt).toString(), (altFt % 10000) / 10000, '#22c55e');

  // 4) Heading, Throttle, Fuel & Warning Annunciators
  ctx.fillStyle = '#111827';
  ctx.fillRect(574, 24, 170, 208);
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(574, 24, 170, 208);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 14px "JetBrains Mono", monospace';
  ctx.fillText('HDG', 659, 48);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 30px "JetBrains Mono", monospace';
  ctx.fillText(Math.round(headingDeg).toString().padStart(3, '0') + '°', 659, 80);

  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 13px "JetBrains Mono", monospace';
  ctx.fillText('THR', 659, 108);
  ctx.fillStyle = throttlePct > 85 ? '#fb923c' : accent;
  ctx.font = 'bold 26px "JetBrains Mono", monospace';
  ctx.fillText(`${Math.round(throttlePct)}%`, 659, 136);

  // Fuel bar
  const fClamped = Math.max(0, Math.min(100, fuelPct));
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('FUEL', 590, 159);
  ctx.textAlign = 'right';
  ctx.fillStyle = fClamped < 20 ? '#ef4444' : '#cbd5e1';
  ctx.fillText(`${Math.round(fClamped)}%`, 728, 159);
  ctx.fillStyle = '#1f2937';
  ctx.fillRect(590, 165, 138, 10);
  ctx.fillStyle = fClamped < 20 ? '#ef4444' : '#38bdf8';
  ctx.fillRect(590, 165, (138 * fClamped) / 100, 10);

  // STALL / LOCK annunciator lamps
  ctx.textAlign = 'center';
  ctx.fillStyle = stalling ? '#dc2626' : '#1f2937';
  ctx.fillRect(588, 188, 68, 30);
  ctx.fillStyle = stalling ? '#ffffff' : '#64748b';
  ctx.font = 'bold 14px "JetBrains Mono", monospace';
  ctx.fillText('STALL', 622, 208);

  ctx.fillStyle = lockState === 'locked' ? '#dc2626' : lockState === 'acquiring' ? '#d97706' : '#1f2937';
  ctx.fillRect(664, 188, 68, 30);
  ctx.fillStyle = lockState !== 'none' ? '#ffffff' : '#64748b';
  ctx.fillText('LOCK', 698, 208);

  texture.needsUpdate = true;
}

/** Projects green holographic HUD on combat aircraft glass (pitch ladder, velocity vector, lead gunsight, lock diamond) */
export function drawHolographicHud(
  ctx: CanvasRenderingContext2D,
  texture: THREE.CanvasTexture,
  speedKt: number,
  altFt: number,
  pitchDeg: number,
  rollDeg: number,
  aoaDeg: number,
  lockState: 'none' | 'acquiring' | 'locked',
  lockedNormX = 0,
  lockedNormY = 0,
  leadNormX = 0,
  leadNormY = 0,
  hasLead = false,
) {
  const w = 512;
  const h = 512;
  ctx.clearRect(0, 0, w, h);

  // Subtle green glass frame border
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.35)';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate((-rollDeg * Math.PI) / 180);

  // Pitch ladder lines every 10 deg
  ctx.strokeStyle = '#34d399';
  ctx.fillStyle = '#34d399';
  ctx.font = 'bold 18px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  const ppd = 6.5; // pixels per degree
  for (let deg = -40; deg <= 40; deg += 10) {
    const y = (deg - pitchDeg) * ppd * -1;
    if (y < -180 || y > 180) continue;
    ctx.lineWidth = deg === 0 ? 3 : 2;
    if (deg < 0) ctx.setLineDash([8, 6]);
    else ctx.setLineDash([]);
    const half = deg === 0 ? 115 : 64;
    ctx.beginPath();
    ctx.moveTo(-half, y);
    ctx.lineTo(-22, y);
    ctx.moveTo(22, y);
    ctx.lineTo(half, y);
    ctx.stroke();
    if (deg !== 0) {
      ctx.fillText(Math.abs(deg).toString(), -half - 8, y + 6);
    }
  }
  ctx.setLineDash([]);
  ctx.restore();

  // Velocity vector marker (shifts slightly by AoA)
  const vvY = Math.max(-70, Math.min(70, aoaDeg * 4.5));
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2 + vvY, 12, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(w / 2 - 28, h / 2 + vvY);
  ctx.lineTo(w / 2 - 12, h / 2 + vvY);
  ctx.moveTo(w / 2 + 12, h / 2 + vvY);
  ctx.lineTo(w / 2 + 28, h / 2 + vvY);
  ctx.moveTo(w / 2, h / 2 + vvY - 12);
  ctx.lineTo(w / 2, h / 2 + vvY - 22);
  ctx.stroke();

  // Fixed gunsight reticle pipper
  ctx.strokeStyle = 'rgba(110, 231, 183, 0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 34, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#34d399';
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 3, 0, Math.PI * 2);
  ctx.fill();

  // Predictive gun lead pipper when target is inside cannon range
  if (hasLead) {
    const lx = w / 2 + leadNormX * 165;
    const ly = h / 2 + leadNormY * 165;
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(w / 2, h / 2);
    ctx.lineTo(lx, ly);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(lx, ly, 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(lx, ly, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // SPD / ALT holographic readouts
  ctx.fillStyle = '#34d399';
  ctx.font = 'bold 26px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(Math.round(speedKt).toString(), 28, h / 2 + 10);
  ctx.textAlign = 'right';
  ctx.fillText(Math.round(altFt).toString(), w - 28, h / 2 + 10);

  // Target lock diamond
  if (lockState !== 'none') {
    const tx = w / 2 + lockedNormX * 160;
    const ty = h / 2 + lockedNormY * 160;
    ctx.strokeStyle = lockState === 'locked' ? '#f87171' : '#fbbf24';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(tx, ty - 22);
    ctx.lineTo(tx + 22, ty);
    ctx.lineTo(tx, ty + 22);
    ctx.lineTo(tx - 22, ty);
    ctx.closePath();
    ctx.stroke();
  }

  texture.needsUpdate = true;
}

function drawDial(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  label: string,
  val: string,
  frac: number,
  color: string,
) {
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Ticks
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 10), cy + Math.sin(a) * (r - 10));
    ctx.lineTo(cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3));
    ctx.stroke();
  }

  // Needle
  const na = frac * Math.PI * 2 - Math.PI / 2;
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(na) * (r - 14), cy + Math.sin(na) * (r - 14));
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 20px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(val, cx, cy + 24);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 12px "JetBrains Mono", monospace';
  ctx.fillText(label, cx, cy - 18);
}

export function buildAircraftRig(id: AircraftId, anisotropy: number): AircraftRig {
  const spec = AIRCRAFT_SPECS[id];
  const root = new THREE.Group();
  const model = new THREE.Group();
  root.add(model);

  const textureSets: PbrTextureSet[] = [];
  const extraTextures: THREE.Texture[] = [];

  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.9, metalness: 0.05 });
  const strutMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.3, metalness: 0.85 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.35, metalness: 0.8 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.45, metalness: 0.78 });
  const nozzleMat = new THREE.MeshStandardMaterial({ color: 0x2c323b, roughness: 0.32, metalness: 0.9 });

  const isCombatHud =
    id === 'f16c' ||
    id === 'f4e' ||
    id === 'fa18' ||
    id === 'a10' ||
    id === 'typhoon' ||
    id === 'f22' ||
    id === 'p51d';
  const isYoke = id === 'cessna' || id === 'b737' || id === 'b777' || id === 'c130';
  const cockpit = createCockpitDashboard(
    spec.cockpitEye,
    id === 'b777' ? 1.85 : id === 'b737' || id === 'c130' ? 1.55 : id === 'cessna' ? 1.05 : 0.84,
    isCombatHud,
    isYoke,
    spec.accentColor,
    anisotropy,
  );
  model.add(cockpit.group);
  extraTextures.push(cockpit.texture);
  if (cockpit.hudTexture) extraTextures.push(cockpit.hudTexture);

  const controls: ControlSurfaceRefs = {
    fans: [],
    gearGroups: [],
    gearDoors: [],
    spoilers: [],
    nozzles: [],
    afterburners: [],
    afterburnerLights: [],
    navStrobes: [],
    cockpitGroup: cockpit.group,
    cockpitStick: cockpit.stick,
    cockpitThrottle: cockpit.throttle,
    cockpitLight: cockpit.cockpitLight,
    cockpitCanvas: cockpit.canvas,
    cockpitCtx: cockpit.ctx,
    cockpitTexture: cockpit.texture,
    hudCanvas: cockpit.hudCanvas,
    hudCtx: cockpit.hudCtx,
    hudTexture: cockpit.hudTexture,
  };

  let wingtipLocal: THREE.Vector3[] = [];
  let muzzleLocal: THREE.Vector3[] = [];
  let missileLocal: THREE.Vector3[] = [];

  if (id === 'cessna') {
    const skin = createCessnaSkin(anisotropy);
    textureSets.push(skin);
    const bodyMat = new THREE.MeshPhysicalMaterial({
      map: skin.map,
      bumpMap: skin.bumpMap,
      bumpScale: 0.014,
      roughnessMap: skin.roughnessMap,
      roughness: 0.34,
      metalness: 0.14,
      clearcoat: 0.75,
      clearcoatRoughness: 0.16,
    });
    const wingMat = new THREE.MeshPhysicalMaterial({
      color: 0xf4f5f2,
      roughness: 0.32,
      metalness: 0.12,
      clearcoat: 0.65,
      clearcoatRoughness: 0.18,
    });
    const redMat = new THREE.MeshPhysicalMaterial({ color: 0xb91c1c, roughness: 0.32, metalness: 0.18, clearcoat: 0.6 });
    const darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x1e242c, roughness: 0.48, metalness: 0.5 });
    const glassMat = makeGlassMaterial(0xb7defc, 0.46);

    // Unified continuous Skyhawk fuselage (rounded cowling -> stepped cabin -> tapered tailboom)
    const cessnaStations: FuselageStation[] = [
      [-2.92, 0.06, 0.12, 0.22, 0.14, 0.2],
      [-2.82, 0.36, 0.28, 0.22, 0.28, 0.22],
      [-2.52, 0.54, 0.38, 0.24, 0.38, 0.22],
      [-2.05, 0.60, 0.42, 0.26, 0.44, 0.20],
      [-1.38, 0.64, 0.44, 0.28, 0.48, 0.18],
      [-0.86, 0.66, 0.76, 0.32, 0.50, 0.15], // windshield base transitions smoothly up into roof
      [-0.30, 0.67, 0.80, 0.32, 0.52, 0.14],
      [0.45, 0.66, 0.78, 0.32, 0.50, 0.14],
      [1.15, 0.60, 0.64, 0.34, 0.44, 0.12],
      [1.75, 0.50, 0.44, 0.38, 0.36, 0.08], // classic Skyhawk swept rear window deck
      [2.65, 0.39, 0.34, 0.43, 0.30, 0.04],
      [3.75, 0.28, 0.26, 0.48, 0.24, 0.02],
      [4.75, 0.20, 0.22, 0.52, 0.18, 0.0],
      [5.48, 0.11, 0.14, 0.54, 0.12, 0.0],
    ];
    addUnifiedFuselage(model, cessnaStations, bodyMat, 26);

    // Flush dark nose cooling intake slots under spinner
    for (const s of [-1, 1]) {
      const inlet = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.13, 0.08), darkTrimMat);
      inlet.position.set(s * 0.24, 0.28, -2.76);
      model.add(inlet);
    }

    // Wrapped curved cabin windshield & side windows with dark pillars
    const cabinGlass = makeFramedCanopy(0.65, 0.46, 1.55, glassMat, darkTrimMat, [-0.55, -0.05, 0.42]);
    cabinGlass.position.set(0, 0.68, -0.10);
    model.add(cabinGlass);

    // High wing with smooth wing-root fairing & dihedral
    const wingL = new THREE.Mesh(makeWingGeo(1.58, 1.24, 5.45, 0.12, 0.14, -1), wingMat);
    wingL.position.set(0, 1.12, -0.12);
    wingL.rotation.z = -0.025;
    wingL.castShadow = true;
    wingL.receiveShadow = true;
    model.add(wingL);
    const wingR = new THREE.Mesh(makeWingGeo(1.58, 1.24, 5.45, 0.12, 0.14, 1), wingMat);
    wingR.position.set(0, 1.12, -0.12);
    wingR.rotation.z = 0.025;
    wingR.castShadow = true;
    wingR.receiveShadow = true;
    model.add(wingR);
    addWingRootFairing(model, 1.48, 0.36, 2.7, 1.07, 0.12, wingMat);

    // Sculpted red wingtips anchored cleanly to outer wingtip (positive dihedral: y = 1.12 + |x|*0.025)
    const tipGeo = new THREE.SphereGeometry(0.22, 14, 10);
    tipGeo.scale(1.05, 0.42, 3.05);
    const tipL = new THREE.Mesh(tipGeo, redMat);
    tipL.position.set(-5.48, 1.25, 0.04);
    model.add(tipL);
    const tipR = tipL.clone();
    tipR.position.x = 5.48;
    model.add(tipR);

    // Mathematically anchored angled wing struts (lower fuselage cheek -> wing underside)
    for (const s of [-1, 1]) {
      const pBody = new THREE.Vector3(s * 0.56, -0.08, -0.10);
      const pWing = new THREE.Vector3(s * 2.95, 1.14, -0.06);
      model.add(makeAnchoredStrut(pBody, pWing, 0.036, strutMat, 2.1));
      // Small root cuffs anchoring each strut end seamlessly
      const cuffBody = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.24), darkTrimMat);
      cuffBody.position.copy(pBody);
      const cuffWing = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.10, 0.24), darkTrimMat);
      cuffWing.position.copy(pWing);
      model.add(cuffBody, cuffWing);
    }

    // Horizontal stabilizer + flush elevators
    const hStab = new THREE.Mesh(makeWingGeo(0.92, 0.64, 1.88, 0.22, 0.08, 1), wingMat);
    hStab.position.set(0, 0.56, 4.72);
    hStab.castShadow = true;
    model.add(hStab);
    const hStabL = new THREE.Mesh(makeWingGeo(0.92, 0.64, 1.88, 0.22, 0.08, -1), wingMat);
    hStabL.position.set(0, 0.56, 4.72);
    hStabL.castShadow = true;
    model.add(hStabL);

    // Swept vertical tail fin + flush hinged rudder with dorsal fillet
    const tailAssy = makeSweptTailWithRudder(1.38, 0.72, 1.65, 0.70, 0.09, 0.34, redMat, wingMat);
    tailAssy.group.position.set(0, 0.54, 4.42);
    model.add(tailAssy.group);
    const rudder = tailAssy.rudder;

    // Animated surfaces (aligned cleanly with dihedral trailing edges)
    const aileronGeo = new THREE.BoxGeometry(1.75, 0.06, 0.26);
    const lAil = new THREE.Mesh(aileronGeo, redMat);
    lAil.position.set(-4.05, 1.22, 0.68);
    lAil.rotation.z = -0.025;
    model.add(lAil);
    const rAil = new THREE.Mesh(aileronGeo, redMat);
    rAil.position.set(4.05, 1.22, 0.68);
    rAil.rotation.z = 0.025;
    model.add(rAil);

    const elevGeo = new THREE.BoxGeometry(1.48, 0.05, 0.26);
    const lElev = new THREE.Mesh(elevGeo, redMat);
    lElev.position.set(-0.98, 0.56, 5.25);
    model.add(lElev);
    const rElev = new THREE.Mesh(elevGeo, redMat);
    rElev.position.set(0.98, 0.56, 5.25);
    model.add(rElev);

    const flapGeo = new THREE.BoxGeometry(1.72, 0.06, 0.28);
    const lFlap = new THREE.Mesh(flapGeo, wingMat);
    lFlap.position.set(-1.9, 1.17, 0.68);
    lFlap.rotation.z = -0.025;
    const rFlap = new THREE.Mesh(flapGeo, wingMat);
    rFlap.position.set(1.9, 1.17, 0.68);
    rFlap.rotation.z = 0.025;
    model.add(lFlap, rFlap);

    // Front 2-blade McCauley propeller + spinner + blur disc
    const propGroup = new THREE.Group();
    propGroup.position.set(0, 0.22, -3.02);
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.44, 18), redMat);
    spinner.rotation.x = -Math.PI / 2;
    propGroup.add(spinner);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.14, 0.03), darkMetalMat);
    blade.position.z = 0.06;
    propGroup.add(blade);
    const propDisc = makePropBlurDisc(1.06);
    propDisc.position.set(0, 0.22, -2.96);
    model.add(propDisc);
    model.add(propGroup);

    // Fixed tricycle gear aligned flush to wheelContactY (-1.18) with clean angled spring-steel main legs
    const noseGear = makeWheelAssembly(0.75, 0.20, 0.12, strutMat, tireMat, redMat);
    noseGear.position.set(0, -0.23, -2.15);
    model.add(noseGear);
    const mainL = makeWheelAssembly(0.84, 0.24, 0.14, strutMat, tireMat, redMat);
    mainL.position.set(-1.12, -0.10, 0.35);
    model.add(mainL);
    const mainR = makeWheelAssembly(0.84, 0.24, 0.14, strutMat, tireMat, redMat);
    mainR.position.set(1.12, -0.10, 0.35);
    model.add(mainR);
    // Diagonal spring-steel fairings visually connecting main gear legs up into fuselage floor
    model.add(makeAnchoredStrut(new THREE.Vector3(-0.52, -0.12, 0.35), new THREE.Vector3(-1.12, -0.14, 0.35), 0.05, wingMat, 2.2));
    model.add(makeAnchoredStrut(new THREE.Vector3(0.52, -0.12, 0.35), new THREE.Vector3(1.12, -0.14, 0.35), 0.05, wingMat, 2.2));

    controls.leftAileron = lAil;
    controls.rightAileron = rAil;
    controls.leftFlap = lFlap;
    controls.rightFlap = rFlap;
    controls.leftElevator = lElev;
    controls.rightElevator = rElev;
    controls.rudder = rudder;
    controls.propeller = propGroup;
    controls.propDisc = propDisc;
    controls.navStrobes = addNavLights(
      model,
      new THREE.Vector3(-5.58, 1.25, 0.04),
      new THREE.Vector3(5.58, 1.25, 0.04),
      new THREE.Vector3(0, 2.22, 5.2),
    );
    wingtipLocal = [new THREE.Vector3(-5.55, 1.25, 0.2), new THREE.Vector3(5.55, 1.25, 0.2)];
  } else if (id === 'b737') {
    const skin = createBoeingSkin(anisotropy);
    textureSets.push(skin);
    const bodyMat = new THREE.MeshPhysicalMaterial({
      map: skin.map,
      bumpMap: skin.bumpMap,
      bumpScale: 0.018,
      roughnessMap: skin.roughnessMap,
      roughness: 0.36,
      metalness: 0.14,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    });
    const whiteMat = new THREE.MeshPhysicalMaterial({
      color: 0xf4f7fb,
      roughness: 0.24,
      metalness: 0.16,
      clearcoat: 0.72,
      clearcoatRoughness: 0.14,
    });
    const blueMat = new THREE.MeshPhysicalMaterial({
      color: 0x1844a8,
      roughness: 0.26,
      metalness: 0.24,
      clearcoat: 0.78,
      clearcoatRoughness: 0.14,
    });
    const aluMat = new THREE.MeshStandardMaterial({ color: 0xdbe3ed, roughness: 0.2, metalness: 0.92 });
    const intakeDarkMat = new THREE.MeshStandardMaterial({ color: 0x0f141c, roughness: 0.85, metalness: 0.18 });
    const bayDarkMat = new THREE.MeshStandardMaterial({ color: 0x161b22, roughness: 0.88, metalness: 0.15 });
    const exhaustCoreMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.34, metalness: 0.88 });

    // 1. Unified sculpted fuselage (drooped radome + constant cabin + upward-swept tail cone)
    // Exact dual-side longitudinal UV atlas -> zero cuts, upright un-mirrored branding & aligned windows
    const fusePort = new THREE.Mesh(buildBoeingFuselageHalf('port'), bodyMat);
    fusePort.castShadow = true;
    fusePort.receiveShadow = true;
    const fuseStbd = new THREE.Mesh(buildBoeingFuselageHalf('starboard'), bodyMat);
    fuseStbd.castShadow = true;
    fuseStbd.receiveShadow = true;
    model.add(fusePort, fuseStbd);

    // Subtle APU exhaust tail pipe integrated smoothly at end of tail cone
    const apuTip = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 0.65, 16), exhaustCoreMat);
    apuTip.rotation.x = Math.PI / 2;
    apuTip.position.set(0, 1.34, 18.55);
    model.add(apuTip);

    // Dorsal VHF/Satcom aerodynamic antennas for authentic airliner silhouette
    const satcom = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 10), whiteMat);
    satcom.scale.set(0.62, 0.42, 2.2);
    satcom.position.set(0, 2.45, -2.5);
    model.add(satcom);
    const beaconRed = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xef4444 }),
    );
    beaconRed.position.set(0, 2.48, 2.2);
    model.add(beaconRed);

    // 2. Wing-to-body belly fairing seamlessly blending fuselage and wing roots
    addWingRootFairing(model, 4.95, 1.65, 11.4, -0.92, 0.6, whiteMat);

    // Subtle dark recessed wheel-well bay under fuselage center
    const bay = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.14, 18), bayDarkMat);
    bay.position.set(-2.75, -1.36, 0.85);
    const bayR = bay.clone();
    bayR.position.x = 2.75;
    model.add(bay, bayR);

    // 3. Swept main wings with subtle dihedral (4.5°) and aluminum leading edges
    const wingDihedral = 0.075;
    const wingR = new THREE.Mesh(makeWingGeo(6.0, 1.65, 16.0, 7.8, 0.36, 1), whiteMat);
    wingR.position.set(0, -0.52, -1.6);
    wingR.rotation.z = wingDihedral;
    wingR.castShadow = true;
    wingR.receiveShadow = true;
    model.add(wingR);
    const wingL = new THREE.Mesh(makeWingGeo(6.0, 1.65, 16.0, 7.8, 0.36, -1), whiteMat);
    wingL.position.set(0, -0.52, -1.6);
    wingL.rotation.z = -wingDihedral;
    wingL.castShadow = true;
    wingL.receiveShadow = true;
    model.add(wingL);

    // Curved Blended Winglets lofted cleanly from wingtips (zero rectangular slabs!)
    const tipY = -0.52 + 16.0 * Math.sin(wingDihedral);
    const tipZ = -1.6 + 7.8 - 0.1;
    const wlL = new THREE.Mesh(buildBlendedWingletGeo(-1), blueMat);
    wlL.position.set(-15.92, tipY, tipZ);
    wlL.castShadow = true;
    model.add(wlL);
    const wlR = new THREE.Mesh(buildBlendedWingletGeo(1), blueMat);
    wlR.position.set(15.92, tipY, tipZ);
    wlR.castShadow = true;
    model.add(wlR);

    // 4. Twin contoured CFM56-7B underwing turbofans (x = ±5.4, well outboard of main gear!)
    const cowlGeo = buildTurbofanCowlingGeo();
    for (const side of [-1, 1]) {
      const ex = side * 5.45;
      const ey = -1.66;
      const ez = -2.05;

      // Swept aerodynamic pylon linking nacelle cleanly up into wing underside
      const pylonShape = new THREE.Shape();
      pylonShape.moveTo(-2.4, 0.25);
      pylonShape.lineTo(1.2, 0.15);
      pylonShape.lineTo(1.6, 1.38);
      pylonShape.lineTo(-1.1, 1.68);
      pylonShape.closePath();
      const pylonGeo = new THREE.ExtrudeGeometry(pylonShape, {
        depth: 0.42,
        bevelEnabled: true,
        bevelThickness: 0.08,
        bevelSize: 0.06,
        bevelSegments: 2,
      });
      pylonGeo.rotateY(-Math.PI / 2);
      pylonGeo.translate(0.21, 0, 0);
      const pylon = new THREE.Mesh(pylonGeo, whiteMat);
      pylon.position.set(ex, ey + 0.3, ez + 0.4);
      pylon.castShadow = true;
      model.add(pylon);

      // Contoured blue fan cowl
      const nacelle = new THREE.Mesh(cowlGeo, blueMat);
      nacelle.position.set(ex, ey, ez);
      nacelle.castShadow = true;
      nacelle.receiveShadow = true;
      model.add(nacelle);

      // Chrome rounded intake lip ring
      const lip = new THREE.Mesh(new THREE.TorusGeometry(1.01, 0.135, 16, 32), aluMat);
      lip.position.set(ex, ey, ez - 1.92);
      model.add(lip);

      // Dark acoustic inner barrel backdrop behind fan blades
      const innerBack = new THREE.Mesh(new THREE.CircleGeometry(0.92, 24), intakeDarkMat);
      innerBack.position.set(ex, ey, ez - 1.15);
      model.add(innerBack);

      // Inner titanium hot-section core & conical exhaust plug
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.82, 1.35, 22), exhaustCoreMat);
      core.rotation.x = Math.PI / 2;
      core.position.set(ex, ey, ez + 1.52);
      model.add(core);
      const plug = new THREE.Mesh(new THREE.ConeGeometry(0.56, 1.35, 20), nozzleMat);
      plug.rotation.x = Math.PI / 2;
      plug.position.set(ex, ey, ez + 2.48);
      model.add(plug);

      // Visible 20-blade spinning titanium fan + conical swirl spinner
      const fan = new THREE.Group();
      fan.position.set(ex, ey, ez - 1.48);
      const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.62, 18), intakeDarkMat);
      spinner.rotation.x = -Math.PI / 2;
      spinner.position.z = -0.18;
      fan.add(spinner);
      const spinTip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 12), whiteMat);
      spinTip.rotation.x = -Math.PI / 2;
      spinTip.position.z = -0.44;
      fan.add(spinTip);
      const bladeGeo = new THREE.BoxGeometry(0.11, 0.78, 0.045);
      for (let i = 0; i < 20; i++) {
        const ang = (i / 20) * Math.PI * 2;
        const b = new THREE.Mesh(bladeGeo, darkMetalMat);
        b.position.set(Math.cos(ang) * 0.48, Math.sin(ang) * 0.48, 0);
        b.rotation.z = ang - Math.PI / 2;
        b.rotation.x = 0.28; // realistic fan blade pitch twist
        fan.add(b);
      }
      model.add(fan);
      controls.fans.push(fan);
    }

    // 5. Empennage: horizontal stabilizers + swept vertical tail fin with FLUSH hinged rudder
    const hR = new THREE.Mesh(makeWingGeo(3.2, 1.15, 6.2, 3.2, 0.2, 1), whiteMat);
    hR.position.set(0, 1.25, 14.3);
    hR.rotation.z = 0.05;
    hR.castShadow = true;
    model.add(hR);
    const hL = new THREE.Mesh(makeWingGeo(3.2, 1.15, 6.2, 3.2, 0.2, -1), whiteMat);
    hL.position.set(0, 1.25, 14.3);
    hL.rotation.z = -0.05;
    hL.castShadow = true;
    model.add(hL);

    const tailAssy = makeSweptTailWithRudder(5.8, 1.95, 6.9, 4.15, 0.34, 0.30, blueMat, blueMat, aluMat);
    tailAssy.group.position.set(0, 1.68, 12.2);
    model.add(tailAssy.group);
    const rudder = tailAssy.rudder;

    // 6. Animated wing & tail surfaces aligned cleanly to trailing edges (zero gaps)
    const lAil = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.12, 0.52), whiteMat);
    lAil.position.set(-12.2, -0.52 + 12.2 * Math.sin(wingDihedral), 4.72);
    lAil.rotation.y = 0.36;
    const rAil = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.12, 0.52), whiteMat);
    rAil.position.set(12.2, -0.52 + 12.2 * Math.sin(wingDihedral), 4.72);
    rAil.rotation.y = -0.36;
    const lFlap = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.13, 0.72), whiteMat);
    lFlap.position.set(-6.0, -0.52 + 6.0 * Math.sin(wingDihedral), 2.95);
    lFlap.rotation.y = 0.32;
    const rFlap = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.13, 0.72), whiteMat);
    rFlap.position.set(6.0, -0.52 + 6.0 * Math.sin(wingDihedral), 2.95);
    rFlap.rotation.y = -0.32;
    const lElev = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.12, 0.5), whiteMat);
    lElev.position.set(-3.3, 1.42, 16.95);
    lElev.rotation.y = 0.38;
    const rElev = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.12, 0.5), whiteMat);
    rElev.position.set(3.3, 1.42, 16.95);
    rElev.rotation.y = -0.38;
    model.add(lAil, rAil, lFlap, rFlap, lElev, rElev);

    // Upper-wing landing spoilers / airbrakes flush to dihedral wing surface
    const lSpoiler = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.08, 0.62), aluMat);
    lSpoiler.position.set(-5.8, -0.34 + 5.8 * Math.sin(wingDihedral), 1.85);
    lSpoiler.rotation.y = 0.30;
    const rSpoiler = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.08, 0.62), aluMat);
    rSpoiler.position.set(5.8, -0.34 + 5.8 * Math.sin(wingDihedral), 1.85);
    rSpoiler.rotation.y = -0.30;
    model.add(lSpoiler, rSpoiler);
    controls.spoilers.push(lSpoiler, rSpoiler);

    // 7. Authentic Dual-Wheel Nose & Main Landing Gear aligned flush to wheelContactY (-3.22)
    // Main gear positioned at x = ±2.85 (completely clear inboard & aft of nacelles at ±5.45!)
    const noseGear = makeDualWheelAssembly(1.64, 0.42, 0.24, 0.46, strutMat, tireMat, hubMat);
    noseGear.position.set(0, -1.16, -12.8);
    const mainL = makeDualWheelAssembly(1.62, 0.56, 0.34, 0.66, strutMat, tireMat, hubMat);
    mainL.position.set(-2.85, -1.04, 0.85);
    const mainR = makeDualWheelAssembly(1.62, 0.56, 0.34, 0.66, strutMat, tireMat, hubMat);
    mainR.position.set(2.85, -1.04, 0.85);
    const doorL = makeGearDoor(1.05, 2.15, whiteMat, -1);
    doorL.position.set(-2.25, -1.32, 0.85);
    const doorR = makeGearDoor(1.05, 2.15, whiteMat, 1);
    doorR.position.set(2.25, -1.32, 0.85);
    model.add(noseGear, mainL, mainR, doorL, doorR);
    controls.gearGroups.push(noseGear, mainL, mainR);
    controls.gearDoors.push(doorL, doorR);

    controls.leftAileron = lAil;
    controls.rightAileron = rAil;
    controls.leftFlap = lFlap;
    controls.rightFlap = rFlap;
    controls.leftElevator = lElev;
    controls.rightElevator = rElev;
    controls.rudder = rudder;
    controls.navStrobes = addNavLights(
      model,
      new THREE.Vector3(-17.45, tipY + 2.85, tipZ + 1.45),
      new THREE.Vector3(17.45, tipY + 2.85, tipZ + 1.45),
      new THREE.Vector3(0, 8.58, 18.25),
    );
    wingtipLocal = [
      new THREE.Vector3(-17.4, tipY + 2.8, tipZ + 1.5),
      new THREE.Vector3(17.4, tipY + 2.8, tipZ + 1.5),
    ];
  } else if (id === 'p51d') {
    const skin = createMustangMetalSkin(anisotropy);
    textureSets.push(skin);

    const metalMat = new THREE.MeshPhysicalMaterial({
      map: skin.map,
      bumpMap: skin.bumpMap,
      bumpScale: 0.015,
      roughnessMap: skin.roughnessMap,
      roughness: 0.22,
      metalness: 0.90,
      clearcoat: 0.35,
      clearcoatRoughness: 0.14,
    });
    const wingMetalMat = new THREE.MeshPhysicalMaterial({
      color: 0xd0d7e0,
      roughness: 0.24,
      metalness: 0.88,
      clearcoat: 0.3,
    });
    const redMat = new THREE.MeshPhysicalMaterial({ color: 0xdc2626, roughness: 0.32, metalness: 0.22, clearcoat: 0.55 });
    const glassMat = makeGlassMaterial(0xdbeafe, 0.42);

    // Unified continuous Mustang fuselage (seamless checkered nose -> cockpit deck -> tapered tail)
    const mustangStations: FuselageStation[] = [
      [-4.12, 0.28, 0.28, 0.22, 0.26, 0.0],
      [-3.75, 0.46, 0.46, 0.22, 0.44, 0.0],
      [-3.05, 0.56, 0.56, 0.23, 0.56, 0.05],
      [-2.15, 0.62, 0.64, 0.24, 0.66, 0.06],
      [-1.05, 0.64, 0.68, 0.26, 0.68, 0.06],
      [0.10, 0.63, 0.68, 0.26, 0.66, 0.06],
      [1.25, 0.58, 0.62, 0.28, 0.60, 0.05],
      [2.55, 0.49, 0.54, 0.32, 0.50, 0.02],
      [3.85, 0.36, 0.46, 0.38, 0.38, 0.0],
      [4.95, 0.22, 0.34, 0.42, 0.26, 0.0],
      [5.52, 0.10, 0.18, 0.44, 0.14, 0.0],
    ];
    addUnifiedFuselage(model, mustangStations, metalMat, 28);

    // Subtle exhaust manifold stacks protruding along forward engine cowl
    for (const s of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.14, 8), nozzleMat);
        pipe.rotation.z = s * Math.PI * 0.42;
        pipe.position.set(s * 0.54, 0.30, -2.55 + i * 0.24);
        model.add(pipe);
      }
    }

    // Iconic sculpted ventral radiator scoop anchored flush to belly
    const scoopGeo = new THREE.ExtrudeGeometry(
      (() => {
        const sh = new THREE.Shape();
        sh.moveTo(-0.4, 0.16);
        sh.lineTo(1.85, 0.16);
        sh.lineTo(1.45, -0.34);
        sh.lineTo(-0.1, -0.36);
        sh.lineTo(-0.48, -0.26);
        sh.closePath();
        return sh;
      })(),
      { depth: 0.64, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 2 },
    );
    scoopGeo.translate(0, 0, -0.32);
    scoopGeo.rotateY(-Math.PI / 2);
    scoopGeo.computeVertexNormals();
    const scoop = new THREE.Mesh(scoopGeo, wingMetalMat);
    scoop.position.set(0, -0.34, 0.35);
    scoop.castShadow = true;
    model.add(scoop);
    const scoopIntake = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.32, 0.08),
      new THREE.MeshBasicMaterial({ color: 0x090d14 }),
    );
    scoopIntake.position.set(0, -0.50, -0.05);
    model.add(scoopIntake);

    // Framed bubble canopy anchored flush onto upper deck
    const canopy = makeFramedCanopy(0.46, 0.54, 1.32, glassMat, wingMetalMat, [-0.52, 0.05, 0.55]);
    canopy.position.set(0, 0.80, 0.32);
    model.add(canopy);

    // Straight laminar-flow Mustang wings with smooth root fillet
    const wingR = new THREE.Mesh(makeWingGeo(2.08, 1.08, 5.62, 0.24, 0.15, 1), wingMetalMat);
    wingR.position.set(0, -0.18, -0.45);
    wingR.rotation.z = 0.04;
    wingR.castShadow = true;
    wingR.receiveShadow = true;
    model.add(wingR);
    const wingL = new THREE.Mesh(makeWingGeo(2.08, 1.08, 5.62, 0.24, 0.15, -1), wingMetalMat);
    wingL.position.set(0, -0.18, -0.45);
    wingL.rotation.z = -0.04;
    wingL.castShadow = true;
    wingL.receiveShadow = true;
    model.add(wingL);
    addWingRootFairing(model, 1.95, 0.58, 3.2, -0.12, 0.18, wingMetalMat);

    // 6x .50 cal wing gun barrels anchored into leading-edge blast cuffs
    for (const side of [-1, 1]) {
      for (const offset of [2.05, 2.38, 2.71]) {
        const zEdge = -1.32 + offset * 0.05;
        const yEdge = -0.18 + offset * 0.04;
        const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.24, 8), darkMetalMat);
        cuff.rotation.x = Math.PI / 2;
        cuff.position.set(side * offset, yEdge, zEdge - 0.05);
        const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.42, 8), nozzleMat);
        gun.rotation.x = Math.PI / 2;
        gun.position.set(side * offset, yEdge, zEdge - 0.22);
        model.add(cuff, gun);
      }
    }

    // Horizontal & vertical tail surfaces with flush hinged rudder
    const hR = new THREE.Mesh(makeWingGeo(1.06, 0.62, 1.96, 0.2, 0.08, 1), wingMetalMat);
    hR.position.set(0, 0.44, 4.9);
    hR.castShadow = true;
    model.add(hR);
    const hL = new THREE.Mesh(makeWingGeo(1.06, 0.62, 1.96, 0.2, 0.08, -1), wingMetalMat);
    hL.position.set(0, 0.44, 4.9);
    hL.castShadow = true;
    model.add(hL);
    const tailAssy = makeSweptTailWithRudder(1.68, 0.85, 1.88, 0.56, 0.11, 0.34, wingMetalMat, redMat);
    tailAssy.group.position.set(0, 0.44, 4.38);
    model.add(tailAssy.group);
    const rudder = tailAssy.rudder;

    const lAil = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.06, 0.26), wingMetalMat);
    lAil.position.set(-4.2, -0.02, 0.48);
    model.add(lAil);
    const rAil = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.06, 0.26), wingMetalMat);
    rAil.position.set(4.2, -0.02, 0.48);
    model.add(rAil);
    const lElev = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.05, 0.26), wingMetalMat);
    lElev.position.set(-1.02, 0.44, 5.42);
    model.add(lElev);
    const rElev = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.05, 0.26), wingMetalMat);
    rElev.position.set(1.02, 0.44, 5.42);
    model.add(rElev);
    const lFlap = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.06, 0.32), wingMetalMat);
    lFlap.position.set(-1.9, -0.09, 0.48);
    const rFlap = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.06, 0.32), wingMetalMat);
    rFlap.position.set(1.9, -0.09, 0.48);
    model.add(lFlap, rFlap);

    // 4-blade Hamilton Standard propeller + glossy red spinner
    const prop = new THREE.Group();
    prop.position.set(0, 0.22, -4.22);
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.72, 20), redMat);
    spinner.rotation.x = -Math.PI / 2;
    prop.add(spinner);
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(3.18, 0.18, 0.035), darkMetalMat);
    const b2 = b1.clone();
    b2.rotation.z = Math.PI / 2;
    prop.add(b1, b2);
    const propDisc = makePropBlurDisc(1.58);
    propDisc.position.set(0, 0.22, -4.16);
    model.add(propDisc);
    model.add(prop);

    // Retractable taildragger gear + bay doors aligned flush to -1.62
    const mainL = makeWheelAssembly(1.12, 0.3, 0.18, strutMat, tireMat, hubMat);
    mainL.position.set(-1.55, -0.2, -0.95);
    const mainR = makeWheelAssembly(1.12, 0.3, 0.18, strutMat, tireMat, hubMat);
    mainR.position.set(1.55, -0.2, -0.95);
    const tailWheel = makeWheelAssembly(0.5, 0.13, 0.09, strutMat, tireMat, hubMat);
    tailWheel.position.set(0, 0.12, 4.75);
    const doorL = makeGearDoor(0.62, 1.15, wingMetalMat, -1);
    doorL.position.set(-1.25, -0.24, -0.95);
    const doorR = makeGearDoor(0.62, 1.15, wingMetalMat, 1);
    doorR.position.set(1.25, -0.24, -0.95);
    model.add(mainL, mainR, tailWheel, doorL, doorR);
    controls.gearGroups.push(mainL, mainR, tailWheel);
    controls.gearDoors.push(doorL, doorR);

    controls.leftAileron = lAil;
    controls.rightAileron = rAil;
    controls.leftFlap = lFlap;
    controls.rightFlap = rFlap;
    controls.leftElevator = lElev;
    controls.rightElevator = rElev;
    controls.rudder = rudder;
    controls.propeller = prop;
    controls.propDisc = propDisc;
    controls.navStrobes = addNavLights(
      model,
      new THREE.Vector3(-5.68, 0.05, -0.2),
      new THREE.Vector3(5.68, 0.05, -0.2),
      new THREE.Vector3(0, 2.34, 5.2),
    );
    wingtipLocal = [new THREE.Vector3(-5.65, 0.05, 0.1), new THREE.Vector3(5.65, 0.05, 0.1)];
    muzzleLocal = [new THREE.Vector3(-2.38, -0.08, -1.7), new THREE.Vector3(2.38, -0.08, -1.7)];
  } else if (id === 'f16c') {
    const skin = createF16Skin(anisotropy);
    textureSets.push(skin);
    const bodyMat = new THREE.MeshPhysicalMaterial({
      map: skin.map,
      bumpMap: skin.bumpMap,
      bumpScale: 0.016,
      roughnessMap: skin.roughnessMap,
      roughness: 0.44,
      metalness: 0.42,
      clearcoat: 0.25,
      clearcoatRoughness: 0.3,
    });
    const wingMat = new THREE.MeshStandardMaterial({ color: 0x6f7c8c, roughness: 0.46, metalness: 0.40 });
    const tankMat = new THREE.MeshStandardMaterial({ color: 0x8995a4, roughness: 0.48, metalness: 0.32 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x262e39, roughness: 0.56, metalness: 0.5 });
    const glassMat = makeGlassMaterial(0xf59e0b, 0.52); // authentic gold-tinted ITO canopy

    // Unified continuous Viper fuselage with blended LERX cheeks
    const f16Stations: FuselageStation[] = [
      [-8.05, 0.02, 0.02, 0.06, 0.02, 0.0],
      [-7.40, 0.24, 0.20, 0.09, 0.20, 0.0],
      [-6.30, 0.48, 0.40, 0.13, 0.38, 0.0],
      [-5.10, 0.68, 0.56, 0.16, 0.50, 0.08],
      [-3.80, 0.84, 0.66, 0.16, 0.58, 0.18],
      [-2.20, 1.08, 0.72, 0.16, 0.66, 0.32], // wing-body strake blend begins
      [-0.40, 1.18, 0.78, 0.16, 0.68, 0.34],
      [1.80, 1.12, 0.78, 0.16, 0.66, 0.26],
      [3.60, 0.96, 0.72, 0.14, 0.62, 0.16],
      [5.35, 0.72, 0.62, 0.12, 0.56, 0.04],
    ];
    addUnifiedFuselage(model, f16Stations, bodyMat, 28);

    // Sleek sculpted dorsal avionics spine anchored flush from canopy aft to fin
    const spineGeo = new THREE.CylinderGeometry(0.28, 0.36, 5.4, 12);
    spineGeo.rotateX(Math.PI / 2);
    spineGeo.scale(1.0, 0.72, 1.0);
    const spine = new THREE.Mesh(spineGeo, wingMat);
    spine.position.set(0, 0.82, 1.85);
    spine.castShadow = true;
    model.add(spine);

    // Sculpted ventral chin air intake with curved lip & dark recessed inlet wall
    const intakeOuterPts = [
      new THREE.Vector2(0.46, -1.95),
      new THREE.Vector2(0.54, -1.85),
      new THREE.Vector2(0.62, -1.35),
      new THREE.Vector2(0.64, 0.2),
      new THREE.Vector2(0.58, 1.9),
      new THREE.Vector2(0.32, 1.95),
    ];
    const intakeGeo = new THREE.LatheGeometry(intakeOuterPts, 20);
    intakeGeo.rotateX(Math.PI / 2);
    intakeGeo.scale(1.18, 0.62, 1.0);
    const intakeCowl = new THREE.Mesh(intakeGeo, tankMat);
    intakeCowl.position.set(0, -0.52, -1.85);
    intakeCowl.castShadow = true;
    model.add(intakeCowl);
    const intakeHole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.46, 0.16, 16),
      new THREE.MeshBasicMaterial({ color: 0x090d14 }),
    );
    intakeHole.rotation.x = Math.PI / 2;
    intakeHole.scale.set(1.22, 1, 0.60);
    intakeHole.position.set(0, -0.52, -3.72);
    model.add(intakeHole);

    // Gold-tinted teardrop bubble canopy with metallic structural bow frame
    const canopy = makeFramedCanopy(0.52, 0.56, 2.02, glassMat, darkMat, [-0.30, 0.48]);
    canopy.position.set(0, 0.78, -2.95);
    model.add(canopy);

    // Cropped delta wings with seamless blended root fairing
    const wingR = new THREE.Mesh(makeWingGeo(3.65, 1.12, 4.92, 2.32, 0.15, 1), wingMat);
    wingR.position.set(0, 0.05, -0.22);
    wingR.castShadow = true;
    wingR.receiveShadow = true;
    model.add(wingR);
    const wingL = new THREE.Mesh(makeWingGeo(3.65, 1.12, 4.92, 2.32, 0.15, -1), wingMat);
    wingL.position.set(0, 0.05, -0.22);
    wingL.castShadow = true;
    wingL.receiveShadow = true;
    model.add(wingL);

    // Anchored underwing pylons + streamlined drop tanks + inner AIM-9 + wingtip launch rails
    const missileMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.34, metalness: 0.25 });
    for (const side of [-1, 1]) {
      // Inner tank pylon anchored cleanly from wing underside (0.04) down to tank crown (-0.28)
      model.add(makeAnchoredPylon(side * 2.25, 0.05, -0.34, -0.1, 1.55, 0.12, 1.38, 0.11, wingMat));
      const tank = makeDropTank(3.85, 0.26, tankMat);
      tank.position.set(side * 2.25, -0.46, 0.62);
      model.add(tank);

      // Outer missile pylon + detailed AIM-9 Sidewinder
      model.add(makeAnchoredPylon(side * 3.55, 0.04, -0.24, 0.45, 1.85, 0.55, 1.72, 0.09, wingMat));
      const aimInner = makeDetailedMissile(2.75, 0.085, missileMat, darkMat);
      aimInner.position.set(side * 3.55, -0.28, 1.15);
      model.add(aimInner);

      // Wingtip launch rail anchored straight onto outer wing edge
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 2.35), darkMat);
      rail.position.set(side * 4.94, 0.05, 1.55);
      model.add(rail);
      const tipAim = makeDetailedMissile(2.65, 0.08, missileMat, darkMat);
      tipAim.position.set(side * 5.06, 0.05, 1.58);
      model.add(tipAim);
    }

    // Horizontal stabilators + single tall swept tail fin with flush rudder
    const hR = new THREE.Mesh(makeWingGeo(1.72, 0.66, 2.48, 1.25, 0.1, 1), wingMat);
    hR.position.set(0, 0.08, 4.55);
    hR.castShadow = true;
    model.add(hR);
    const hL = new THREE.Mesh(makeWingGeo(1.72, 0.66, 2.48, 1.25, 0.1, -1), wingMat);
    hL.position.set(0, 0.08, 4.55);
    hL.castShadow = true;
    model.add(hL);
    const tailAssy = makeSweptTailWithRudder(3.2, 1.0, 3.18, 2.15, 0.15, 0.28, wingMat, darkMat);
    tailAssy.group.position.set(0, 0.62, 3.2);
    model.add(tailAssy.group);
    const rudder = tailAssy.rudder;

    // Variable exhaust nozzle + blue afterburner
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 1.35, 20), nozzleMat);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(0, 0.12, 5.82);
    model.add(nozzle);
    controls.nozzles.push(nozzle);

    const ab = makeAfterburnerFlame(0.48, 5.2, spec.afterburnerColor);
    ab.mesh.position.set(0, 0.12, 6.45);
    model.add(ab.mesh);
    controls.afterburners.push(ab.mesh);
    controls.afterburnerLights.push(ab.light);

    // Animated surfaces & flaps
    const lAil = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.06, 0.34), wingMat);
    lAil.position.set(-3.4, 0.05, 1.85);
    const rAil = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.06, 0.34), wingMat);
    rAil.position.set(3.4, 0.05, 1.85);
    const lFlap = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.36), wingMat);
    lFlap.position.set(-1.65, 0.05, 1.9);
    const rFlap = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.36), wingMat);
    rFlap.position.set(1.65, 0.05, 1.9);
    const lElev = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.06, 0.42), wingMat);
    lElev.position.set(-1.5, 0.08, 5.45);
    const rElev = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.06, 0.42), wingMat);
    rElev.position.set(1.5, 0.08, 5.45);
    model.add(lAil, rAil, lFlap, rFlap, lElev, rElev);

    // Split trailing-edge tail speedbrakes
    const lSp = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.06, 0.85), nozzleMat);
    lSp.position.set(-0.78, 0.14, 4.95);
    const rSp = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.06, 0.85), nozzleMat);
    rSp.position.set(0.78, 0.14, 4.95);
    model.add(lSp, rSp);
    controls.spoilers.push(lSp, rSp);

    // Retractable tricycle gear + bay doors aligned flush to -1.78
    const noseGear = makeWheelAssembly(0.84, 0.24, 0.16, strutMat, tireMat, hubMat);
    noseGear.position.set(0, -0.7, -2.5);
    const mainL = makeWheelAssembly(1.18, 0.32, 0.22, strutMat, tireMat, hubMat);
    mainL.position.set(-1.35, -0.28, 1.1);
    const mainR = makeWheelAssembly(1.18, 0.32, 0.22, strutMat, tireMat, hubMat);
    mainR.position.set(1.35, -0.28, 1.1);
    const doorL = makeGearDoor(0.65, 1.35, wingMat, -1);
    doorL.position.set(-1.02, -0.45, 1.1);
    const doorR = makeGearDoor(0.65, 1.35, wingMat, 1);
    doorR.position.set(1.02, -0.45, 1.1);
    model.add(noseGear, mainL, mainR, doorL, doorR);
    controls.gearGroups.push(noseGear, mainL, mainR);
    controls.gearDoors.push(doorL, doorR);

    controls.leftAileron = lAil;
    controls.rightAileron = rAil;
    controls.leftFlap = lFlap;
    controls.rightFlap = rFlap;
    controls.leftElevator = lElev;
    controls.rightElevator = rElev;
    controls.rudder = rudder;
    controls.navStrobes = addNavLights(
      model,
      new THREE.Vector3(-5.06, 0.05, 2.4),
      new THREE.Vector3(5.06, 0.05, 2.4),
      new THREE.Vector3(0, 3.82, 5.95),
    );
    wingtipLocal = [new THREE.Vector3(-5.0, 0.05, 2.6), new THREE.Vector3(5.0, 0.05, 2.6)];
    muzzleLocal = [new THREE.Vector3(-0.85, 0.36, -2.4)];
    missileLocal = [new THREE.Vector3(-3.55, -0.28, 0.0), new THREE.Vector3(3.55, -0.28, 0.0)];
  } else if (id === 'f4e') {
    const skin = createF4JungleCamoSkin(anisotropy);
    textureSets.push(skin);
    const bodyMat = new THREE.MeshStandardMaterial({
      map: skin.map,
      bumpMap: skin.bumpMap,
      bumpScale: 0.02,
      roughnessMap: skin.roughnessMap,
      roughness: 0.66,
      metalness: 0.22,
    });
    const camoOliveMat = new THREE.MeshStandardMaterial({ color: 0x4b5438, roughness: 0.68, metalness: 0.18 });
    const camoTanMat = new THREE.MeshStandardMaterial({ color: 0x675b3e, roughness: 0.70, metalness: 0.16 });
    const darkMetalTrim = new THREE.MeshStandardMaterial({ color: 0x22272e, roughness: 0.56, metalness: 0.45 });
    const glassMat = makeGlassMaterial(0x93c5fd, 0.44);

    // Unified heavy F-4E Phantom II fuselage with authentic drooped nose profile
    const f4Stations: FuselageStation[] = [
      [-9.95, 0.025, 0.025, -0.16, 0.025, 0.0], // signature sharper drooped radar nose tip
      [-9.15, 0.34, 0.30, -0.05, 0.25, 0.02],
      [-7.85, 0.65, 0.55, 0.06, 0.45, 0.08],
      [-6.25, 0.87, 0.72, 0.16, 0.58, 0.16],
      [-4.20, 1.08, 0.88, 0.24, 0.68, 0.24],
      [-1.80, 1.26, 0.95, 0.24, 0.74, 0.26],
      [0.80, 1.30, 0.92, 0.24, 0.74, 0.24],
      [3.20, 1.22, 0.84, 0.20, 0.70, 0.20],
      [5.10, 1.06, 0.72, 0.16, 0.62, 0.14],
      [6.18, 0.94, 0.60, 0.14, 0.54, 0.08],
    ];
    addUnifiedFuselage(model, f4Stations, bodyMat, 30);

    // Subtle M61A1 chin gun fairing directly under drooped nose radome
    const gunPod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.16, 1.95, 12),
      darkMetalTrim,
    );
    gunPod.rotation.x = Math.PI / 2;
    gunPod.position.set(0, -0.34, -7.85);
    model.add(gunPod);

    // Tandem framed cockpit canopy with metallic dividers
    const canopy = makeFramedCanopy(0.58, 0.58, 2.75, glassMat, darkMetalTrim, [-0.52, -0.02, 0.44]);
    canopy.position.set(0, 1.02, -2.75);
    model.add(canopy);

    // Deep rectangular side splitter intakes with sharp lips, boundary-layer splitter plates & dark duct interiors
    const intakeShape = new THREE.Shape();
    intakeShape.moveTo(-0.36, 0.50);
    intakeShape.lineTo(0.36, 0.46);
    intakeShape.lineTo(0.32, -0.46);
    intakeShape.lineTo(-0.36, -0.50);
    intakeShape.closePath();
    const inGeo = new THREE.ExtrudeGeometry(intakeShape, {
      depth: 4.85,
      bevelEnabled: true,
      bevelThickness: 0.09,
      bevelSize: 0.055,
      bevelSegments: 2,
    });
    inGeo.computeVertexNormals();
    const intakeLipMat = new THREE.MeshStandardMaterial({ color: 0x3b4432, roughness: 0.52, metalness: 0.35 });
    for (const side of [-1, 1]) {
      const intake = new THREE.Mesh(inGeo, camoOliveMat);
      intake.position.set(side * 1.24, 0.20, -4.32);
      intake.castShadow = true;
      model.add(intake);

      // Sharp angled splitter plate separated slightly from fuselage flank
      const splitter = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.96, 0.92), darkMetalTrim);
      splitter.position.set(side * 0.90, 0.20, -4.24);
      splitter.rotation.y = side * 0.08;
      model.add(splitter);

      // Crisp metallic intake lip collar framing the deep dark duct
      const lip = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.94, 0.14), intakeLipMat);
      lip.position.set(side * 1.26, 0.20, -4.38);
      model.add(lip);

      const hole = new THREE.Mesh(
        new THREE.BoxGeometry(0.50, 0.78, 0.22),
        new THREE.MeshBasicMaterial({ color: 0x05070c }),
      );
      hole.position.set(side * 1.27, 0.20, -4.39);
      model.add(hole);
    }

    // Broad swept wings with seamlessly attached signature upturned outer wingtips
    const wingR = new THREE.Mesh(makeWingGeo(4.45, 1.85, 5.25, 2.55, 0.20, 1), camoOliveMat);
    wingR.position.set(0, -0.22, 0.15);
    wingR.castShadow = true;
    wingR.receiveShadow = true;
    model.add(wingR);
    const wingL = new THREE.Mesh(makeWingGeo(4.45, 1.85, 5.25, 2.55, 0.20, -1), camoOliveMat);
    wingL.position.set(0, -0.22, 0.15);
    wingL.castShadow = true;
    wingL.receiveShadow = true;
    model.add(wingL);

    const missileMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.36, metalness: 0.28 });
    const tankMat = new THREE.MeshStandardMaterial({ color: 0x626c50, roughness: 0.62, metalness: 0.26 });
    // Centerline 600-gal naval drop tank anchored flush under belly
    model.add(makeAnchoredPylon(0, -0.44, -0.68, 0.2, 2.2, 0.35, 1.95, 0.16, camoTanMat));
    const centerTank = makeDropTank(4.9, 0.30, tankMat);
    centerTank.position.set(0, -0.82, 0.62);
    model.add(centerTank);

    for (const side of [-1, 1]) {
      // Seamless upturned wingtip extension pivoted right from outer wing edge
      const tip = new THREE.Mesh(makeWingGeo(1.85, 1.15, 1.45, 0.65, 0.16, side as 1 | -1), camoTanMat);
      tip.position.set(side * 5.22, -0.22, 2.52);
      tip.rotation.z = side * 0.22;
      tip.castShadow = true;
      model.add(tip);

      // Anchored inner missile pylons + detailed AIM-7/AIM-9 missiles
      model.add(makeAnchoredPylon(side * 2.9, -0.20, -0.72, -0.25, 1.75, -0.05, 1.62, 0.14, camoTanMat));
      const msl = makeDetailedMissile(3.25, 0.105, missileMat, darkMetalTrim);
      msl.position.set(side * 2.9, -0.78, 0.72);
      model.add(msl);

      // Anchored outer wing drop tank pylons + 370-gal external fuel tanks
      model.add(makeAnchoredPylon(side * 4.18, -0.21, -0.68, 0.45, 1.85, 0.62, 1.65, 0.12, camoOliveMat));
      const wingTank = makeDropTank(4.2, 0.24, tankMat);
      wingTank.position.set(side * 4.18, -0.78, 1.32);
      model.add(wingTank);
    }

    // Real anhedral stabilators + twin canted vertical fins anchored into rear engine fairing
    const hR = new THREE.Mesh(makeWingGeo(2.05, 0.85, 2.95, 1.62, 0.13, 1), camoTanMat);
    hR.position.set(0, 0.28, 5.95);
    hR.rotation.z = -0.26;
    hR.castShadow = true;
    model.add(hR);
    const hL = new THREE.Mesh(makeWingGeo(2.05, 0.85, 2.95, 1.62, 0.13, -1), camoTanMat);
    hL.position.set(0, 0.28, 5.95);
    hL.rotation.z = 0.26;
    hL.castShadow = true;
    model.add(hL);

    const tailL = makeSweptTailWithRudder(3.6, 1.15, 2.9, 2.4, 0.15, 0.28, camoOliveMat, camoTanMat);
    tailL.group.position.set(-0.84, 0.54, 4.05);
    tailL.group.rotation.z = 0.20;
    model.add(tailL.group);
    const tailR = makeSweptTailWithRudder(3.6, 1.15, 2.9, 2.4, 0.15, 0.28, camoOliveMat, camoTanMat);
    tailR.group.position.set(0.84, 0.54, 4.05);
    tailR.group.rotation.z = -0.20;
    model.add(tailR.group);
    const rudder = tailL.rudder;
    const rudder2 = tailR.rudder;

    // Twin deeply recessed J79 exhausts with inner turbine rings & warm orange afterburners
    const innerHotMat = new THREE.MeshStandardMaterial({ color: 0x1e1612, roughness: 0.72, metalness: 0.6 });
    const glowRingMat = new THREE.MeshBasicMaterial({ color: 0x3b1d0c });
    for (const side of [-1, 1]) {
      const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.50, 0.58, 1.55, 22, 1, true), nozzleMat);
      noz.rotation.x = Math.PI / 2;
      noz.position.set(side * 0.54, 0.12, 6.24);
      model.add(noz);
      controls.nozzles.push(noz);

      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.85, 18), innerHotMat);
      core.rotation.x = Math.PI / 2;
      core.position.set(side * 0.54, 0.12, 6.25);
      model.add(core);

      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.045, 8, 20), glowRingMat);
      ring.position.set(side * 0.54, 0.12, 6.72);
      model.add(ring);

      const ab = makeAfterburnerFlame(0.44, 5.8, spec.afterburnerColor);
      ab.mesh.position.set(side * 0.54, 0.12, 6.95);
      model.add(ab.mesh);
      controls.afterburners.push(ab.mesh);
      controls.afterburnerLights.push(ab.light);
    }

    // Animated surfaces & flaps
    const lAil = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.42), camoOliveMat);
    lAil.position.set(-3.9, -0.2, 2.55);
    const rAil = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.42), camoOliveMat);
    rAil.position.set(3.9, -0.2, 2.55);
    const lFlap = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 0.45), camoOliveMat);
    lFlap.position.set(-1.95, -0.22, 2.65);
    const rFlap = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 0.45), camoOliveMat);
    rFlap.position.set(1.95, -0.22, 2.65);
    const lElev = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 0.45), camoTanMat);
    lElev.position.set(-1.7, -0.02, 7.05);
    const rElev = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 0.45), camoTanMat);
    rElev.position.set(1.7, -0.02, 7.05);
    model.add(lAil, rAil, lFlap, rFlap, lElev, rElev);

    // Upper-wing speedbrakes / spoilers
    const lSp = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.06, 0.42), darkMetalTrim);
    lSp.position.set(-2.2, -0.02, 1.55);
    const rSp = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.06, 0.42), darkMetalTrim);
    rSp.position.set(2.2, -0.02, 1.55);
    model.add(lSp, rSp);
    controls.spoilers.push(lSp, rSp);

    // Functional carrier arresting tailhook anchored beneath rear J79 fairing
    const tailhook = new THREE.Group();
    tailhook.position.set(0, -0.45, 5.15);
    const hookBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 2.05, 10), darkMetalTrim);
    hookBeam.rotation.x = Math.PI / 2;
    hookBeam.position.set(0, 0, 1.0);
    const hookTip = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.18), new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45, metalness: 0.5 }));
    hookTip.position.set(0, -0.04, 2.02);
    tailhook.add(hookBeam, hookTip);
    model.add(tailhook);
    controls.tailhook = tailhook;

    // Naval reinforced gear + bay doors aligned flush to -2.02
    const noseGear = makeWheelAssembly(1.18, 0.28, 0.22, strutMat, tireMat, hubMat);
    noseGear.position.set(0, -0.56, -4.4);
    const mainL = makeWheelAssembly(1.16, 0.38, 0.28, strutMat, tireMat, hubMat);
    mainL.position.set(-2.35, -0.48, 0.9);
    const mainR = makeWheelAssembly(1.16, 0.38, 0.28, strutMat, tireMat, hubMat);
    mainR.position.set(2.35, -0.48, 0.9);
    const doorL = makeGearDoor(0.82, 1.5, camoOliveMat, -1);
    doorL.position.set(-1.95, -0.54, 0.9);
    const doorR = makeGearDoor(0.82, 1.5, camoOliveMat, 1);
    doorR.position.set(1.95, -0.54, 0.9);
    model.add(noseGear, mainL, mainR, doorL, doorR);
    controls.gearGroups.push(noseGear, mainL, mainR);
    controls.gearDoors.push(doorL, doorR);

    controls.leftAileron = lAil;
    controls.rightAileron = rAil;
    controls.leftFlap = lFlap;
    controls.rightFlap = rFlap;
    controls.leftElevator = lElev;
    controls.rightElevator = rElev;
    controls.rudder = rudder;
    controls.rudder2 = rudder2;
    controls.navStrobes = addNavLights(
      model,
      new THREE.Vector3(-6.6, 0.14, 2.75),
      new THREE.Vector3(6.6, 0.14, 2.75),
      new THREE.Vector3(0, 3.62, 6.75),
    );
    wingtipLocal = [new THREE.Vector3(-6.5, 0.14, 2.9), new THREE.Vector3(6.5, 0.14, 2.9)];
    muzzleLocal = [new THREE.Vector3(0, -0.42, -5.6)];
    missileLocal = [new THREE.Vector3(-2.9, -0.78, -0.8), new THREE.Vector3(2.9, -0.78, -0.8)];
  } else if (id === 'fa18') {
    const skin = createFa18Skin(anisotropy);
    textureSets.push(skin);
    const bodyMat = new THREE.MeshStandardMaterial({
      map: skin.map,
      bumpMap: skin.bumpMap,
      bumpScale: 0.018,
      roughnessMap: skin.roughnessMap,
      roughness: 0.52,
      metalness: 0.34,
    });
    const wingMat = new THREE.MeshStandardMaterial({ color: 0x8795a5, roughness: 0.54, metalness: 0.30 });
    const darkTrim = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.48, metalness: 0.48 });
    const glassMat = makeGlassMaterial(0x7dd3fc, 0.48);

    // Sleek area-ruled naval Hornet fuselage
    const faStations: FuselageStation[] = [
      [-8.75, 0.025, 0.025, -0.02, 0.025, 0.0],
      [-7.80, 0.32, 0.28, 0.02, 0.26, 0.05],
      [-6.35, 0.58, 0.48, 0.10, 0.44, 0.14],
      [-4.40, 0.80, 0.62, 0.16, 0.54, 0.24],
      [-2.00, 1.06, 0.68, 0.16, 0.58, 0.36],
      [0.80, 1.18, 0.72, 0.14, 0.60, 0.34],
      [3.20, 1.12, 0.68, 0.12, 0.56, 0.26],
      [5.35, 0.96, 0.58, 0.10, 0.48, 0.18],
      [6.45, 0.86, 0.50, 0.08, 0.42, 0.12],
    ];
    addUnifiedFuselage(model, faStations, bodyMat, 30);

    // Bubble canopy with subtle bow frame
    const canopy = makeFramedCanopy(0.52, 0.54, 2.35, glassMat, darkTrim, [-0.42, 0.46]);
    canopy.position.set(0, 0.92, -3.25);
    model.add(canopy);

    // Signature rounded D-section side intakes + forward Leading-Edge Extensions (LEX)
    for (const side of [-1, 1]) {
      const lex = new THREE.Mesh(makeWingGeo(4.6, 1.6, 0.95, 2.1, 0.08, side as 1 | -1), wingMat);
      lex.position.set(side * 0.68, 0.18, -2.55);
      lex.castShadow = true;
      model.add(lex);

      const intakeBox = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 3.8, 12), wingMat);
      intakeBox.rotation.x = Math.PI / 2;
      intakeBox.scale.set(0.85, 1, 1.05);
      intakeBox.position.set(side * 1.02, -0.06, -1.05);
      intakeBox.castShadow = true;
      model.add(intakeBox);

      const hole = new THREE.Mesh(
        new THREE.CircleGeometry(0.36, 12),
        new THREE.MeshBasicMaterial({ color: 0x05080e }),
      );
      hole.rotation.y = side > 0 ? 0.06 : -0.06;
      hole.position.set(side * 1.02, -0.06, -2.98);
      model.add(hole);
    }

    // Main swept naval wings + wingtip Sidewinder rails
    const wingR = new THREE.Mesh(makeWingGeo(3.55, 1.25, 5.95, 1.35, 0.14, 1), wingMat);
    wingR.position.set(0, 0.04, 0.35);
    wingR.castShadow = true;
    wingR.receiveShadow = true;
    model.add(wingR);
    const wingL = new THREE.Mesh(makeWingGeo(3.55, 1.25, 5.95, 1.35, 0.14, -1), wingMat);
    wingL.position.set(0, 0.04, 0.35);
    wingL.castShadow = true;
    wingL.receiveShadow = true;
    model.add(wingL);

    const missileMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.32, metalness: 0.25 });
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 2.25), darkTrim);
      rail.position.set(side * 5.98, 0.04, 1.35);
      model.add(rail);
      const tipMsl = makeDetailedMissile(2.75, 0.08, missileMat, darkTrim);
      tipMsl.position.set(side * 6.10, 0.04, 1.38);
      model.add(tipMsl);

      model.add(makeAnchoredPylon(side * 3.15, 0.02, -0.34, -0.05, 1.55, 0.10, 1.40, 0.11, wingMat));
      const underMsl = makeDetailedMissile(2.95, 0.09, missileMat, darkTrim);
      underMsl.position.set(side * 3.15, -0.40, 0.72);
      model.add(underMsl);
    }

    // Centerline drop tank
    model.add(makeAnchoredPylon(0, -0.38, -0.62, -0.3, 1.85, -0.1, 1.65, 0.13, wingMat));
    const cTank = makeDropTank(4.1, 0.25, wingMat);
    cTank.position.set(0, -0.74, 0.48);
    model.add(cTank);

    // All-moving horizontal stabilators & signature twin outward-canted tails
    const hR = new THREE.Mesh(makeWingGeo(1.85, 0.72, 2.85, 1.15, 0.10, 1), wingMat);
    hR.position.set(0, 0.06, 5.25);
    hR.castShadow = true;
    model.add(hR);
    const hL = new THREE.Mesh(makeWingGeo(1.85, 0.72, 2.85, 1.15, 0.10, -1), wingMat);
    hL.position.set(0, 0.06, 5.25);
    hL.castShadow = true;
    model.add(hL);

    const tailL = makeSweptTailWithRudder(2.9, 1.0, 2.85, 2.05, 0.12, 0.24, wingMat, darkTrim);
    tailL.group.position.set(-0.96, 0.56, 3.65);
    tailL.group.rotation.z = 0.34;
    model.add(tailL.group);
    const tailR = makeSweptTailWithRudder(2.9, 1.0, 2.85, 2.05, 0.12, 0.24, wingMat, darkTrim);
    tailR.group.position.set(0.96, 0.56, 3.65);
    tailR.group.rotation.z = -0.34;
    model.add(tailR.group);

    // Twin closely spaced F404 exhausts + blue afterburners
    for (const side of [-1, 1]) {
      const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.50, 1.25, 20), nozzleMat);
      noz.rotation.x = Math.PI / 2;
      noz.position.set(side * 0.44, 0.08, 6.62);
      model.add(noz);
      controls.nozzles.push(noz);

      const ab = makeAfterburnerFlame(0.38, 5.0, spec.afterburnerColor);
      ab.mesh.position.set(side * 0.44, 0.08, 7.22);
      model.add(ab.mesh);
      controls.afterburners.push(ab.mesh);
      controls.afterburnerLights.push(ab.light);
    }

    // Animated surfaces, flaps & dorsal spine speedbrake
    const lAil = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.06, 0.34), wingMat);
    lAil.position.set(-4.15, 0.04, 1.62);
    const rAil = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.06, 0.34), wingMat);
    rAil.position.set(4.15, 0.04, 1.62);
    const lFlap = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.06, 0.38), wingMat);
    lFlap.position.set(-2.05, 0.04, 1.72);
    const rFlap = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.06, 0.38), wingMat);
    rFlap.position.set(2.05, 0.04, 1.72);
    const lElev = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.06, 0.42), wingMat);
    lElev.position.set(-1.6, 0.06, 6.25);
    const rElev = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.06, 0.42), wingMat);
    rElev.position.set(1.6, 0.06, 6.25);
    const dorsalBrake = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.07, 1.45), darkTrim);
    dorsalBrake.position.set(0, 0.72, 3.85);
    model.add(lAil, rAil, lFlap, rFlap, lElev, rElev, dorsalBrake);
    controls.spoilers.push(dorsalBrake);

    // Carrier arresting tailhook
    const tailhook = new THREE.Group();
    tailhook.position.set(0, -0.34, 5.25);
    const hookBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.95, 10), darkTrim);
    hookBeam.rotation.x = Math.PI / 2;
    hookBeam.position.set(0, 0, 0.95);
    const hookTip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.16), new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.42, metalness: 0.45 }));
    hookTip.position.set(0, -0.04, 1.92);
    tailhook.add(hookBeam, hookTip);
    model.add(tailhook);
    controls.tailhook = tailhook;

    // Naval landing gear flush to wheelContactY = -1.86
    const noseGear = makeWheelAssembly(0.98, 0.24, 0.18, strutMat, tireMat, hubMat);
    noseGear.position.set(0, -0.64, -4.15);
    const mainL = makeWheelAssembly(1.12, 0.34, 0.24, strutMat, tireMat, hubMat);
    mainL.position.set(-1.85, -0.40, 0.95);
    const mainR = makeWheelAssembly(1.12, 0.34, 0.24, strutMat, tireMat, hubMat);
    mainR.position.set(1.85, -0.40, 0.95);
    const doorL = makeGearDoor(0.68, 1.35, wingMat, -1);
    doorL.position.set(-1.52, -0.48, 0.95);
    const doorR = makeGearDoor(0.68, 1.35, wingMat, 1);
    doorR.position.set(1.52, -0.48, 0.95);
    model.add(noseGear, mainL, mainR, doorL, doorR);
    controls.gearGroups.push(noseGear, mainL, mainR);
    controls.gearDoors.push(doorL, doorR);

    controls.leftAileron = lAil;
    controls.rightAileron = rAil;
    controls.leftFlap = lFlap;
    controls.rightFlap = rFlap;
    controls.leftElevator = lElev;
    controls.rightElevator = rElev;
    controls.rudder = tailL.rudder;
    controls.rudder2 = tailR.rudder;
    controls.navStrobes = addNavLights(
      model,
      new THREE.Vector3(-6.10, 0.04, 1.85),
      new THREE.Vector3(6.10, 0.04, 1.85),
      new THREE.Vector3(0, 2.75, 5.45),
    );
    wingtipLocal = [new THREE.Vector3(-6.05, 0.04, 2.0), new THREE.Vector3(6.05, 0.04, 2.0)];
    muzzleLocal = [new THREE.Vector3(0, 0.28, -6.2)];
    missileLocal = [new THREE.Vector3(-3.15, -0.40, 0.1), new THREE.Vector3(3.15, -0.40, 0.1)];
  } else if (id === 'a10') {
    const skin = createA10Skin(anisotropy);
    textureSets.push(skin);
    const bodyMat = new THREE.MeshStandardMaterial({
      map: skin.map,
      bumpMap: skin.bumpMap,
      bumpScale: 0.022,
      roughnessMap: skin.roughnessMap,
      roughness: 0.72,
      metalness: 0.20,
    });
    const wingMat = new THREE.MeshStandardMaterial({ color: 0x5c6670, roughness: 0.74, metalness: 0.18 });
    const darkTrim = new THREE.MeshStandardMaterial({ color: 0x1f252c, roughness: 0.56, metalness: 0.52 });
    const glassMat = makeGlassMaterial(0xbae6fd, 0.42);

    // Armored straight rugged fuselage
    const a10Stations: FuselageStation[] = [
      [-7.95, 0.14, 0.14, -0.04, 0.12, 0.0],
      [-7.20, 0.48, 0.44, 0.0, 0.40, 0.02],
      [-5.60, 0.76, 0.68, 0.08, 0.56, 0.08],
      [-3.50, 0.90, 0.80, 0.14, 0.66, 0.14],
      [-0.80, 0.96, 0.82, 0.12, 0.68, 0.16],
      [2.40, 0.90, 0.74, 0.10, 0.62, 0.12],
      [5.40, 0.68, 0.56, 0.08, 0.48, 0.08],
      [7.40, 0.36, 0.32, 0.06, 0.28, 0.04],
    ];
    addUnifiedFuselage(model, a10Stations, bodyMat, 26);

    // Signature GAU-8/A Avenger 30mm rotary cannon barrel emerging from chin nose
    const gauGroup = new THREE.Group();
    gauGroup.position.set(-0.08, -0.26, -8.15);
    const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 1.35, 12), darkTrim);
    shroud.rotation.x = Math.PI / 2;
    shroud.position.z = 0.55;
    gauGroup.add(shroud);
    for (let b = 0; b < 7; b++) {
      const ang = (b / 7) * Math.PI * 2;
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.55, 6), nozzleMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(Math.cos(ang) * 0.09, Math.sin(ang) * 0.09, 0.22);
      gauGroup.add(barrel);
    }
    model.add(gauGroup);

    // High-visibility armored tub bubble canopy
    const canopy = makeFramedCanopy(0.56, 0.56, 2.25, glassMat, darkTrim, [-0.46, 0.42]);
    canopy.position.set(0, 0.98, -3.25);
    model.add(canopy);

    // Wide straight thick high-lift wing (low-speed loiter & heavy payload!)
    const wingR = new THREE.Mesh(makeWingGeo(3.25, 2.15, 8.75, 0.28, 0.26, 1), wingMat);
    wingR.position.set(0, -0.34, 0.15);
    wingR.castShadow = true;
    wingR.receiveShadow = true;
    model.add(wingR);
    const wingL = new THREE.Mesh(makeWingGeo(3.25, 2.15, 8.75, 0.28, 0.26, -1), wingMat);
    wingL.position.set(0, -0.34, 0.15);
    wingL.castShadow = true;
    wingL.receiveShadow = true;
    model.add(wingL);

    // Main gear fairings bulging smoothly under mid-wings
    for (const side of [-1, 1]) {
      const fairing = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.26, 2.4, 12), wingMat);
      fairing.rotation.x = Math.PI / 2;
      fairing.position.set(side * 2.65, -0.52, -0.18);
      fairing.castShadow = true;
      model.add(fairing);
    }

    // Twin high-mounted rear fuselage TF34 turbofan pods with spinning visible fans
    const fanBladeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.7 });
    for (const side of [-1, 1]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.22, 1.45), wingMat);
      pylon.position.set(side * 1.15, 0.62, 3.05);
      pylon.rotation.z = side * 0.24;
      model.add(pylon);

      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.62, 3.65, 20), bodyMat);
      pod.rotation.x = Math.PI / 2;
      pod.position.set(side * 1.82, 0.88, 3.10);
      pod.castShadow = true;
      model.add(pod);

      const lip = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.08, 10, 20), nozzleMat);
      lip.position.set(side * 1.82, 0.88, 1.28);
      model.add(lip);

      const fan = new THREE.Group();
      fan.position.set(side * 1.82, 0.88, 1.42);
      const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.42, 12), hubMat);
      spinner.rotation.x = -Math.PI / 2;
      fan.add(spinner);
      for (let b = 0; b < 10; b++) {
        const bl = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.56, 0.03), fanBladeMat);
        const ang = (b / 10) * Math.PI * 2;
        bl.position.set(Math.cos(ang) * 0.30, Math.sin(ang) * 0.30, 0);
        bl.rotation.z = ang + Math.PI / 2;
        fan.add(bl);
      }
      model.add(fan);
      controls.fans.push(fan);

      const exNoz = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.54, 0.95, 16), nozzleMat);
      exNoz.rotation.x = Math.PI / 2;
      exNoz.position.set(side * 1.82, 0.88, 4.95);
      model.add(exNoz);
    }

    // Twin vertical H-tail fins mounted at tips of wide horizontal tailplane
    const hR = new THREE.Mesh(makeWingGeo(1.75, 1.35, 3.25, 0.05, 0.14, 1), wingMat);
    hR.position.set(0, 0.18, 6.25);
    hR.castShadow = true;
    model.add(hR);
    const hL = new THREE.Mesh(makeWingGeo(1.75, 1.35, 3.25, 0.05, 0.14, -1), wingMat);
    hL.position.set(0, 0.18, 6.25);
    hL.castShadow = true;
    model.add(hL);

    const finL = makeSweptTailWithRudder(1.75, 1.25, 2.55, 0.25, 0.14, 0.26, wingMat, darkTrim);
    finL.group.position.set(-3.18, -0.35, 6.05);
    model.add(finL.group);
    const finR = makeSweptTailWithRudder(1.75, 1.25, 2.55, 0.25, 0.14, 0.26, wingMat, darkTrim);
    finR.group.position.set(3.18, -0.35, 6.05);
    model.add(finR.group);

    // Underwing weapons pylons & Maverick missiles
    const missileMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.42, metalness: 0.2 });
    for (const side of [-1, 1]) {
      model.add(makeAnchoredPylon(side * 4.55, -0.34, -0.82, -0.25, 1.55, -0.15, 1.40, 0.12, wingMat));
      const mav = makeDetailedMissile(2.75, 0.14, missileMat, darkTrim);
      mav.position.set(side * 4.55, -0.90, 0.62);
      model.add(mav);

      model.add(makeAnchoredPylon(side * 6.35, -0.34, -0.76, -0.2, 1.45, -0.1, 1.32, 0.10, wingMat));
      const sw = makeDetailedMissile(2.55, 0.09, missileMat, darkTrim);
      sw.position.set(side * 6.35, -0.82, 0.58);
      model.add(sw);
    }

    // Animated surfaces & flaps
    const lAil = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 0.48), wingMat);
    lAil.position.set(-6.9, -0.32, 1.48);
    const rAil = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 0.48), wingMat);
    rAil.position.set(6.9, -0.32, 1.48);
    const lFlap = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.08, 0.52), wingMat);
    lFlap.position.set(-3.8, -0.32, 1.55);
    const rFlap = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.08, 0.52), wingMat);
    rFlap.position.set(3.8, -0.32, 1.55);
    const lElev = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 0.42), wingMat);
    lElev.position.set(-1.6, 0.18, 7.15);
    const rElev = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 0.42), wingMat);
    rElev.position.set(1.6, 0.18, 7.15);
    model.add(lAil, rAil, lFlap, rFlap, lElev, rElev);

    // Split deceleron airbrakes on outer trailing wing edge
    const lSp = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.46), darkTrim);
    lSp.position.set(-5.2, -0.22, 1.52);
    const rSp = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.46), darkTrim);
    rSp.position.set(5.2, -0.22, 1.52);
    model.add(lSp, rSp);
    controls.spoilers.push(lSp, rSp);

    // Heavy rugged tricycle gear flush to wheelContactY = -1.88
    const noseGear = makeWheelAssembly(0.94, 0.26, 0.18, strutMat, tireMat, hubMat);
    noseGear.position.set(0.22, -0.68, -4.1);
    const mainL = makeWheelAssembly(1.10, 0.38, 0.28, strutMat, tireMat, hubMat);
    mainL.position.set(-2.65, -0.40, 0.72);
    const mainR = makeWheelAssembly(1.10, 0.38, 0.28, strutMat, tireMat, hubMat);
    mainR.position.set(2.65, -0.40, 0.72);
    model.add(noseGear, mainL, mainR);
    controls.gearGroups.push(noseGear, mainL, mainR);

    controls.leftAileron = lAil;
    controls.rightAileron = rAil;
    controls.leftFlap = lFlap;
    controls.rightFlap = rFlap;
    controls.leftElevator = lElev;
    controls.rightElevator = rElev;
    controls.rudder = finL.rudder;
    controls.rudder2 = finR.rudder;
    controls.navStrobes = addNavLights(
      model,
      new THREE.Vector3(-8.75, -0.28, 0.85),
      new THREE.Vector3(8.75, -0.28, 0.85),
      new THREE.Vector3(0, 0.65, 7.35),
    );
    wingtipLocal = [new THREE.Vector3(-8.7, -0.28, 1.1), new THREE.Vector3(8.7, -0.28, 1.1)];
    muzzleLocal = [new THREE.Vector3(-0.08, -0.26, -8.5)];
    missileLocal = [new THREE.Vector3(-4.55, -0.90, -0.2), new THREE.Vector3(4.55, -0.90, -0.2)];
  } else if (id === 'typhoon') {
    const skin = createTyphoonSkin(anisotropy);
    textureSets.push(skin);
    const bodyMat = new THREE.MeshStandardMaterial({
      map: skin.map,
      bumpMap: skin.bumpMap,
      bumpScale: 0.016,
      roughnessMap: skin.roughnessMap,
      roughness: 0.46,
      metalness: 0.34,
    });
    const wingMat = new THREE.MeshStandardMaterial({ color: 0x9aa6b3, roughness: 0.48, metalness: 0.30 });
    const darkTrim = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.55 });
    const glassMat = makeGlassMaterial(0x7dd3fc, 0.48);

    // Sleek European delta-canard fuselage
    const efStations: FuselageStation[] = [
      [-8.35, 0.025, 0.025, -0.02, 0.025, 0.0],
      [-7.40, 0.30, 0.27, 0.04, 0.25, 0.02],
      [-6.00, 0.54, 0.44, 0.12, 0.42, 0.08],
      [-4.10, 0.72, 0.56, 0.16, 0.52, 0.14],
      [-1.80, 0.90, 0.66, 0.16, 0.58, 0.20],
      [1.00, 1.02, 0.70, 0.14, 0.60, 0.22],
      [3.60, 0.98, 0.66, 0.12, 0.56, 0.18],
      [5.40, 0.88, 0.56, 0.10, 0.46, 0.12],
      [6.20, 0.78, 0.48, 0.08, 0.40, 0.08],
    ];
    addUnifiedFuselage(model, efStations, bodyMat, 30);

    // Clean bubble canopy
    const canopy = makeFramedCanopy(0.48, 0.52, 2.25, glassMat, darkTrim, [-0.36, 0.48]);
    canopy.position.set(0, 0.86, -3.15);
    model.add(canopy);

    // Signature divided ventral chin intake with center splitter & dark duct depth
    const chinIntake = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.54, 4.15), wingMat);
    chinIntake.position.set(0, -0.58, -1.65);
    chinIntake.castShadow = true;
    model.add(chinIntake);
    const intakeDivider = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.52, 0.85), darkTrim);
    intakeDivider.position.set(0, -0.58, -3.45);
    model.add(intakeDivider);
    const intakeHole = new THREE.Mesh(
      new THREE.BoxGeometry(1.04, 0.40, 0.24),
      new THREE.MeshBasicMaterial({ color: 0x05080f }),
    );
    intakeHole.position.set(0, -0.58, -3.65);
    model.add(intakeHole);

    // Forward animated delta canards synced with pitch!
    const lCanard = new THREE.Mesh(makeWingGeo(1.15, 0.36, 1.35, 0.52, 0.07, -1), wingMat);
    lCanard.position.set(-0.56, 0.22, -4.65);
    lCanard.castShadow = true;
    const rCanard = new THREE.Mesh(makeWingGeo(1.15, 0.36, 1.35, 0.52, 0.07, 1), wingMat);
    rCanard.position.set(0.56, 0.22, -4.65);
    rCanard.castShadow = true;
    model.add(lCanard, rCanard);
    controls.leftCanard = lCanard;
    controls.rightCanard = rCanard;

    // Broad cropped delta main wings
    const wingR = new THREE.Mesh(makeWingGeo(5.15, 1.45, 5.45, 3.65, 0.14, 1), wingMat);
    wingR.position.set(0, -0.10, 0.65);
    wingR.castShadow = true;
    wingR.receiveShadow = true;
    model.add(wingR);
    const wingL = new THREE.Mesh(makeWingGeo(5.15, 1.45, 5.45, 3.65, 0.14, -1), wingMat);
    wingL.position.set(0, -0.10, 0.65);
    wingL.castShadow = true;
    wingL.receiveShadow = true;
    model.add(wingL);

    // Tall single swept vertical tail fin with integrated rudder
    const tailAssy = makeSweptTailWithRudder(3.45, 1.15, 3.35, 2.35, 0.14, 0.28, wingMat, darkTrim);
    tailAssy.group.position.set(0, 0.64, 3.25);
    model.add(tailAssy.group);

    // Wingtip EW pods + anchored underwing Meteor/IRIS-T missiles
    const missileMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.32, metalness: 0.25 });
    for (const side of [-1, 1]) {
      const ewPod = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.85, 10), darkTrim);
      ewPod.rotation.x = Math.PI / 2;
      ewPod.position.set(side * 5.48, -0.10, 2.65);
      model.add(ewPod);

      model.add(makeAnchoredPylon(side * 2.85, -0.12, -0.46, 0.35, 1.75, 0.50, 1.55, 0.11, wingMat));
      const msl = makeDetailedMissile(3.05, 0.095, missileMat, darkTrim);
      msl.position.set(side * 2.85, -0.52, 1.18);
      model.add(msl);
    }

    // Twin EJ200 nozzles + blue-amber afterburners
    for (const side of [-1, 1]) {
      const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.48, 1.25, 20), nozzleMat);
      noz.rotation.x = Math.PI / 2;
      noz.position.set(side * 0.41, 0.08, 6.45);
      model.add(noz);
      controls.nozzles.push(noz);

      const ab = makeAfterburnerFlame(0.36, 5.4, spec.afterburnerColor);
      ab.mesh.position.set(side * 0.41, 0.08, 7.05);
      model.add(ab.mesh);
      controls.afterburners.push(ab.mesh);
      controls.afterburnerLights.push(ab.light);
    }

    // Delta trailing-edge flaperons + dorsal speedbrake
    const lAil = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.06, 0.38), wingMat);
    lAil.position.set(-3.8, -0.10, 2.78);
    const rAil = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.06, 0.38), wingMat);
    rAil.position.set(3.8, -0.10, 2.78);
    const lFlap = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.06, 0.42), wingMat);
    lFlap.position.set(-1.95, -0.10, 2.85);
    const rFlap = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.06, 0.42), wingMat);
    rFlap.position.set(1.95, -0.10, 2.85);
    const dorsalBrake = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.07, 1.5), darkTrim);
    dorsalBrake.position.set(0, 0.72, 0.55);
    model.add(lAil, rAil, lFlap, rFlap, dorsalBrake);
    controls.spoilers.push(dorsalBrake);

    // Tricycle gear flush to wheelContactY = -1.82
    const noseGear = makeWheelAssembly(0.92, 0.22, 0.16, strutMat, tireMat, hubMat);
    noseGear.position.set(0, -0.68, -4.15);
    const mainL = makeWheelAssembly(1.12, 0.32, 0.22, strutMat, tireMat, hubMat);
    mainL.position.set(-1.65, -0.38, 1.35);
    const mainR = makeWheelAssembly(1.12, 0.32, 0.22, strutMat, tireMat, hubMat);
    mainR.position.set(1.65, -0.38, 1.35);
    model.add(noseGear, mainL, mainR);
    controls.gearGroups.push(noseGear, mainL, mainR);

    controls.leftAileron = lAil;
    controls.rightAileron = rAil;
    controls.leftFlap = lFlap;
    controls.rightFlap = rFlap;
    controls.rudder = tailAssy.rudder;
    controls.navStrobes = addNavLights(
      model,
      new THREE.Vector3(-5.48, -0.10, 2.85),
      new THREE.Vector3(5.48, -0.10, 2.85),
      new THREE.Vector3(0, 3.85, 5.95),
    );
    wingtipLocal = [new THREE.Vector3(-5.45, -0.10, 3.0), new THREE.Vector3(5.45, -0.10, 3.0)];
    muzzleLocal = [new THREE.Vector3(0.75, -0.15, -3.2)];
    missileLocal = [new THREE.Vector3(-2.85, -0.52, 0.4), new THREE.Vector3(2.85, -0.52, 0.4)];
  } else if (id === 'b777') {
    const skin = createB777Skin(anisotropy);
    textureSets.push(skin);
    const bodyMat = new THREE.MeshPhysicalMaterial({
      map: skin.map,
      bumpMap: skin.bumpMap,
      bumpScale: 0.015,
      roughnessMap: skin.roughnessMap,
      roughness: 0.28,
      metalness: 0.14,
      clearcoat: 0.72,
      clearcoatRoughness: 0.16,
    });
    const wingMat = new THREE.MeshPhysicalMaterial({ color: 0xe6eaf0, roughness: 0.34, metalness: 0.20, clearcoat: 0.45 });
    const blueTailMat = new THREE.MeshPhysicalMaterial({ color: 0x0f2f6a, roughness: 0.30, metalness: 0.20, clearcoat: 0.65 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xd4a11e, roughness: 0.35, metalness: 0.7 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.7 });
    const glassMat = makeGlassMaterial(0x93c5fd, 0.46);

    // Wide long continuous Boeing 777-300ER fuselage (48m long)
    const b77Stations: FuselageStation[] = [
      [-23.8, 0.10, 0.10, -0.25, 0.08, 0.0],
      [-22.4, 1.15, 1.05, -0.12, 0.90, 0.02],
      [-19.8, 2.28, 2.15, 0.05, 1.90, 0.06],
      [-16.2, 2.95, 2.85, 0.10, 2.65, 0.06],
      [-8.0, 3.05, 3.02, 0.10, 2.85, 0.04],
      [6.0, 3.05, 3.02, 0.10, 2.85, 0.04],
      [14.5, 2.65, 2.55, 0.35, 2.20, 0.06],
      [20.2, 1.45, 1.38, 0.85, 1.05, 0.08],
      [23.8, 0.35, 0.32, 1.25, 0.26, 0.04],
    ];
    addUnifiedFuselage(model, b77Stations, bodyMat, 36);

    // Flush cockpit windshield brow
    const windGlass = makeFramedCanopy(1.62, 0.85, 2.6, glassMat, darkMetal, [-0.5, 0.3]);
    windGlass.position.set(0, 2.02, -20.2);
    model.add(windGlass);

    // Swept wings + seamless raked wingtips
    const wingR = new THREE.Mesh(makeWingGeo(9.2, 2.55, 18.8, 10.6, 0.42, 1), wingMat);
    wingR.position.set(0, -0.62, -1.5);
    wingR.castShadow = true;
    wingR.receiveShadow = true;
    model.add(wingR);
    const wingL = new THREE.Mesh(makeWingGeo(9.2, 2.55, 18.8, 10.6, 0.42, -1), wingMat);
    wingL.position.set(0, -0.62, -1.5);
    wingL.castShadow = true;
    wingL.receiveShadow = true;
    model.add(wingL);

    for (const side of [-1, 1]) {
      const raked = new THREE.Mesh(makeWingGeo(2.55, 1.05, 3.4, 2.9, 0.24, side as 1 | -1), wingMat);
      raked.position.set(side * 18.7, -0.62, 9.05);
      raked.castShadow = true;
      model.add(raked);
    }

    // Two massive GE90 subwing turbofans with visible animated spinning fan blades
    const fanBladeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.36, metalness: 0.72 });
    for (const side of [-1, 1]) {
      model.add(makeAnchoredPylon(side * 7.6, -0.58, -1.35, -3.5, 4.6, -2.5, 3.8, 0.42, wingMat));
      const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(1.78, 1.66, 5.4, 28), bodyMat);
      nacelle.rotation.x = Math.PI / 2;
      nacelle.position.set(side * 7.6, -1.92, -3.85);
      nacelle.castShadow = true;
      model.add(nacelle);

      const chromeLip = new THREE.Mesh(new THREE.TorusGeometry(1.74, 0.16, 12, 28), strutMat);
      chromeLip.position.set(side * 7.6, -1.92, -6.55);
      model.add(chromeLip);

      const exCone = new THREE.Mesh(new THREE.ConeGeometry(0.92, 2.8, 18), nozzleMat);
      exCone.rotation.x = Math.PI / 2;
      exCone.position.set(side * 7.6, -1.92, -0.4);
      model.add(exCone);

      const fan = new THREE.Group();
      fan.position.set(side * 7.6, -1.92, -6.15);
      const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.1, 14), hubMat);
      spinner.rotation.x = -Math.PI / 2;
      fan.add(spinner);
      for (let b = 0; b < 14; b++) {
        const bl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.48, 0.05), fanBladeMat);
        const ang = (b / 14) * Math.PI * 2;
        bl.position.set(Math.cos(ang) * 0.80, Math.sin(ang) * 0.80, 0);
        bl.rotation.z = ang + Math.PI / 2;
        fan.add(bl);
      }
      model.add(fan);
      controls.fans.push(fan);
    }

    // Swept horizontal stabilizers & tall royal-blue vertical fin with gold trim
    const hR = new THREE.Mesh(makeWingGeo(4.8, 1.7, 8.2, 4.1, 0.24, 1), wingMat);
    hR.position.set(0, 1.25, 18.8);
    hR.castShadow = true;
    model.add(hR);
    const hL = new THREE.Mesh(makeWingGeo(4.8, 1.7, 8.2, 4.1, 0.24, -1), wingMat);
    hL.position.set(0, 1.25, 18.8);
    hL.castShadow = true;
    model.add(hL);

    const tailAssy = makeSweptTailWithRudder(7.2, 2.2, 8.8, 5.2, 0.36, 0.26, blueTailMat, goldMat);
    tailAssy.group.position.set(0, 2.15, 16.0);
    model.add(tailAssy.group);

    // Animated surfaces & upper-wing spoilers
    const lAil = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.14, 0.72), wingMat);
    lAil.position.set(-14.2, -0.58, 6.2);
    const rAil = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.14, 0.72), wingMat);
    rAil.position.set(14.2, -0.58, 6.2);
    const lFlap = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.16, 0.92), wingMat);
    lFlap.position.set(-6.4, -0.62, 3.2);
    const rFlap = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.16, 0.92), wingMat);
    rFlap.position.set(6.4, -0.62, 3.2);
    const lElev = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.14, 0.78), wingMat);
    lElev.position.set(-4.2, 1.25, 22.8);
    const rElev = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.14, 0.78), wingMat);
    rElev.position.set(4.2, 1.25, 22.8);
    const lSp = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.10, 0.75), darkMetal);
    lSp.position.set(-6.2, -0.32, 2.2);
    const rSp = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.10, 0.75), darkMetal);
    rSp.position.set(6.2, -0.32, 2.2);
    model.add(lAil, rAil, lFlap, rFlap, lElev, rElev, lSp, rSp);
    controls.spoilers.push(lSp, rSp);

    // Nose gear + signature 3-axle (6-wheel bogie) main landing gear flush to wheelContactY = -3.72
    const noseGear = makeWheelAssembly(1.88, 0.44, 0.34, strutMat, tireMat, hubMat);
    noseGear.position.set(0, -1.40, -19.2);
    model.add(noseGear);
    controls.gearGroups.push(noseGear);

    const makeBogie = (sx: number) => {
      const g = new THREE.Group();
      g.position.set(sx, -1.44, 1.2);
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.16, 1.76, 12), strutMat);
      strut.position.y = -0.88;
      strut.castShadow = true;
      g.add(strut);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 3.1), strutMat);
      beam.position.y = -1.76;
      g.add(beam);
      for (const az of [-1.25, 0, 1.25]) {
        for (const wx of [-0.46, 0.46]) {
          const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.32, 18), tireMat);
          tire.rotation.z = Math.PI / 2;
          tire.position.set(wx, -1.76, az);
          tire.castShadow = true;
          g.add(tire);
        }
      }
      return g;
    };
    const mainL = makeBogie(-4.35);
    const mainR = makeBogie(4.35);
    model.add(mainL, mainR);
    controls.gearGroups.push(mainL, mainR);

    controls.leftAileron = lAil;
    controls.rightAileron = rAil;
    controls.leftFlap = lFlap;
    controls.rightFlap = rFlap;
    controls.leftElevator = lElev;
    controls.rightElevator = rElev;
    controls.rudder = tailAssy.rudder;
    controls.navStrobes = addNavLights(
      model,
      new THREE.Vector3(-22.0, -0.58, 11.4),
      new THREE.Vector3(22.0, -0.58, 11.4),
      new THREE.Vector3(0, 10.6, 23.4),
    );
    wingtipLocal = [new THREE.Vector3(-21.8, -0.58, 11.6), new THREE.Vector3(21.8, -0.58, 11.6)];
  } else if (id === 'c130') {
    const skin = createC130Skin(anisotropy);
    textureSets.push(skin);
    const bodyMat = new THREE.MeshStandardMaterial({
      map: skin.map,
      bumpMap: skin.bumpMap,
      bumpScale: 0.022,
      roughnessMap: skin.roughnessMap,
      roughness: 0.78,
      metalness: 0.14,
    });
    const wingMat = new THREE.MeshStandardMaterial({ color: 0x4f5a4c, roughness: 0.80, metalness: 0.14 });
    const darkTrim = new THREE.MeshStandardMaterial({ color: 0x1e2420, roughness: 0.65, metalness: 0.4 });
    const glassMat = makeGlassMaterial(0x93c5fd, 0.42);

    // Robust Hercules fuselage with rising rear cargo ramp transition
    const c130Stations: FuselageStation[] = [
      [-14.6, 0.18, 0.18, -0.18, 0.15, 0.0],
      [-13.4, 1.15, 1.05, -0.05, 0.92, 0.0],
      [-11.2, 1.85, 1.65, 0.12, 1.45, 0.0],
      [-7.2, 2.15, 1.98, 0.18, 1.75, 0.0],
      [4.5, 2.15, 1.98, 0.18, 1.75, 0.0],
      [9.5, 1.75, 1.45, 0.88, 1.18, 0.0], // rear cargo ramp upsweep
      [13.4, 0.85, 0.72, 1.55, 0.56, 0.0],
      [15.2, 0.25, 0.25, 1.85, 0.22, 0.0],
    ];
    addUnifiedFuselage(model, c130Stations, bodyMat, 28);

    // Lower side landing-gear sponson fairings anchored snugly to belly flanks
    for (const side of [-1, 1]) {
      const sponson = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.32, 6.2), wingMat);
      sponson.position.set(side * 2.15, -1.12, 0.45);
      sponson.castShadow = true;
      model.add(sponson);
    }

    // Wraparound cockpit windshield
    const cockpitGlass = makeFramedCanopy(1.38, 0.78, 2.25, glassMat, darkTrim, [-0.3, 0.35]);
    cockpitGlass.position.set(0, 1.65, -11.4);
    model.add(cockpitGlass);

    // High straight tactical STOL wing (39.2m span)
    const wingR = new THREE.Mesh(makeWingGeo(4.8, 2.6, 19.6, 0.85, 0.38, 1), wingMat);
    wingR.position.set(0, 1.92, -1.1);
    wingR.castShadow = true;
    wingR.receiveShadow = true;
    model.add(wingR);
    const wingL = new THREE.Mesh(makeWingGeo(4.8, 2.6, 19.6, 0.85, 0.38, -1), wingMat);
    wingL.position.set(0, 1.92, -1.1);
    wingL.castShadow = true;
    wingL.receiveShadow = true;
    model.add(wingL);

    // 4 Allison T56 turboprop nacelles with 4-blade propellers + spinning blur discs!
    const extraProps: THREE.Object3D[] = [];
    const extraDiscs: THREE.Mesh[] = [];
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x161b18, roughness: 0.45, metalness: 0.65 });
    for (const px of [-10.8, -5.6, 5.6, 10.8]) {
      const nac = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.50, 4.4, 16), bodyMat);
      nac.rotation.x = Math.PI / 2;
      nac.position.set(px, 1.65, -1.55);
      nac.castShadow = true;
      model.add(nac);

      const prop = new THREE.Group();
      prop.position.set(px, 1.65, -3.82);
      const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.78, 12), darkTrim);
      spinner.rotation.x = -Math.PI / 2;
      prop.add(spinner);
      for (let b = 0; b < 4; b++) {
        const bl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.6, 0.05), bladeMat);
        bl.rotation.z = (b / 4) * Math.PI * 2;
        prop.add(bl);
      }
      model.add(prop);

      const disc = makePropBlurDisc(1.88);
      disc.position.set(px, 1.65, -3.86);
      model.add(disc);

      if (extraProps.length === 0) {
        controls.propeller = prop;
        controls.propDisc = disc;
      }
      extraProps.push(prop);
      extraDiscs.push(disc);
    }
    controls.extraPropellers = extraProps;
    controls.extraPropDiscs = extraDiscs;

    // Wide high-mounted horizontal tailplane + massive square-tipped Hercules vertical fin
    const hR = new THREE.Mesh(makeWingGeo(3.1, 1.8, 7.6, 0.35, 0.22, 1), wingMat);
    hR.position.set(0, 1.92, 13.8);
    hR.castShadow = true;
    model.add(hR);
    const hL = new THREE.Mesh(makeWingGeo(3.1, 1.8, 7.6, 0.35, 0.22, -1), wingMat);
    hL.position.set(0, 1.92, 13.8);
    hL.castShadow = true;
    model.add(hL);

    const tailAssy = makeSweptTailWithRudder(4.6, 2.6, 6.9, 1.4, 0.28, 0.28, wingMat, darkTrim);
    tailAssy.group.position.set(0, 2.08, 12.6);
    model.add(tailAssy.group);

    // Animated surfaces & large STOL flaps
    const lAil = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.14, 0.65), wingMat);
    lAil.position.set(-16.2, 1.92, 1.65);
    const rAil = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.14, 0.65), wingMat);
    rAil.position.set(16.2, 1.92, 1.65);
    const lFlap = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.16, 0.92), wingMat);
    lFlap.position.set(-8.2, 1.92, 1.72);
    const rFlap = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.16, 0.92), wingMat);
    rFlap.position.set(8.2, 1.92, 1.72);
    const lElev = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.14, 0.68), wingMat);
    lElev.position.set(-4.0, 1.92, 15.6);
    const rElev = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.14, 0.68), wingMat);
    rElev.position.set(4.0, 1.92, 15.6);
    model.add(lAil, rAil, lFlap, rFlap, lElev, rElev);

    // Heavy STOL landing gear flush to wheelContactY = -2.92
    const noseGear = makeWheelAssembly(1.36, 0.34, 0.26, strutMat, tireMat, hubMat);
    noseGear.position.set(0, -1.22, -10.8);
    const mainL = makeWheelAssembly(1.22, 0.46, 0.34, strutMat, tireMat, hubMat);
    mainL.position.set(-2.45, -1.24, 0.05);
    const mainR = makeWheelAssembly(1.22, 0.46, 0.34, strutMat, tireMat, hubMat);
    mainR.position.set(2.45, -1.24, 0.05);
    const mainL2 = makeWheelAssembly(1.22, 0.46, 0.34, strutMat, tireMat, hubMat);
    mainL2.position.set(-2.45, -1.24, 1.35);
    const mainR2 = makeWheelAssembly(1.22, 0.46, 0.34, strutMat, tireMat, hubMat);
    mainR2.position.set(2.45, -1.24, 1.35);
    model.add(noseGear, mainL, mainR, mainL2, mainR2);
    controls.gearGroups.push(noseGear, mainL, mainR, mainL2, mainR2);

    controls.leftAileron = lAil;
    controls.rightAileron = rAil;
    controls.leftFlap = lFlap;
    controls.rightFlap = rFlap;
    controls.leftElevator = lElev;
    controls.rightElevator = rElev;
    controls.rudder = tailAssy.rudder;
    controls.navStrobes = addNavLights(
      model,
      new THREE.Vector3(-19.5, 1.92, -0.2),
      new THREE.Vector3(19.5, 1.92, -0.2),
      new THREE.Vector3(0, 8.9, 15.2),
    );
    wingtipLocal = [new THREE.Vector3(-19.4, 1.92, 0.2), new THREE.Vector3(19.4, 1.92, 0.2)];
  } else if (id === 'f22') {
    const skin = createF22Skin(anisotropy);
    textureSets.push(skin);
    const bodyMat = new THREE.MeshPhysicalMaterial({
      map: skin.map,
      bumpMap: skin.bumpMap,
      bumpScale: 0.014,
      roughnessMap: skin.roughnessMap,
      roughness: 0.42,
      metalness: 0.56,
      clearcoat: 0.24,
      clearcoatRoughness: 0.38,
    });
    const wingMat = new THREE.MeshPhysicalMaterial({
      color: 0x67707d,
      roughness: 0.44,
      metalness: 0.52,
      clearcoat: 0.20,
      clearcoatRoughness: 0.40,
    });
    const ramDark = new THREE.MeshStandardMaterial({ color: 0x2e3540, roughness: 0.52, metalness: 0.62 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xb48a28, // signature golden stealth ITO canopy tint!
      roughness: 0.08,
      metalness: 0.55,
      transparent: true,
      opacity: 0.72,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    });

    // Faceted wide stealth Raptor fuselage with sharp blended side chines
    const f22Stations: FuselageStation[] = [
      [-9.55, 0.03, 0.025, 0.02, 0.025, 0.45],
      [-8.35, 0.44, 0.28, 0.04, 0.24, 0.62],
      [-6.55, 0.86, 0.48, 0.12, 0.38, 0.72],
      [-4.20, 1.24, 0.62, 0.16, 0.48, 0.78],
      [-1.50, 1.66, 0.72, 0.16, 0.54, 0.72],
      [1.40, 1.82, 0.74, 0.14, 0.56, 0.68],
      [4.20, 1.64, 0.66, 0.12, 0.50, 0.62],
      [6.25, 1.38, 0.56, 0.10, 0.42, 0.54],
    ];
    addUnifiedFuselage(model, f22Stations, bodyMat, 28);

    // Frameless golden-tinted stealth bubble canopy
    const canopy = makeFramedCanopy(0.56, 0.54, 2.55, glassMat, ramDark, []);
    canopy.position.set(0, 0.96, -3.75);
    model.add(canopy);

    // Trapezoidal stealth caret side intakes with dark recessed ducts
    for (const side of [-1, 1]) {
      const intakeShape = new THREE.Shape();
      intakeShape.moveTo(-0.36, 0.38);
      intakeShape.lineTo(0.32, 0.48);
      intakeShape.lineTo(0.28, -0.34);
      intakeShape.lineTo(-0.36, -0.38);
      intakeShape.closePath();
      const inGeo = new THREE.ExtrudeGeometry(intakeShape, { depth: 3.85, bevelEnabled: false });
      const intake = new THREE.Mesh(inGeo, wingMat);
      intake.position.set(side * 1.18, 0.0, -3.25);
      intake.castShadow = true;
      model.add(intake);

      const duct = new THREE.Mesh(
        new THREE.BoxGeometry(0.48, 0.62, 0.24),
        new THREE.MeshBasicMaterial({ color: 0x05080f }),
      );
      duct.position.set(side * 1.18, 0.04, -3.28);
      model.add(duct);
    }

    // Aligned stealth diamond wings (42° LE sweep, -17° TE forward sweep)
    const wingR = new THREE.Mesh(makeWingGeo(4.85, 1.35, 6.75, 3.05, 0.14, 1), wingMat);
    wingR.position.set(0, 0.04, 0.15);
    wingR.castShadow = true;
    wingR.receiveShadow = true;
    model.add(wingR);
    const wingL = new THREE.Mesh(makeWingGeo(4.85, 1.35, 6.75, 3.05, 0.14, -1), wingMat);
    wingL.position.set(0, 0.04, 0.15);
    wingL.castShadow = true;
    wingL.receiveShadow = true;
    model.add(wingL);

    // Aligned horizontal stabilators + twin canted stealth vertical fins
    const hR = new THREE.Mesh(makeWingGeo(2.35, 0.85, 3.65, 1.65, 0.11, 1), wingMat);
    hR.position.set(0, 0.06, 5.25);
    hR.castShadow = true;
    model.add(hR);
    const hL = new THREE.Mesh(makeWingGeo(2.35, 0.85, 3.65, 1.65, 0.11, -1), wingMat);
    hL.position.set(0, 0.06, 5.25);
    hL.castShadow = true;
    model.add(hL);

    const tailL = makeSweptTailWithRudder(3.25, 1.05, 3.25, 2.35, 0.13, 0.25, wingMat, ramDark);
    tailL.group.position.set(-1.32, 0.56, 3.85);
    tailL.group.rotation.z = 0.44;
    model.add(tailL.group);
    const tailR = makeSweptTailWithRudder(3.25, 1.05, 3.25, 2.35, 0.13, 0.25, wingMat, ramDark);
    tailR.group.position.set(1.32, 0.56, 3.85);
    tailR.group.rotation.z = -0.44;
    model.add(tailR.group);

    // Signature rectangular 2D thrust-vectoring twin nozzles with internal glow & pitch vectoring!
    const vectorNozzles: THREE.Object3D[] = [];
    const innerGlow = new THREE.MeshBasicMaterial({ color: 0x3b82f6 });
    for (const side of [-1, 1]) {
      const nozGrp = new THREE.Group();
      nozGrp.position.set(side * 0.62, 0.08, 6.25);
      const topPaddle = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.12, 1.05), nozzleMat);
      topPaddle.position.set(0, 0.30, 0.38);
      const botPaddle = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.12, 1.05), nozzleMat);
      botPaddle.position.set(0, -0.30, 0.38);
      const cheekL = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.68, 0.95), ramDark);
      cheekL.position.set(-0.44, 0, 0.32);
      const cheekR = cheekL.clone();
      cheekR.position.x = 0.44;
      const core = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.42, 0.35), innerGlow);
      core.position.set(0, 0, 0.12);
      nozGrp.add(topPaddle, botPaddle, cheekL, cheekR, core);
      model.add(nozGrp);
      vectorNozzles.push(nozGrp);

      const ab = makeAfterburnerFlame(0.38, 5.4, spec.afterburnerColor);
      ab.mesh.position.set(side * 0.62, 0.08, 6.85);
      model.add(ab.mesh);
      controls.afterburners.push(ab.mesh);
      controls.afterburnerLights.push(ab.light);
    }
    controls.vectorNozzles = vectorNozzles;

    // Animated surfaces & flaps
    const lAil = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.06, 0.38), wingMat);
    lAil.position.set(-4.65, 0.04, 2.45);
    const rAil = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.06, 0.38), wingMat);
    rAil.position.set(4.65, 0.04, 2.45);
    const lFlap = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.06, 0.40), wingMat);
    lFlap.position.set(-2.35, 0.04, 2.52);
    const rFlap = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.06, 0.40), wingMat);
    rFlap.position.set(2.35, 0.04, 2.52);
    const lElev = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.06, 0.44), wingMat);
    lElev.position.set(-1.9, 0.06, 6.45);
    const rElev = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.06, 0.44), wingMat);
    rElev.position.set(1.9, 0.06, 6.45);
    model.add(lAil, rAil, lFlap, rFlap, lElev, rElev);

    // Retractable tricycle gear flush to wheelContactY = -1.94
    const noseGear = makeWheelAssembly(1.04, 0.24, 0.18, strutMat, tireMat, hubMat);
    noseGear.position.set(0, -0.66, -4.65);
    const mainL = makeWheelAssembly(1.18, 0.34, 0.24, strutMat, tireMat, hubMat);
    mainL.position.set(-1.95, -0.42, 1.35);
    const mainR = makeWheelAssembly(1.18, 0.34, 0.24, strutMat, tireMat, hubMat);
    mainR.position.set(1.95, -0.42, 1.35);
    model.add(noseGear, mainL, mainR);
    controls.gearGroups.push(noseGear, mainL, mainR);

    controls.leftAileron = lAil;
    controls.rightAileron = rAil;
    controls.leftFlap = lFlap;
    controls.rightFlap = rFlap;
    controls.leftElevator = lElev;
    controls.rightElevator = rElev;
    controls.rudder = tailL.rudder;
    controls.rudder2 = tailR.rudder;
    controls.navStrobes = addNavLights(
      model,
      new THREE.Vector3(-6.75, 0.04, 2.75),
      new THREE.Vector3(6.75, 0.04, 2.75),
      new THREE.Vector3(0, 3.15, 5.95),
    );
    wingtipLocal = [new THREE.Vector3(-6.7, 0.04, 2.9), new THREE.Vector3(6.7, 0.04, 2.9)];
    muzzleLocal = [new THREE.Vector3(1.15, 0.18, -1.8)];
    missileLocal = [new THREE.Vector3(-0.75, -0.42, -0.2), new THREE.Vector3(0.75, -0.42, -0.2)];
  } else {
    // SR-71 Blackbird — radar-absorbent matte black titanium with smooth blended lateral chines
    const skin = createSr71Skin(anisotropy);
    textureSets.push(skin);
    const blackMat = new THREE.MeshPhysicalMaterial({
      map: skin.map,
      bumpMap: skin.bumpMap,
      bumpScale: 0.018,
      roughnessMap: skin.roughnessMap,
      roughness: 0.58,
      metalness: 0.42,
      clearcoat: 0.16,
      clearcoatRoughness: 0.45,
    });
    const wingBlackMat = new THREE.MeshPhysicalMaterial({
      color: 0x161b22,
      roughness: 0.62,
      metalness: 0.38,
      clearcoat: 0.12,
    });
    const glassMat = makeGlassMaterial(0x38bdf8, 0.54);

    // Unified slender lofted fuselage with built-in continuous sharp lateral chines (zero separate flat fins!)
    const sr71Stations: FuselageStation[] = [
      [-18.2, 0.03, 0.025, 0.06, 0.025, 0.35],
      [-16.4, 0.48, 0.24, 0.08, 0.20, 0.55],
      [-14.2, 0.92, 0.36, 0.10, 0.28, 0.72],
      [-11.6, 1.38, 0.50, 0.12, 0.34, 0.85],
      [-8.6, 1.66, 0.64, 0.14, 0.42, 0.92], // cockpit chine bulge
      [-4.8, 1.78, 0.66, 0.14, 0.44, 0.92],
      [-0.8, 1.92, 0.66, 0.14, 0.44, 0.88], // blends smoothly into inner delta wing root
      [3.5, 2.02, 0.64, 0.14, 0.42, 0.82],
      [7.8, 1.92, 0.58, 0.14, 0.38, 0.75],
      [11.2, 1.56, 0.44, 0.14, 0.30, 0.65],
      [12.4, 0.92, 0.24, 0.14, 0.18, 0.45],
    ];
    addUnifiedFuselage(model, sr71Stations, blackMat, 32);

    // Sleek embedded tandem titanium canopy (replaces floating box!)
    const canopy = makeFramedCanopy(0.46, 0.44, 2.55, glassMat, wingBlackMat, [-0.46, 0.18]);
    canopy.position.set(0, 0.62, -8.35);
    model.add(canopy);

    // Wide double-delta wings anchored flush into central chine spine
    const wingR = new THREE.Mesh(makeWingGeo(13.5, 3.2, 8.4, 7.4, 0.20, 1), wingBlackMat);
    wingR.position.set(0, 0.08, 4.4);
    wingR.castShadow = true;
    wingR.receiveShadow = true;
    model.add(wingR);
    const wingL = new THREE.Mesh(makeWingGeo(13.5, 3.2, 8.4, 7.4, 0.20, -1), wingBlackMat);
    wingL.position.set(0, 0.08, 4.4);
    wingL.castShadow = true;
    wingL.receiveShadow = true;
    model.add(wingL);

    // Sculpted LatheGeometry J58 engine nacelles embedded cleanly inside delta wings
    const nacellePts = [
      new THREE.Vector2(0.84, -6.9),
      new THREE.Vector2(1.06, -7.25), // rounded shock lip
      new THREE.Vector2(1.16, -6.5),
      new THREE.Vector2(1.22, -2.5),
      new THREE.Vector2(1.20, 3.5),
      new THREE.Vector2(1.12, 6.9),
      new THREE.Vector2(0.96, 7.5),
      new THREE.Vector2(0.82, 7.2),
    ];
    const nacelleGeo = new THREE.LatheGeometry(nacellePts, 28);
    nacelleGeo.rotateX(Math.PI / 2);
    nacelleGeo.computeVertexNormals();

    for (const side of [-1, 1]) {
      const nacelle = new THREE.Mesh(nacelleGeo, wingBlackMat);
      nacelle.position.set(side * 4.45, 0.16, 4.35);
      nacelle.castShadow = true;
      nacelle.receiveShadow = true;
      model.add(nacelle);

      // Dark recessed annular inlet throat
      const inletBack = new THREE.Mesh(
        new THREE.CylinderGeometry(0.88, 0.88, 0.2, 22),
        new THREE.MeshBasicMaterial({ color: 0x05070c }),
      );
      inletBack.rotation.x = Math.PI / 2;
      inletBack.position.set(side * 4.45, 0.16, -2.45);
      model.add(inletBack);

      // Translating titanium inlet shock cone spike anchored inside nacelle
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.68, 4.4, 20), nozzleMat);
      spike.rotation.x = -Math.PI / 2;
      spike.position.set(side * 4.45, 0.16, -3.75);
      model.add(spike);

      const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.94, 1.06, 2.0, 22), nozzleMat);
      exhaust.rotation.x = Math.PI / 2;
      exhaust.position.set(side * 4.45, 0.16, 12.15);
      model.add(exhaust);
      controls.nozzles.push(exhaust);

      const ab = makeAfterburnerFlame(0.86, 11.5, spec.afterburnerColor);
      ab.mesh.position.set(side * 4.45, 0.16, 13.15);
      model.add(ab.mesh);
      controls.afterburners.push(ab.mesh);
      controls.afterburnerLights.push(ab.light);
    }

    // Twin inward-canted vertical stabilizers anchored straight into nacelle crowns
    const tailL = makeSweptTailWithRudder(4.8, 1.6, 3.4, 2.2, 0.15, 0.30, wingBlackMat, wingBlackMat);
    tailL.group.position.set(-4.45, 1.05, 9.2);
    tailL.group.rotation.z = -0.26;
    model.add(tailL.group);
    const tailR = makeSweptTailWithRudder(4.8, 1.6, 3.4, 2.2, 0.15, 0.30, wingBlackMat, wingBlackMat);
    tailR.group.position.set(4.45, 1.05, 9.2);
    tailR.group.rotation.z = 0.26;
    model.add(tailR.group);
    const rudder = tailL.rudder;
    const rudder2 = tailR.rudder;

    // Animated elevons
    const lAil = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.08, 0.72), wingBlackMat);
    lAil.position.set(-6.9, 0.08, 11.4);
    const rAil = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.08, 0.72), wingBlackMat);
    rAil.position.set(6.9, 0.08, 11.4);
    const lElev = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 0.8), wingBlackMat);
    lElev.position.set(-2.2, 0.08, 11.9);
    const rElev = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 0.8), wingBlackMat);
    rElev.position.set(2.2, 0.08, 11.9);
    model.add(lAil, rAil, lElev, rElev);

    // Retractable tricycle gear + bay doors aligned flush to -2.28
    const noseGear = makeWheelAssembly(1.42, 0.34, 0.28, strutMat, tireMat, hubMat);
    noseGear.position.set(0, -0.52, -10.8);
    const mainL = makeWheelAssembly(1.5, 0.42, 0.34, strutMat, tireMat, hubMat);
    mainL.position.set(-2.65, -0.36, 4.4);
    const mainR = makeWheelAssembly(1.5, 0.42, 0.34, strutMat, tireMat, hubMat);
    mainR.position.set(2.65, -0.36, 4.4);
    const doorL = makeGearDoor(0.95, 2.1, wingBlackMat, -1);
    doorL.position.set(-2.2, -0.48, 4.4);
    const doorR = makeGearDoor(0.95, 2.1, wingBlackMat, 1);
    doorR.position.set(2.2, -0.48, 4.4);
    model.add(noseGear, mainL, mainR, doorL, doorR);
    controls.gearGroups.push(noseGear, mainL, mainR);
    controls.gearDoors.push(doorL, doorR);

    controls.leftAileron = lAil;
    controls.rightAileron = rAil;
    controls.leftElevator = lElev;
    controls.rightElevator = rElev;
    controls.rudder = rudder;
    controls.rudder2 = rudder2;
    controls.navStrobes = addNavLights(
      model,
      new THREE.Vector3(-8.45, 0.1, 11.2),
      new THREE.Vector3(8.45, 0.1, 11.2),
      new THREE.Vector3(0, 0.85, 11.9),
    );
    wingtipLocal = [new THREE.Vector3(-8.4, 0.1, 11.5), new THREE.Vector3(8.4, 0.1, 11.5)];
  }

  const dispose = () => {
    model.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) m.dispose();
      }
    });
    textureSets.forEach((s) => s.dispose());
    extraTextures.forEach((t) => t.dispose());
  };

  return {
    root,
    model,
    spec,
    controls,
    wingtipLocal,
    muzzleLocal,
    missileLocal,
    dispose,
  };
}

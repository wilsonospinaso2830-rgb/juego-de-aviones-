import * as THREE from 'three';

export type FuselageStation = [z: number, radiusX: number, radiusTop: number, centerY: number, radiusBottom?: number, chine?: number];

export function createAircraftMaterial(parameters: THREE.MeshPhysicalMaterialParameters = {}): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    roughness: 0.58,
    metalness: 0.16,
    bumpScale: 0.012,
    clearcoat: 0.18,
    ...parameters,
  });
}

function catmullRom(a: number, b: number, c: number, d: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
}

function interpolateStations(stations: FuselageStation[], subdivisions: number): FuselageStation[] {
  if (stations.length < 2) throw new RangeError('A fuselage loft requires at least two stations.');
  if (stations.some((station, index) =>
    !station.slice(0, 4).every(Number.isFinite) ||
    (station[4] !== undefined && !Number.isFinite(station[4])) ||
    (station[5] !== undefined && !Number.isFinite(station[5])) ||
    (index > 0 && station[0] <= stations[index - 1][0]))) {
    throw new RangeError('Fuselage stations must contain finite values and increase along Z.');
  }
  const result: FuselageStation[] = [];
  for (let i = 0; i < stations.length - 1; i++) {
    const a = stations[Math.max(0, i - 1)];
    const b = stations[i];
    const c = stations[i + 1];
    const d = stations[Math.min(stations.length - 1, i + 2)];
    for (let step = 0; step < subdivisions; step++) {
      const t = step / subdivisions;
      const section = [0, 1, 2, 3, 4, 5].map((component) => {
        const get = (station: FuselageStation): number => {
          switch (component) {
            case 0: return station[0];
            case 1: return station[1];
            case 2: return station[2];
            case 3: return station[3];
            case 4: return station[4] ?? station[2];
            case 5: return station[5] ?? 0;
            default: throw new RangeError(`Unsupported fuselage station component ${component}.`);
          }
        };
        return catmullRom(get(a), get(b), get(c), get(d), t);
      }) as FuselageStation;
      section[1] = Math.max(0.002, section[1]);
      section[2] = Math.max(0.002, section[2]);
      section[4] = Math.max(0.002, section[4] ?? section[2]);
      result.push(section);
    }
  }
  result.push([...stations[stations.length - 1]]);
  return result;
}

export function buildLoftedFuselage(
  stations: FuselageStation[],
  ringSegments = 48,
  axialSubdivisions = 4,
): THREE.BufferGeometry {
  if (ringSegments < 8 || axialSubdivisions < 1) {
    throw new RangeError('Fuselage resolution must use at least 8 ring segments and 1 axial subdivision.');
  }

  const sections = interpolateStations(stations, axialSubdivisions);
  const ringStride = ringSegments + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  sections.forEach(([z, radiusX, radiusTop, centerY, radiusBottom = radiusTop, chine = 0]) => {
    for (let j = 0; j <= ringSegments; j++) {
      const theta = (j / ringSegments) * Math.PI * 2;
      const sinTheta = Math.sin(theta);
      const cosTheta = Math.cos(theta);
      const isStarboard = sinTheta >= 0;
      const halfT = isStarboard ? theta / Math.PI : (Math.PI * 2 - theta) / Math.PI;
      const xFlare = chine > 0
        ? Math.pow(Math.abs(sinTheta), 1 - Math.min(0.7, chine * 0.5)) * (1 + chine * Math.pow(Math.abs(sinTheta), 4) * 0.25)
        : Math.abs(sinTheta);
      const radiusY = cosTheta >= 0 ? radiusTop : radiusBottom;
      const yShape = chine > 0
        ? Math.sign(cosTheta) * Math.pow(Math.abs(cosTheta), 1 + chine * 0.65)
        : cosTheta;
      const t = (z - stations[0][0]) / (stations[stations.length - 1][0] - stations[0][0]);
      positions.push(sinTheta * radiusX * xFlare, centerY + radiusY * yShape, z);
      uvs.push(isStarboard ? 1 - t : t, isStarboard ? 0.5 - halfT * 0.5 : 1 - halfT * 0.5);
    }
  });

  for (let i = 0; i < sections.length - 1; i++) {
    for (let j = 0; j < ringSegments; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = a + 1;
      const d = b + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const firstCenter = positions.length / 3;
  const firstStation = sections[0];
  positions.push(0, firstStation[3], firstStation[0]);
  uvs.push(0.5, 0.5);
  const lastCenter = positions.length / 3;
  const lastStation = sections[sections.length - 1];
  positions.push(0, lastStation[3], lastStation[0]);
  uvs.push(0.5, 0.5);
  const lastRing = (sections.length - 1) * ringStride;
  for (let j = 0; j < ringSegments; j++) {
    indices.push(firstCenter, j, j + 1);
    indices.push(lastCenter, lastRing + j + 1, lastRing + j);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  // The UV seam duplicates the first vertex; average its normals so the loft remains visually continuous.
  const normals = geometry.getAttribute('normal');
  for (let i = 0; i < sections.length; i++) {
    const first = i * ringStride;
    const last = first + ringSegments;
    const x = normals.getX(first) + normals.getX(last);
    const y = normals.getY(first) + normals.getY(last);
    const z = normals.getZ(first) + normals.getZ(last);
    const length = Math.hypot(x, y, z) || 1;
    normals.setXYZ(first, x / length, y / length, z / length);
    normals.setXYZ(last, x / length, y / length, z / length);
  }
  normals.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export function addLoftedFuselage(
  model: THREE.Group,
  stations: FuselageStation[],
  material: THREE.Material,
  ringSegments = 48,
): THREE.Mesh {
  const mesh = new THREE.Mesh(buildLoftedFuselage(stations, ringSegments), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  model.add(mesh);
  return mesh;
}

export function makeWingProfile(
  rootChord: number,
  tipChord: number,
  halfSpan: number,
  sweepBack: number,
  thickness: number,
  side: 1 | -1,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const rootLeading = rootChord * 0.45;
  const rootTrailing = -rootChord * 0.55;
  const tipLeading = tipChord * 0.45 - sweepBack;
  const tipTrailing = -tipChord * 0.55 - sweepBack;
  shape.moveTo(0, rootLeading);
  shape.lineTo(side * halfSpan, tipLeading);
  shape.quadraticCurveTo(side * (halfSpan + Math.min(0.12, tipChord * 0.08)), (tipLeading + tipTrailing) * 0.5, side * halfSpan, tipTrailing);
  shape.lineTo(0, rootTrailing);
  shape.closePath();

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.35,
    bevelSize: Math.min(0.08, thickness * 0.4),
    bevelSegments: 3,
    curveSegments: 6,
  });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, -thickness * 0.5, 0);
  geometry.computeVertexNormals();
  return geometry;
}

export function makeBeveledControlSurface(width: number, chord: number, thickness: number): THREE.ExtrudeGeometry {
  const halfWidth = width * 0.5;
  const halfChord = chord * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-halfWidth, halfChord);
  shape.lineTo(halfWidth, halfChord);
  shape.quadraticCurveTo(halfWidth + Math.min(0.06, chord * 0.12), 0, halfWidth, -halfChord);
  shape.lineTo(-halfWidth, -halfChord);
  shape.quadraticCurveTo(-halfWidth - Math.min(0.06, chord * 0.12), 0, -halfWidth, halfChord);
  shape.closePath();

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.32,
    bevelSize: Math.min(0.035, thickness * 0.28),
    bevelSegments: 3,
    curveSegments: 6,
  });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, -thickness * 0.5, 0);
  geometry.computeVertexNormals();
  return geometry;
}

export function centerObjectOnGround(object: THREE.Object3D, groundY = 0): THREE.Vector3 {
  object.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(object);
  if (bounds.isEmpty()) throw new RangeError('Cannot center an object with empty geometry.');
  const offset = new THREE.Vector3(
    -(bounds.min.x + bounds.max.x) * 0.5,
    groundY - bounds.min.y,
    -(bounds.min.z + bounds.max.z) * 0.5,
  );
  const desiredWorldPosition = object.getWorldPosition(new THREE.Vector3()).add(offset);
  object.position.copy(object.parent ? object.parent.worldToLocal(desiredWorldPosition) : desiredWorldPosition);
  object.updateMatrixWorld(true);
  return offset;
}

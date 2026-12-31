import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { buildAircraftRig } from './aircraftBuilder';
import type { AircraftForwardAxis, AircraftRig, AircraftSpec } from '../types';

export interface AircraftModelConfig extends AircraftSpec {
  anisotropy?: number;
}

function disposeRenderableTree(root: THREE.Object3D): void {
  const textures = new Set<THREE.Texture>();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) textures.add(value);
      }
      material.dispose();
    }
  });
  textures.forEach((texture) => texture.dispose());
}

function axisRotation(axis: AircraftForwardAxis): number {
  switch (axis) {
    case '+X': return Math.PI / 2;
    case '-X': return -Math.PI / 2;
    case '+Z': return Math.PI;
    case '-Z': return 0;
  }
}

function inferForwardAxis(size: THREE.Vector3, spec: AircraftSpec): AircraftForwardAxis {
  const rawAspect = size.x / Math.max(size.z, 1e-6);
  const targetAspect = spec.wingspan / spec.length;
  const xIsLongitudinal = Math.abs(Math.log(rawAspect / (1 / targetAspect))) <
    Math.abs(Math.log(rawAspect / targetAspect));
  return xIsLongitudinal ? '-X' : '-Z';
}

export function normalizeAircraftModel(scene: THREE.Group, config: AircraftModelConfig): THREE.Group {
  scene.updateMatrixWorld(true);
  const sourceBounds = new THREE.Box3().setFromObject(scene);
  if (sourceBounds.isEmpty()) throw new Error('Empty model bounds');
  const sourceSize = sourceBounds.getSize(new THREE.Vector3());
  const axis = config.modelForwardAxis ?? inferForwardAxis(sourceSize, config);
  const normalized = new THREE.Group();
  normalized.rotation.y = axisRotation(axis);
  normalized.add(scene);
  normalized.updateMatrixWorld(true);

  const orientedBounds = new THREE.Box3().setFromObject(scene);
  const orientedSize = orientedBounds.getSize(new THREE.Vector3());
  if (orientedSize.x <= 0 || orientedSize.z <= 0) throw new Error('Invalid model dimensions');
  const lengthScale = config.length / orientedSize.z;
  const spanScale = config.wingspan / orientedSize.x;
  const scale = Math.sqrt(lengthScale * spanScale);
  if (!Number.isFinite(scale) || scale <= 0) throw new Error('Invalid model scale');
  normalized.scale.setScalar(scale);
  normalized.updateMatrixWorld(true);

  const bounds = new THREE.Box3().setFromObject(scene);
  normalized.position.set(
    -(bounds.min.x + bounds.max.x) * 0.5,
    -bounds.min.y,
    -(bounds.min.z + bounds.max.z) * 0.5,
  );
  normalized.updateMatrixWorld(true);

  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.castShadow = true;
    object.receiveShadow = true;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (material instanceof THREE.MeshStandardMaterial) {
        material.envMapIntensity = Math.max(material.envMapIntensity, 1.35);
        material.needsUpdate = true;
      }
    }
  });
  return normalized;
}

function normalizedName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function findNamed(nodes: THREE.Object3D[], ...parts: string[]): THREE.Object3D | undefined {
  const tokens = parts.map(normalizedName);
  return nodes.find((node) => {
    const name = normalizedName(node.name);
    return tokens.some((token) => name.includes(token));
  });
}

function findSideNamed(nodes: THREE.Object3D[], part: string, side: 'left' | 'right'): THREE.Object3D | undefined {
  const sideTokens = side === 'left' ? ['left', 'port'] : ['right', 'starboard'];
  return nodes.find((node) => {
    const name = normalizedName(node.name);
    const shortToken = side === 'left' ? 'l' : 'r';
    const hasShortToken = name.startsWith(shortToken + part) || name.endsWith(part + shortToken);
    return name.includes(part) && (sideTokens.some((token) => name.includes(token)) || hasShortToken);
  });
}

function bindNamedControls(rig: AircraftRig, scene: THREE.Group): void {
  const nodes: THREE.Object3D[] = [];
  scene.traverse((node) => nodes.push(node));
  const c = rig.controls;
  c.leftAileron = findSideNamed(nodes, 'aileron', 'left');
  c.rightAileron = findSideNamed(nodes, 'aileron', 'right');
  c.leftFlap = findSideNamed(nodes, 'flap', 'left');
  c.rightFlap = findSideNamed(nodes, 'flap', 'right');
  c.leftElevator = findSideNamed(nodes, 'elevator', 'left');
  c.rightElevator = findSideNamed(nodes, 'elevator', 'right');
  c.leftCanard = findSideNamed(nodes, 'canard', 'left');
  c.rightCanard = findSideNamed(nodes, 'canard', 'right');
  c.rudder = findNamed(nodes, 'rudder');
  c.rudder2 = nodes.filter((node) => normalizedName(node.name).includes('rudder'))[1];
  c.propeller = findNamed(nodes, 'propeller');
  c.extraPropellers = nodes.filter((node) => normalizedName(node.name).includes('propeller')).slice(1);
  c.fans = nodes.filter((node) => normalizedName(node.name).includes('fan'));
  c.gearGroups = nodes.filter((node) => /gear|landinggear/.test(normalizedName(node.name)));
  c.gearDoors = nodes.filter((node) => /geardoor|landinggeardoor/.test(normalizedName(node.name)));
  c.tailhook = findNamed(nodes, 'tailhook', 'arrestinghook');
  c.canopy = findNamed(nodes, 'canopy');
  c.spoilers = nodes.filter((node) => normalizedName(node.name).includes('spoiler'));
  c.nozzles = nodes.filter((node) => /nozzle|exhaust/.test(normalizedName(node.name)));
  c.vectorNozzles = nodes.filter((node) => /vectornozzle|thrustvector/.test(normalizedName(node.name)));
  c.afterburners = nodes.filter((node): node is THREE.Mesh =>
    node instanceof THREE.Mesh && normalizedName(node.name).includes('afterburner'));
  c.afterburnerLights = [];
  c.navStrobes = nodes.filter((node): node is THREE.Mesh =>
    node instanceof THREE.Mesh && /strobe|navlight/.test(normalizedName(node.name)));
  c.propDisc = undefined;
  c.extraPropDiscs = undefined;
}

export function loadAircraftModel(aircraftConfig: AircraftModelConfig): AircraftRig {
  const rig = buildAircraftRig(aircraftConfig.id, aircraftConfig.anisotropy ?? 1);
  const disposeFallback = rig.dispose;
  let disposed = false;
  let loadedModel: THREE.Group | null = null;
  let detachedCockpit: THREE.Group | null = null;
  rig.dispose = () => {
    disposed = true;
    disposeFallback();
    if (loadedModel) disposeRenderableTree(loadedModel);
    if (detachedCockpit) disposeRenderableTree(detachedCockpit);
    loadedModel = null;
    detachedCockpit = null;
  };

  const loader = new GLTFLoader();

  const startLoad = (draco: DRACOLoader | null) => {
    loader.load(
      aircraftConfig.modelUrl,
      (gltf) => {
        draco?.dispose();
        if (disposed) {
          disposeRenderableTree(gltf.scene);
          return;
        }

        let normalized: THREE.Group;
        try {
          normalized = normalizeAircraftModel(gltf.scene, aircraftConfig);
        } catch {
          disposeRenderableTree(gltf.scene);
          return;
        }

        const fallbackModel = rig.model;
        const cockpit = rig.controls.cockpitGroup;
        const modelOffset = new THREE.Group();
        modelOffset.position.y = rig.spec.wheelContactY;
        modelOffset.add(normalized);
        fallbackModel.remove(cockpit);
        rig.root.remove(fallbackModel);
        disposeRenderableTree(fallbackModel);
        rig.root.add(cockpit);
        rig.root.add(modelOffset);
        rig.model = modelOffset;
        loadedModel = modelOffset;
        detachedCockpit = cockpit;
        bindNamedControls(rig, gltf.scene);
      },
      undefined,
      () => {
        draco?.dispose();
      },
    );
  };

  const decoderPath = aircraftConfig.dracoDecoderPath;
  if (decoderPath) {
    void import('three/examples/jsm/loaders/DRACOLoader.js').then(({ DRACOLoader: DracoLoader }) => {
      if (disposed) return;
      const draco = new DracoLoader().setDecoderPath(decoderPath);
      loader.setDRACOLoader(draco);
      startLoad(draco);
    }).catch(() => undefined);
  } else {
    startLoad(null);
  }

  return rig;
}

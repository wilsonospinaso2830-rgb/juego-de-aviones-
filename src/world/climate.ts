import * as THREE from 'three';
import type { WeatherMode } from '../types';
import type { WorldData } from './worldBuilder';

export interface WeatherLightingContext {
  scene: THREE.Scene;
  world: WorldData;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  renderer: THREE.WebGLRenderer;
  cockpitLight?: THREE.PointLight;
}

export function applyWeatherLighting(mode: WeatherMode, context: WeatherLightingContext): void {
  const { scene, world, sunLight, hemiLight, renderer, cockpitLight } = context;
  const sky = world.skyUniforms;
  if (mode === 'sunset') {
    sky.uZenith.value.set('#2c3c6e');
    sky.uHorizon.value.set('#f59a5b');
    sky.uGround.value.set('#5a3d3b');
    sky.uSunColor.value.set('#ffbc73');
    sky.uStars.value = 0.08;
    world.sunDir.set(-0.72, 0.16, -0.68).normalize();
    scene.background = new THREE.Color('#c97d56');
    scene.fog = new THREE.FogExp2('#d9936a', 0.00014);
    sunLight.color.set('#ffc184');
    sunLight.intensity = 2.05;
    hemiLight.color.set('#ffd4aa');
    hemiLight.groundColor.set('#3d2c36');
    hemiLight.intensity = 0.78;
    world.cloudMat.color.set('#ffdcc0');
    world.cloudMat.opacity = 0.8;
    world.oceanMat.color.set('#0e3c5f');
    world.terminalGlass.emissiveIntensity = 0.95;
    renderer.toneMappingExposure = 1.05;
    if (cockpitLight) cockpitLight.intensity = 0.65;
  } else if (mode === 'night') {
    sky.uZenith.value.set('#040914');
    sky.uHorizon.value.set('#10203a');
    sky.uGround.value.set('#050a14');
    sky.uSunColor.value.set('#000000');
    sky.uStars.value = 1.0;
    world.sunDir.set(0.35, 0.55, -0.75).normalize();
    scene.background = new THREE.Color('#081326');
    scene.fog = new THREE.FogExp2('#0e1c36', 0.00016);
    sunLight.color.set('#8ab4f8');
    sunLight.intensity = 0.52;
    hemiLight.color.set('#3b5984');
    hemiLight.groundColor.set('#0f172a');
    hemiLight.intensity = 0.42;
    world.cloudMat.color.set('#283a55');
    world.cloudMat.opacity = 0.52;
    world.oceanMat.color.set('#041b30');
    world.terminalGlass.emissiveIntensity = 1.75;
    renderer.toneMappingExposure = 1.24;
    if (cockpitLight) cockpitLight.intensity = 1.9;
  } else if (mode === 'overcast') {
    sky.uZenith.value.set('#536579');
    sky.uHorizon.value.set('#96a8b8');
    sky.uGround.value.set('#46525c');
    sky.uSunColor.value.set('#d4dce2');
    sky.uStars.value = 0.0;
    world.sunDir.set(0.25, 0.85, -0.45).normalize();
    scene.background = new THREE.Color('#8e9fae');
    scene.fog = new THREE.FogExp2('#96a7b5', 0.00028);
    sunLight.color.set('#dce6f0');
    sunLight.intensity = 1.15;
    hemiLight.color.set('#b8c6d4');
    hemiLight.groundColor.set('#4b5359');
    hemiLight.intensity = 1.05;
    world.cloudMat.color.set('#cbd5e1');
    world.cloudMat.opacity = 0.92;
    world.oceanMat.color.set('#184159');
    world.terminalGlass.emissiveIntensity = 0.72;
    renderer.toneMappingExposure = 1.02;
    if (cockpitLight) cockpitLight.intensity = 0.55;
  } else {
    sky.uZenith.value.set('#255c99');
    sky.uHorizon.value.set('#b8d5eb');
    sky.uGround.value.set('#476b87');
    sky.uSunColor.value.set('#fff2d4');
    sky.uStars.value = 0.0;
    world.sunDir.set(0.55, 0.58, -0.6).normalize();
    scene.background = new THREE.Color('#a4cae6');
    scene.fog = new THREE.FogExp2('#b8d5eb', 0.00011);
    sunLight.color.set('#fff4df');
    sunLight.intensity = 2.35;
    hemiLight.color.set('#aad4f5');
    hemiLight.groundColor.set('#4b5c49');
    hemiLight.intensity = 0.95;
    world.cloudMat.color.set('#f8fafc');
    world.cloudMat.opacity = 0.78;
    world.oceanMat.color.set('#0b4b75');
    world.terminalGlass.emissiveIntensity = 0.45;
    renderer.toneMappingExposure = 1.08;
    if (cockpitLight) cockpitLight.intensity = 0.25;
  }
  world.skyUniforms.uSunDir.value.copy(world.sunDir);
}

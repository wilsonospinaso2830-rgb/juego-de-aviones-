import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function createAircraftEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(new RoomEnvironment());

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

  const environment = pmrem.fromScene(envScene, 0.03).texture;
  envScene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach((material) => material.dispose());
  });
  pmrem.dispose();
  return environment;
}

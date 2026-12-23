import * as THREE from "three";
import { makeSky } from "../src/renderer/sky";

export function showSky(orbit: boolean) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgl2");
  if (!context) {
    document.body.textContent = "WebGL is unavailable. Showing the CSS horizon instead.";
    return;
  }
  document.body.append(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, context });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1, 1, 20000);
  const sky = makeSky(9000);
  scene.add(sky);
  const { space, limb, time } = sky.material.uniforms;
  space.value = orbit ? 1 : 0;
  limb.value = orbit ? -.18 : 0;
  camera.rotation.x = orbit ? .12 : .42;

  function resize() {
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }
  resize();
  window.addEventListener("resize", resize);
  if (!orbit && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    renderer.setAnimationLoop(ms => {
      time.value = ms / 1000;
      renderer.render(scene, camera);
    });
  }
}

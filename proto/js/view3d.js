// 3D版（立体）：幹を円柱で作り、樹皮の模様を巻く。傷を付ける正面の半周には、共通の展開図を重ねて貼る
import * as THREE from 'three';
import { PATCH, DIAMETER_CM, CIRC_CM } from './core.js';

const SEASON_BG = { shoka: 0xE9EEDC, seika: 0x22301E, aki: 0xEADFC8 };
const SEASON_GROUND = { shoka: 0x7FA05A, seika: 0x2F4426, aki: 0xA87C3C };

export function createView3D(container, game, barkImg) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);
  const canvas = renderer.domElement;
  canvas.style.touchAction = 'none';

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SEASON_BG.shoka);
  scene.fog = new THREE.Fog(SEASON_BG.shoka, 1.2, 9);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 40);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x445533, 1.6));
  const sun = new THREE.DirectionalLight(0xfff2dc, 1.6);
  sun.position.set(-1.5, 3, 2.5); scene.add(sun);

  const r = DIAMETER_CM / 2 / 100; // m
  // 樹皮の模様（1枚で幹の周り1周・高さも同じ長さ分）
  const barkTex = new THREE.Texture(barkImg);
  barkTex.colorSpace = THREE.SRGBColorSpace;
  barkTex.wrapS = barkTex.wrapT = THREE.RepeatWrapping;
  barkTex.repeat.set(1, 300 / CIRC_CM);
  barkTex.anisotropy = 4;
  barkTex.needsUpdate = true;
  const barkMat = new THREE.MeshStandardMaterial({ map: barkTex, roughness: 0.95 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 3, 96, 1, true), barkMat);
  trunk.position.y = 1.5; scene.add(trunk);

  // 展開図を貼る部分：正面の半周（-90°〜90°）、高さ20〜30cm
  const patchTex = new THREE.CanvasTexture(game.patch);
  patchTex.colorSpace = THREE.SRGBColorSpace;
  patchTex.anisotropy = 4;
  const ph = (PATCH.vTop - PATCH.vBottom) / 100;
  const overlay = new THREE.Mesh(
    new THREE.CylinderGeometry(r * 1.003, r * 1.003, ph, 96, 1, true, -Math.PI / 2, Math.PI),
    new THREE.MeshStandardMaterial({ map: patchTex, transparent: true, roughness: 0.55, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2 }));
  overlay.position.y = (PATCH.vTop + PATCH.vBottom) / 200;
  scene.add(overlay);

  // 地面と、まわりの木
  const groundMat = new THREE.MeshStandardMaterial({ color: SEASON_GROUND.shoka, roughness: 1 });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(12, 48), groundMat);
  ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const others = new THREE.Group();
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 16; i++) {
    const a = rnd() * Math.PI * 2, d = 1.6 + rnd() * 6;
    const t = new THREE.Mesh(new THREE.CylinderGeometry(r * (0.8 + rnd()), r * 1.1, 4, 24, 1, true), barkMat);
    t.position.set(Math.sin(a) * d, 2, Math.cos(a) * d - (Math.cos(a) > 0.6 ? 2.5 : 0));
    others.add(t);
  }
  scene.add(others);

  let yaw = 0, W = 0, H = 0, focusY = 0.25, season = 'shoka';
  function resize() {
    W = container.clientWidth; H = container.clientHeight;
    renderer.setSize(W, H, false);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    camera.aspect = W / H; camera.updateProjectionMatrix();
  }

  function placeCamera() {
    const d = 0.36;
    camera.position.set(Math.sin(yaw) * d, focusY + 0.02, Math.cos(yaw) * d);
    camera.lookAt(0, focusY, 0);
  }

  function render(st) {
    if (st.roundInfo.season !== season) {
      season = st.roundInfo.season;
      scene.background.setHex(SEASON_BG[season]); scene.fog.color.setHex(SEASON_BG[season]);
      groundMat.color.setHex(SEASON_GROUND[season]);
    }
    focusY += (st.focusV / 100 - focusY) * 0.08;
    placeCamera();
    patchTex.needsUpdate = true;
    renderer.render(scene, camera);
  }

  // 指の操作：幹に触れたら道具、幹の外なら木のまわりを回る
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function toTree(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(trunk, false)[0];
    if (!hit) return null;
    const p = hit.point;
    const theta = Math.atan2(p.x, p.z);
    return { u: 0.5 + theta / (2 * Math.PI), v: p.y * 100 };
  }
  let mode = null, lastX = 0;
  canvas.addEventListener('pointerdown', (e) => {
    const p = toTree(e.clientX, e.clientY);
    if (p && game.down(p.u, p.v)) mode = 'tool';
    else { mode = 'turn'; lastX = e.clientX; }
    canvas.setPointerCapture(e.pointerId); e.preventDefault();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (mode === 'tool') { const p = toTree(e.clientX, e.clientY); game.move(p ? p.u : null, p ? p.v : null); }
    else if (mode === 'turn') { yaw -= (e.clientX - lastX) * 0.008; lastX = e.clientX; }
  });
  const end = () => { if (mode === 'tool') game.up(); mode = null; };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  return {
    resize, render,
    front() { yaw = 0; },
    // 確認用：幹の上の位置（u, 高さcm）→ 画面の位置
    project(u, v) {
      const th = (u - 0.5) * 2 * Math.PI;
      const p = new THREE.Vector3(Math.sin(th) * r, v / 100, Math.cos(th) * r).project(camera);
      const rect = canvas.getBoundingClientRect();
      return [rect.left + (p.x + 1) / 2 * rect.width, rect.top + (1 - p.y) / 2 * rect.height];
    },
    dispose() { renderer.dispose(); canvas.remove(); },
  };
}

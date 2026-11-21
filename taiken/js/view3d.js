// 3D版（立体）：場面の中身（world）を three.js で描き、指の位置を場面の座標に直して返す
// 場面の種類（trunk / forest / top / base）ごとに立体の組を作り、見えている組だけを描く。
import * as THREE from 'three';
import { PATCH, DIAMETER_CM, CIRC_CM } from './kaki.js';

// 色はすべて DESIGN.md から（盛夏の地面 0x2F4426 は試作から引き継いだ値。DESIGN.md 6章に追記済み）
const BG = { shoka: 0xE9EEDC, seika: 0x22301E, aki: 0xEADFC8, fuyu: 0xF3F2EE, mebuki: 0xEEF1E2 };
const GROUND = { shoka: 0x7FA05A, seika: 0x2F4426, aki: 0xA87C3C, fuyu: 0xF3F2EE, mebuki: 0xA7BF6A };
const COL = { nama: 0xF1EBDD, katsu: 0x6B4A2B, ame: 0xA8692E, sumi: 0x2A2622, hi: 0x6E6358, shu: 0xB5442C, leaf: 0x4F6E3A };

const R_M = DIAMETER_CM / 2 / 100; // 幹の半径（m）

export function createView3D(container, barkImg) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);
  const canvas = renderer.domElement;
  canvas.style.touchAction = 'none';
  canvas.style.display = 'block';

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG.shoka);
  scene.fog = new THREE.Fog(BG.shoka, 1.2, 9);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 200);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445533, 1.6));
  const sun = new THREE.DirectionalLight(0xfff2dc, 1.6);
  sun.position.set(-1.5, 3, 2.5); scene.add(sun);

  const barkTex = new THREE.Texture(barkImg);
  barkTex.colorSpace = THREE.SRGBColorSpace;
  barkTex.wrapS = barkTex.wrapT = THREE.RepeatWrapping;
  barkTex.repeat.set(1, 300 / CIRC_CM);
  barkTex.anisotropy = 4;
  barkTex.needsUpdate = true;
  const barkMat = new THREE.MeshStandardMaterial({ map: barkTex, roughness: 0.95 });
  const mat = (c, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, ...extra });
  const flat = (c, extra = {}) => new THREE.MeshBasicMaterial({ color: c, ...extra });

  const groundMat = mat(GROUND.shoka, { roughness: 1 });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 64), groundMat);
  ground.rotation.x = -Math.PI / 2; scene.add(ground);

  const groups = {};
  let current = null, season = null, W = 0, H = 0;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const plane = new THREE.Plane();
  const tmp = new THREE.Vector3();

  function resize() {
    W = container.clientWidth; H = container.clientHeight;
    renderer.setSize(W, H, false);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    camera.aspect = W / Math.max(1, H); camera.updateProjectionMatrix();
  }

  function setRay(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
  }
  const onPlane = (normal, constant) => { plane.set(normal, constant); return ray.ray.intersectPlane(plane, tmp) ? tmp.clone() : null; };
  const findId = (objs) => { const h = ray.intersectObjects(objs, true)[0]; if (!h) return null; let o = h.object; while (o && o.userData.id == null) o = o.parent; return o ? o.userData.id : null; };

  // ================= 幹（漆掻き） =================
  function makeTrunk(world) {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(R_M, R_M, 3, 96, 1, true), barkMat);
    trunk.position.y = 1.5; g.add(trunk);
    const patchTex = new THREE.CanvasTexture(world.patch);
    patchTex.colorSpace = THREE.SRGBColorSpace; patchTex.anisotropy = 4;
    const ph = (PATCH.vTop - PATCH.vBottom) / 100;
    const overlay = new THREE.Mesh(
      new THREE.CylinderGeometry(R_M * 1.003, R_M * 1.003, ph, 96, 1, true, -Math.PI / 2, Math.PI),
      new THREE.MeshStandardMaterial({ map: patchTex, transparent: true, roughness: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    overlay.position.y = (PATCH.vTop + PATCH.vBottom) / 200; g.add(overlay);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 16; i++) {
      const a = rnd() * Math.PI * 2, d = 1.6 + rnd() * 6;
      const t = new THREE.Mesh(new THREE.CylinderGeometry(R_M * (0.8 + rnd()), R_M * 1.1, 4, 24, 1, true), barkMat);
      t.position.set(Math.sin(a) * d, 2, Math.cos(a) * d - (Math.cos(a) > 0.6 ? 2.5 : 0)); g.add(t);
    }
    const st = { yaw: 0, focusY: 0.25 };
    return {
      group: g, fog: [1.2, 9],
      update(w) {
        st.focusY += (w.focusV / 100 - st.focusY) * 0.08;
        camera.fov = 32; camera.updateProjectionMatrix();
        camera.position.set(Math.sin(st.yaw) * 0.36, st.focusY + 0.02, Math.cos(st.yaw) * 0.36);
        camera.lookAt(0, st.focusY, 0);
        patchTex.needsUpdate = true;
      },
      hit() {
        const h = ray.intersectObject(trunk, false)[0];
        if (!h) return null;
        return { u: 0.5 + Math.atan2(h.point.x, h.point.z) / (2 * Math.PI), v: h.point.y * 100 };
      },
      orbit(dx) { st.yaw -= dx * 0.008; },
      front() { st.yaw = 0; },
      project(u, v) {
        const th = (u - 0.5) * 2 * Math.PI;
        const p = new THREE.Vector3(Math.sin(th) * R_M, v / 100, Math.cos(th) * R_M).project(camera);
        const r = canvas.getBoundingClientRect();
        return [r.left + ((p.x + 1) / 2) * r.width, r.top + ((1 - p.y) / 2) * r.height];
      },
    };
  }

  // ================= 林（木を選ぶ） =================
  function makeForest(world) {
    const g = new THREE.Group();
    const picks = [], rings = {};
    for (const t of world.trees) {
      const r = t.d / 200;
      const tg = new THREE.Group(); tg.position.set(t.x * 0.8, 0, t.z); tg.userData.id = t.id;
      const tex = barkTex.clone(); tex.repeat.set(1, 8 / (Math.PI * t.d / 100) / 3); tex.needsUpdate = true;
      tg.add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r, 8, 40, 1, true), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 })));
      tg.children[0].position.y = 4;
      const pick = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 3, 8), flat(0, { visible: false }));
      pick.position.y = 1.5; tg.add(pick); picks.push(pick);
      const ring = new THREE.Mesh(new THREE.RingGeometry(r + 0.05, r + 0.08, 40), flat(COL.sumi, { side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.01; ring.visible = false; tg.add(ring); rings[t.id] = ring;
      g.add(tg);
    }
    return {
      group: g, fog: [4, 14],
      update(w) {
        camera.fov = 50; camera.updateProjectionMatrix();
        camera.position.set(0, 1.25, 3.4); camera.lookAt(0, 1.0, -0.6);
        for (const id in rings) rings[id].visible = Number(id) === w.picked;
      },
      hit() { const id = findId(picks); return id == null ? null : { id }; },
    };
  }

  // ================= 上から見た図（倒す向き・片付け・芽吹き） =================
  const topCam = (w, hRatio, back) => {
    camera.fov = 45; camera.updateProjectionMatrix();
    const d = (2.5 * w.span) / Math.min(1, camera.aspect); // 画面の狭い向きに span の幅が収まる距離
    const n = Math.hypot(hRatio, back);
    camera.position.set(w.cx, (d * hRatio) / n, w.cz + (d * back) / n); camera.lookAt(w.cx, 0, w.cz);
  };
  const groundHit = (id) => { const p = onPlane(new THREE.Vector3(0, 1, 0), 0); return p ? { x: p.x, z: p.z, id: id ?? undefined } : null; };

  function bareTreeMesh(o, hgt) {
    const r = o.d / 200;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.6, r, hgt, 10, 1, true), barkMat);
    m.position.set(o.x, hgt / 2, o.z); return m;
  }

  function makeMuki(world) {
    const g = new THREE.Group();
    for (const o of world.others) g.add(bareTreeMesh(o, world.treeH));
    const zone = new THREE.Mesh(new THREE.RingGeometry(world.zoneR - 0.12, world.zoneR + 0.12, 96), flat(COL.hi, { side: THREE.DoubleSide }));
    zone.rotation.x = -Math.PI / 2; zone.position.y = 0.02; g.add(zone);
    // 開いている向き（2つ）を薄い扇形で、置き場を四角い枠で見せる
    for (const gp of world.gaps || []) {
      const fan = new THREE.Mesh(new THREE.CircleGeometry(world.treeH * 1.15, 24, gp.from, gp.to - gp.from), flat(0x8A8F94, { transparent: true, opacity: 0.22, side: THREE.DoubleSide }));
      fan.rotation.x = Math.PI / 2; fan.position.y = 0.025; g.add(fan);
    }
    const fm = flat(COL.sumi);
    for (const [x, z, w, d] of [[3.2, 0.3, 2, 0.12], [3.2, 2.3, 2, 0.12], [2.2, 1.3, 0.12, 2], [4.2, 1.3, 0.12, 2]]) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), fm); e.position.set(x, 0.03, z); g.add(e);
    }
    const me = bareTreeMesh({ x: 0, z: 0, d: 12 }, world.treeH); g.add(me);
    const mark = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.75, 40), flat(COL.sumi, { side: THREE.DoubleSide }));
    mark.rotation.x = -Math.PI / 2; mark.position.y = 0.03; g.add(mark);
    const arrowMat = flat(COL.sumi);
    const arrow = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(world.treeH - 1, 0.1, 0.35), arrowMat); shaft.position.x = (world.treeH - 1) / 2; arrow.add(shaft);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.8, 1.4, 3), arrowMat); head.rotation.z = -Math.PI / 2; head.position.x = world.treeH - 0.7; arrow.add(head);
    arrow.position.y = 0.08; arrow.visible = false; g.add(arrow);
    return {
      group: g, fog: [150, 300],
      update(w) {
        topCam(w, 2.0, 0.85);
        arrow.visible = w.dir != null;
        if (w.dir != null) { arrow.rotation.y = -w.dir; arrowMat.color.setHex(w.dirOk ? COL.sumi : COL.shu); }
      },
      hit: () => groundHit(),
    };
  }

  function bundleMesh() {
    const b = new THREE.Group();
    const m = mat(COL.hi);
    for (let i = 0; i < 7; i++) {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.025, 1.1, 5), m);
      s.rotation.z = Math.PI / 2; s.rotation.y = (i - 3) * 0.08; s.position.set(0, 0.05 + (i % 3) * 0.04, (i - 3) * 0.05); b.add(s);
    }
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.02, 6, 16), mat(COL.katsu));
    band.rotation.y = Math.PI / 2; band.position.y = 0.09; b.add(band);
    const pick = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 0.8), flat(0, { visible: false })); b.add(pick);
    return b;
  }

  function makeFallen(world) {
    const g = new THREE.Group();
    for (const o of world.others) g.add(bareTreeMesh(o, world.treeH));
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.03, R_M, 7.7, 24), barkMat);
    log.rotation.z = -Math.PI / 2; const lg = new THREE.Group(); log.position.set(0.3 + 7.7 / 2, R_M, 0); lg.add(log);
    lg.rotation.y = -world.dir; g.add(lg);
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(R_M, R_M * 1.05, 0.1, 24), [barkMat, mat(COL.nama), mat(COL.nama)]);
    stump.position.y = 0.05; g.add(stump);
    const p = world.pile, fm = flat(COL.sumi);
    for (const [x, z, w, d] of [[p.x, p.z - p.r, 2 * p.r, 0.06], [p.x, p.z + p.r, 2 * p.r, 0.06], [p.x - p.r, p.z, 0.06, 2 * p.r], [p.x + p.r, p.z, 0.06, 2 * p.r]]) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, d), fm); e.position.set(x, 0.02, z); g.add(e);
    }
    const bs = {};
    for (const b of world.bundles) { const m = bundleMesh(); m.userData.id = b.id; g.add(m); bs[b.id] = m; }
    return {
      group: g, fog: [150, 300],
      update(w) {
        topCam(w, 1.45, 1.0);
        let stack = 0;
        for (const b of w.bundles) {
          const m = bs[b.id];
          if (b.carried) { m.position.set(w.pile.x, stack * 0.12, w.pile.z); m.rotation.y = 0.3 * stack; stack++; }
          else { m.position.set(b.x, w.grab === b.id ? 0.25 : 0, b.z); m.rotation.y = -w.dir; }
        }
      },
      hit() { const id = findId(Object.values(bs)); return groundHit(id); },
    };
  }

  function sproutMesh(q) {
    const g = new THREE.Group(); g.userData.id = q.id;
    const tilt = new THREE.Group(); g.add(tilt);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.014, 0.6, 6), mat(COL.katsu)); stem.position.y = 0.3; tilt.add(stem);
    const leafMat = mat(COL.leaf, { side: THREE.DoubleSide });
    for (let i = 0; i < 7; i++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 4), leafMat);
      leaf.scale.set(1, 0.12, 0.38);
      const a = (i / 7) * Math.PI * 2 + q.id;
      leaf.position.set(Math.cos(a) * 0.1, 0.55 + (i % 2) * 0.05, Math.sin(a) * 0.1); leaf.rotation.y = -a; tilt.add(leaf);
    }
    const tape = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.01, 6, 16), mat(COL.nama));
    tape.rotation.x = Math.PI / 2; tape.position.y = 0.22; tape.visible = false; tilt.add(tape);
    const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.04, 6), mat(COL.hi)); stub.position.y = 0.02; stub.visible = false; g.add(stub);
    const pick = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.8, 8), flat(0, { visible: false })); pick.position.y = 0.4; tilt.add(pick);
    g.position.set(q.x, 0, q.z);
    return { g, tilt, tape, stub };
  }

  function makeMebuki(world) {
    const g = new THREE.Group();
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(R_M, R_M * 1.05, 0.08, 24), [barkMat, mat(COL.nama), mat(COL.nama)]);
    stump.position.y = 0.04; g.add(stump);
    const G = world.G, N = G.n * G.n;
    const soil = new THREE.Mesh(new THREE.PlaneGeometry(G.size * G.n, G.size * G.n), mat(COL.katsu, { roughness: 1 }));
    soil.rotation.x = -Math.PI / 2; soil.position.y = 0.005; g.add(soil);
    // 草：ます目ごとに細い葉を4本ずつ、少しずらして立てる
    const PER = 4;
    const blade = new THREE.ConeGeometry(0.018, 0.17, 3); blade.translate(0, 0.085, 0);
    const grass = new THREE.InstancedMesh(blade, mat(GROUND.mebuki), N * PER);
    const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), v4 = new THREE.Vector3(), s4 = new THREE.Vector3();
    let gs = 3; const grnd = () => (gs = (gs * 16807) % 2147483647) / 2147483647;
    const jit = Array.from({ length: N * PER }, () => [grnd() - 0.5, grnd() - 0.5, (grnd() - 0.5) * 0.7, (grnd() - 0.5) * 0.7, 0.7 + grnd() * 0.6]);
    const place = (w) => {
      for (let j = 0; j < G.n; j++) for (let i = 0; i < G.n; i++) {
        const k = j * G.n + i;
        for (let n = 0; n < PER; n++) {
          const [dx, dz, rx, rz, sc] = jit[k * PER + n], s = w.grass[k] ? sc : 0.0001;
          v4.set(G.x0 + (i + 0.5 + dx) * G.size, 0, G.z0 + (j + 0.5 + dz) * G.size);
          q4.setFromEuler(e4.set(rx, 0, rz)); s4.set(s, s, s);
          grass.setMatrixAt(k * PER + n, m4.compose(v4, q4, s4));
        }
      }
      grass.instanceMatrix.needsUpdate = true;
    };
    place(world); g.add(grass);
    const sp = world.sprouts.map((q) => { const s = sproutMesh(q); g.add(s.g); return s; });
    let last = '';
    return {
      group: g, fog: [20, 60],
      update(w) {
        topCam(w, 1.2, 1.25);
        const key = w.grass.map((x) => (x ? 1 : 0)).join('');
        if (key !== last) { place(w); last = key; }
        w.sprouts.forEach((q, i) => {
          const s = sp[i], sc = w.years > 1 ? 1 : 0.5;
          s.g.scale.setScalar(sc);
          s.tilt.visible = !q.cut; s.stub.visible = q.cut;
          s.tilt.rotation.z = -q.bend * 1.25 + (q.hit > 0 ? Math.sin(q.hit * 40) * 0.12 : 0);
          s.tape.visible = q.tagged;
        });
      },
      hit() { const id = findId(sp.filter((_, i) => !world.sprouts[i].cut).map((s) => s.g)); return groundHit(id); },
    };
  }

  // ================= 根元（受け口・追い口・倒れる） =================
  // 幹は「切った線より上」と「切り株」に分け、切り口の形の部分を描かない（discard）ことで、受け口と追い口を見せる
  function clipMat(color) {
    return new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uR: { value: R_M * 0.998 } },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'uniform vec3 uColor; uniform float uR; varying vec3 vW; void main(){ if (length(vW.xz) > uR) discard; gl_FragColor = vec4(uColor, 1.0);\n#include <colorspace_fragment>\n}',
      side: THREE.DoubleSide,
    });
  }

  function makeBase(world) {
    const g = new THREE.Group();
    const U = { uCutH: { value: 0 }, uR: { value: R_M }, uUd: { value: 0 }, uOh: { value: 0 }, uOd: { value: 0 } };
    const longTex = barkTex.clone(); longTex.repeat.set(1, 800 / CIRC_CM); longTex.needsUpdate = true;
    const cutMat = (mode) => {
      const m = new THREE.MeshStandardMaterial({ map: longTex, roughness: 0.95, side: THREE.DoubleSide });
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, U);
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = position;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
          varying vec3 vL; uniform float uCutH, uR, uUd, uOh, uOd;`)
          .replace('void main() {', `void main() {
          bool cut = false;
          ${mode === 0 ? `
          if (uUd > 0.0 && vL.y < uCutH) cut = true;
          float wx = -uR + uUd;
          if (uUd > 0.0 && vL.x < wx && vL.y > uCutH && vL.y < uCutH + (wx - vL.x) * 0.9) cut = true;
          if (uOd > 0.0 && vL.x > uR - uOd && abs(vL.y - uOh) < 0.0035) cut = true;` : `if (vL.y > uCutH) cut = true;`}
          if (cut) discard;`);
      };
      // 2つの材質は onBeforeCompile の文面が同じため、区別しないと描画の部品が使い回される
      m.customProgramCacheKey = () => 'urushi-cut-' + mode;
      return m;
    };
    const upperGeo = new THREE.CylinderGeometry(R_M, R_M, 8, 64, 40, true); upperGeo.translate(0, 4, 0);
    const pivot = new THREE.Group(); g.add(pivot);
    const upper = new THREE.Mesh(upperGeo, cutMat(0)); pivot.add(upper);
    // 切り株は上の幹と同じ形を使い、切った線より上を描かない（模様の継ぎ目が出ないように）
    const stump = new THREE.Mesh(upperGeo, cutMat(1)); g.add(stump);
    const top = new THREE.Mesh(new THREE.CircleGeometry(R_M, 40), mat(COL.nama)); top.rotation.x = -Math.PI / 2; top.visible = false; g.add(top);
    const sap = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.005, 8, 6), mat(COL.nama, { roughness: 0.3 }));
      const a = i * 1.1; d.position.set(Math.cos(a) * R_M * 0.6, 0.002, Math.sin(a) * R_M * 0.6); sap.add(d);
    }
    sap.visible = false; g.add(sap);
    const wedge = new THREE.Mesh(new THREE.BufferGeometry(), clipMat(0xD9CDB2)); g.add(wedge);
    const kerf = new THREE.Mesh(new THREE.BoxGeometry(1, 0.007, 2 * R_M), clipMat(COL.sumi)); g.add(kerf);
    const sawG = new THREE.Group();
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.012, 0.02), mat(COL.hi)); bar.position.x = -0.1; sawG.add(bar);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.08), mat(COL.ame)); body.position.x = -0.24; sawG.add(body);
    sawG.position.z = R_M + 0.02; g.add(sawG);
    let lastUd = -1;
    const camA = { p: new THREE.Vector3(0, 0.22, 0.62), l: new THREE.Vector3(0, 0.13, 0) };
    const camB = { p: new THREE.Vector3(-2.2, 2.6, 9.5), l: new THREE.Vector3(-2.8, 1.2, 0) };
    return {
      group: g, fog: [6, 30],
      update(w) {
        camera.fov = 40; camera.updateProjectionMatrix();
        const t = w.felled ? 0 : w.fall; // 切り口の場面では、切り株に寄って見せる
        upper.visible = !w.felled;
        camera.position.lerpVectors(camA.p, camB.p, t);
        camera.lookAt(tmp.lerpVectors(camA.l, camB.l, t));
        const uh = (w.uke.h || 0) / 100, ud = (w.uke.depth * w.D) / 100, od = (w.oi.depth * w.D) / 100, oh = (w.oi.h || 0) / 100;
        U.uCutH.value = w.uke.depth > 0 ? uh : 0; U.uUd.value = ud; U.uOd.value = od; U.uOh.value = oh;
        if (ud !== lastUd) {
          lastUd = ud;
          wedge.geometry.dispose();
          if (ud > 0) {
            const sh = new THREE.Shape();
            sh.moveTo(-R_M, uh); sh.lineTo(-R_M + ud, uh); sh.lineTo(-R_M, uh + ud * 0.9); sh.closePath();
            const geo = new THREE.ExtrudeGeometry(sh, { depth: 2 * R_M, bevelEnabled: false }); geo.translate(0, 0, -R_M);
            wedge.geometry = geo;
          } else wedge.geometry = new THREE.BufferGeometry();
        }
        kerf.visible = od > 0 && t === 0 && !w.felled;
        if (od > 0) { kerf.scale.x = od; kerf.position.set(R_M - od / 2, oh, 0); }
        wedge.visible = ud > 0 && t === 0 && !w.felled;
        // 倒れる：つる（受け口の奥の線）を軸に、左へ回る
        const hx = -R_M + ud;
        pivot.position.set(hx, uh, 0); upper.position.set(-hx, -uh, 0);
        pivot.rotation.z = t * Math.PI / 2 * 0.98;
        top.visible = sap.visible = w.felled; top.position.y = uh + 0.001; sap.position.y = uh;
        sawG.visible = !!w.sawing;
        if (w.sawing === 'uke') { sawG.position.set(-R_M + ud, uh, R_M + 0.02); sawG.scale.x = 1; } // 左から当てる
        if (w.sawing === 'oi') { sawG.position.set(R_M - od, oh, R_M + 0.02); sawG.scale.x = -1; } // 右から当てる
      },
      hit() { const p = onPlane(new THREE.Vector3(0, 0, 1), 0); return p ? { s: p.x * 100, h: p.y * 100 } : null; },
    };
  }

  // ================= 共通 =================
  function ensure(w) {
    const key = w.kind === 'top' ? w.key : w.kind;
    if (!groups[key]) {
      const maker = { trunk: makeTrunk, forest: makeForest, muki: makeMuki, fallen: makeFallen, mebuki: makeMebuki, base: makeBase }[key];
      groups[key] = maker(w);
      scene.add(groups[key].group);
    }
    if (current !== groups[key]) {
      for (const k in groups) groups[k].group.visible = groups[k] === groups[key];
      current = groups[key];
      scene.fog.near = current.fog[0]; scene.fog.far = current.fog[1];
    }
    return current;
  }

  function render(w, st) {
    if (st.season !== season) {
      season = st.season;
      scene.background.setHex(BG[season]); scene.fog.color.setHex(BG[season]);
      groundMat.color.setHex(GROUND[season]);
    }
    const c = ensure(w);
    c.update(w);
    renderer.render(scene, camera);
  }

  function hit(clientX, clientY) { if (!current) return null; setRay(clientX, clientY); return current.hit(); }

  // 場面が変わったら（伐採の片付けの束など）作り直す
  function reset(key) { if (groups[key]) { scene.remove(groups[key].group); if (current === groups[key]) current = null; delete groups[key]; } }
  function resetAll() { for (const k of Object.keys(groups)) reset(k); }

  return {
    resize, render, hit, reset, resetAll,
    orbit(dx) { if (current && current.orbit) current.orbit(dx); },
    canOrbit: () => !!(current && current.orbit),
    project: (u, v) => groups.trunk && groups.trunk.project(u, v),
    front() { if (groups.trunk) groups.trunk.front(); },
  };
}

// 3D版（立体）：場面の中身（world）を three.js で描き、指の位置を場面の座標に直して返す
// 場面の種類（trunk / walk / top / base）ごとに立体の組を作り、見えている組だけを描く。
// 材質・木・下草・遠景は view3d_mori.js。見た目の決まりは DESIGN.md 12章（写真に近づける）
import * as THREE from 'three';
import { PATCH, DIAMETER_CM, CIRC_CM, xOfU, uOfX } from './kaki.js';
import { createMori, isShared, lcg, IMAGES } from './view3d_mori.js';
export { IMAGES };

// 色はすべて DESIGN.md から（案内の印に使う。木や地面の色は view3d_mori.js）
const COL = { nama: 0xF1EBDD, katsu: 0x6B4A2B, ame: 0xA8692E, sumi: 0x2A2622, hi: 0x6E6358, shu: 0xB5442C, leaf: 0x4F6E3A };

const R_M = DIAMETER_CM / 2 / 100; // 幹の半径（m）

export function createView3D(container, imgs) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; // 影は、場面や季節が変わったときだけ計算し直す
  container.appendChild(renderer.domElement);
  const canvas = renderer.domElement;
  canvas.style.touchAction = 'none';
  canvas.style.display = 'block';
  // 描く細かさ：端末が重そうなら、自動で1段ずつ下げる
  const DPR = Math.min(window.devicePixelRatio || 1, 2), STEPS = [...new Set([DPR, Math.min(DPR, 1.5), Math.min(DPR, 1.15), Math.min(DPR, 0.85), 0.6])];
  let step = 0, fixed = false, slow = 0, count = 0, lastT = 0;
  renderer.setPixelRatio(STEPS[0]);

  const mori = createMori(imgs, Math.min(8, renderer.capabilities.getMaxAnisotropy()));
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xffffff, 8, 44);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 200);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x445533, 1); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1); scene.add(sun, sun.target);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.radius = 2.5;
  const SUN_DIR = new THREE.Vector3(-0.52, 1, 0.42).normalize();
  scene.add(mori.ground, mori.far);

  // 漆や雫に映り込む明るさ：上が明るく、下が暗い空
  {
    const es = new THREE.Scene();
    const g = new THREE.SphereGeometry(10, 24, 16), c = [], p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 10, n = 0.75 + 0.5 * Math.sin(p.getX(i) * 1.3) * Math.sin(p.getZ(i) * 1.1 + y * 4), k = y > 0 ? 0.25 + 2.6 * y * y * n : 0.12; c.push(k * 0.95, k, k * 0.82); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }); es.add(new THREE.Mesh(g, m));
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(es, 0.03).texture; pm.dispose(); g.dispose(); m.dispose();
  }

  const mat = (c, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, ...extra });
  const flat = (c, extra = {}) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false, fog: false, ...extra });
  const barkMat = mori.bark({ u: 1, v: 8, key: 'one' }); barkMat.userData.shared = true;
  const logMat = mori.bark({ u: 1, v: 4, moss: 0, base: -9, key: 'log' }); logMat.userData.shared = true; // 横たわる木と枝。根元の苔と影を付けない

  const groups = {};
  let current = null, season = null, W = 0, H = 0, env = null;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const plane = new THREE.Plane();
  const tmp = new THREE.Vector3();
  const last = { x: 0, y: 0, on: false }; // 指が最後に触れた所（道具を出す位置）

  function resize() {
    W = container.clientWidth; H = container.clientHeight;
    if (!W || !H) return;
    renderer.setSize(W, H, false);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    camera.aspect = W / Math.max(1, H); camera.updateProjectionMatrix();
    if (current && current.dirty) current.dirty();
  }
  function setShadow(x, z, half, y = 0) {
    sun.target.position.set(x, y, z); sun.position.copy(SUN_DIR).multiplyScalar(40).add(sun.target.position);
    const c = sun.shadow.camera; c.left = c.bottom = -half; c.right = c.top = half; c.near = 5; c.far = 75; c.updateProjectionMatrix();
    sun.shadow.normalBias = half / 400; renderer.shadowMap.needsUpdate = true;
  }
  const solid = (o) => { o.traverse((m) => { if (m.isMesh && m.material.type !== 'MeshBasicMaterial') m.castShadow = m.receiveShadow = true; }); return o; };

  function setRay(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
  }
  const onPlane = (normal, constant) => { plane.set(normal, constant); return ray.ray.intersectPlane(plane, tmp) ? tmp.clone() : null; };
  const findId = (objs) => { const h = ray.intersectObjects(objs, true)[0]; if (!h) return null; let o = h.object; while (o && o.userData.id == null) o = o.parent; return o ? o.userData.id : null; };

  // ================= 幹（漆掻き） =================
  // うしろの林だけを小さな画像に描き、ぼかして背景にする（近くを撮った写真のように、触る所へ目を向ける）
  const BLUR = {
    a: null, b: null, scene: new THREE.Scene(), cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    mat: new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null }, d: { value: new THREE.Vector2() } },
      vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform sampler2D t; uniform vec2 d; varying vec2 v; void main(){ vec3 c = vec3(0.0); float w = 0.0; for (int i = -7; i <= 7; i++) { float k = exp(-float(i * i) / 18.0); c += min(texture2D(t, v + d * float(i)).rgb, vec3(6.0)) * k; w += k; } gl_FragColor = vec4(c / w, 1.0); }' }),
  };
  BLUR.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), BLUR.mat));
  function blurBackground(hide) {
    const w = Math.max(8, Math.round((360 * W) / Math.max(W, H))), h = Math.max(8, Math.round((360 * H) / Math.max(W, H)));
    if (!BLUR.a || BLUR.a.width !== w || BLUR.a.height !== h) {
      for (const k of ['a', 'b']) { if (BLUR[k]) BLUR[k].dispose(); BLUR[k] = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: k === 'a' ? 4 : 0 }); }
    }
    const bg = scene.background; scene.background = env.skyC;
    for (const o of hide) o.visible = false;
    mori.far.visible = mori.ground.visible = true;
    renderer.setRenderTarget(BLUR.a); renderer.render(scene, camera);
    for (let n = 0; n < 2; n++) {
      BLUR.mat.uniforms.t.value = BLUR.a.texture; BLUR.mat.uniforms.d.value.set(1 / w, 0); renderer.setRenderTarget(BLUR.b); renderer.render(BLUR.scene, BLUR.cam);
      BLUR.mat.uniforms.t.value = BLUR.b.texture; BLUR.mat.uniforms.d.value.set(0, 1 / h); renderer.setRenderTarget(BLUR.a); renderer.render(BLUR.scene, BLUR.cam);
    }
    renderer.setRenderTarget(null);
    for (const o of hide) o.visible = true;
    scene.background = bg;
    return BLUR.a.texture;
  }

  // 傷の材質：削った所は赤茶、固まった漆は黒く光って下へ垂れ、溝は凹んで見える。傷の絵（kaki.js の scars）から毎回計算する
  function scarMaterial(tex) {
    const m = new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 0.0021, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    m.userData.uNew = { value: -9 };
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uNew = m.userData.uNew; // いま彫っている溝の高さ。ここには古い漆の垂れを付けない
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\n${mori.NOISE}
          float lumOf(vec3 c){ return dot(c, vec3(0.3, 0.59, 0.11)); }
          float oldAt(vec4 s){ return smoothstep(0.55, 0.9, s.a) * (1.0 - smoothstep(0.055, 0.085, lumOf(s.rgb))) * smoothstep(0.02, 0.04, s.r - s.b); }`)
        .replace('#include <bumpmap_pars_fragment>', 'uniform sampler2D bumpMap;\nuniform float uNew; float aged(sampler2D t, vec2 uv){ return abs(uv.y - uNew) < 0.05 ? 0.0 : oldAt(texture2D(t, uv)); }\nfloat lacq(sampler2D t, vec2 uv){ float k = aged(t, uv); float col = mn(vec2(uv.x * 150.0, 1.0)) * 0.6 + mn(vec2(uv.x * 46.0, uv.y * 14.0)) * 0.6; for (int i = 1; i <= 18; i++) { float q = float(i) / 18.0; k = max(k, aged(t, uv + vec2(0.0, 0.082 * q)) * smoothstep(q * 0.95, q * 0.95 - 0.25, col)); } return k; }\n'
          + 'float hOf(vec2 uv){ vec4 s = texture2D(bumpMap, uv); float L = lumOf(s.rgb); float dark = 1.0 - smoothstep(0.03, 0.17, L); return 1.0 - s.a * (0.22 + 0.78 * dark) + 0.07 * mn(uv * vec2(420.0, 90.0)) * s.a; }\n'
          + THREE.ShaderChunk.bumpmap_pars_fragment.replace('uniform sampler2D bumpMap;', '').replace(/texture2D\( bumpMap, ([^)]*) \)\.x/g, 'hOf( $1 )'))
        .replace('#include <map_fragment>', `
          vec4 sc = texture2D(map, vMapUv); float lq = lacq(map, vMapUv);
          float fiber = mn(vMapUv * vec2(330.0, 26.0)) * 0.6 + mn(vMapUv * vec2(90.0, 60.0)) * 0.4;
          vec3 wood = sc.rgb * vec3(0.98, 0.74, 0.52) * (0.62 + 0.72 * fiber);
          wood = mix(wood, vec3(0.17, 0.062, 0.026), smoothstep(0.5, 0.78, mf(vMapUv * vec2(9.0, 6.0))) * 0.5 * smoothstep(0.1, 0.2, lumOf(sc.rgb)));
          diffuseColor.rgb = mix(wood, vec3(0.011, 0.009, 0.010), lq);
          diffuseColor.a *= max(sc.a, lq * 0.97);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.86, 0.2 + 0.25 * mn(vMapUv * vec2(160.0, 90.0)), lq);');
    };
    m.customProgramCacheKey = () => 'urushi-scar';
    return m;
  }

  // 道具：刃の先を原点に、柄を右下の手前へ伸ばす（単位は m）
  function makeTools() {
    const steel = new THREE.MeshStandardMaterial({ color: 0x3a3936, metalness: 0.75, roughness: 0.42, side: THREE.DoubleSide });
    const edge = new THREE.MeshStandardMaterial({ color: 0xb9b6ae, metalness: 0.9, roughness: 0.25, side: THREE.DoubleSide });
    const wood = new THREE.MeshStandardMaterial({ color: 0x4a2f1c, roughness: 0.6 });
    const cord = new THREE.MeshStandardMaterial({ color: 0x1d1a18, roughness: 0.8 });
    const blade = (pts, m, t = 0.0012) => { const s = new THREE.Shape(); s.moveTo(...pts[0]); s.splineThru(pts.slice(1).map((p) => new THREE.Vector2(...p))); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelSize: 0.0004, bevelThickness: 0.0004, bevelSegments: 1, curveSegments: 8 }); return new THREE.Mesh(g, m); };
    const rod = (a, b, r0, r1, m) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, d.length(), 14), m); o.position.copy(A).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return o; };
    const grip = (x, y) => [rod([x, y, 0], [x + 0.012, y - 0.0075, 0.002], 0.0048, 0.0056, cord), rod([x + 0.011, y - 0.007, 0.002], [x + 0.105, y - 0.066, 0.02], 0.0056, 0.0066, wood)];
    const G = {};
    const add = (k, ...ms) => { const g = new THREE.Group(); g.add(...ms); g.visible = false; G[k] = g; };
    // カマ：弓なりの幅広い刃
    add('kama', blade([[-0.004, 0.001], [0.006, 0.008], [0.02, 0.005], [0.03, -0.008], [0.026, -0.012], [0.016, -0.004], [0.005, -0.002]], steel), blade([[-0.004, 0.001], [0.006, 0.0084], [0.019, 0.006], [0.018, 0.0046], [0.006, 0.0066]], edge, 0.0014), ...grip(0.027, -0.011));
    // カンナ：先が輪のように曲がった刃。メサシ：同じ道具の、もう一方の尖った刃
    const hook = () => { const c = new THREE.CatmullRomCurve3([[0.0005, 0.0015, 0.0015], [-0.0022, 0.0002, 0.001], [-0.0016, -0.0024, 0.002], [0.0025, -0.003, 0.003], [0.010, -0.002, 0.003], [0.022, -0.009, 0.002]].map((p) => new THREE.Vector3(...p))); return new THREE.Mesh(new THREE.TubeGeometry(c, 36, 0.0012, 8), steel); };
    const spike = () => blade([[0, 0], [0.012, 0.002], [0.024, -0.008], [0.02, -0.011], [0.01, -0.004]], steel);
    const turned = (m, x, y) => { m.geometry.translate(-x, -y, 0); m.scale.setScalar(0.85); m.rotation.z = -0.95; m.position.set(x, y, 0); return m; }; // 柄の付け根から、上へ向けて出す
    const sp = spike(); add('kanna', hook(), turned(sp, 0.022, -0.0095), ...grip(0.021, -0.0085));
    const hk = hook(); add('mesashi', spike(), turned(hk, 0.022, -0.009), ...grip(0.021, -0.009));
    // ヘラ：細く薄い刃。すくった漆がここに載る
    add('hera', blade([[-0.003, 0.0014], [0.01, 0.0016], [0.034, -0.012], [0.032, -0.016], [0.01, -0.003], [-0.002, -0.0012]], steel), ...grip(0.031, -0.0135));
    const blob = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), namaMat()); blob.visible = false; G.hera.add(blob); G.blob = blob;
    return G;
  }
  const namaMat = () => new THREE.MeshPhysicalMaterial({ color: 0xd8cdb4, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06, emissive: 0x6b5a3c, emissiveIntensity: 0.22, envMapIntensity: 1.3 });

  function makeTrunk(world) {
    const g = new THREE.Group(), back = new THREE.Group(), front = new THREE.Group(); g.add(back, front);
    const GY = -0.75; // うしろの地面の高さ。掻く所は地面から20〜30cmだが、草に隠れないよう林ごと下げて見せる
    const rnd = lcg(7), trees = [];
    for (let gz = -5; gz <= 5; gz++) for (let gx = -5; gx <= 5; gx++) {
      if (Math.abs(gx) + Math.abs(gz) < 1) continue;
      const near = Math.hypot(gx, gz) < 2.5;
      trees.push({ x: gx * 1.9 + (rnd() - 0.5) * 0.7, z: gz * 1.9 + (rnd() - 0.5) * 0.7, r: 0.085 + rnd() * 0.05, h: 5 + rnd() * 1.5, seed: gx * 31 + gz * 17 + 900, low: !near, kizu: world.kizu && near ? 4 : 0, gap: 0.36, size: 0.24, face: Math.atan2(-gx, -gz) });
    }
    let forest = null, forestHa = -1, forestKizu = null;
    const weeds = mori.weeds({ R: 7, per: 12, y0: GY, scale: 1.15 }); weeds.update(0, 0); back.add(weeds.group);
    const bush = mori.weeds({ R: 22, per: 2, y0: GY, scale: 2.0, from: 5 }); bush.update(0, 0); back.add(bush.group);

    // 幹：細かい凹凸を付けた筒。当たりの計算は、なめらかな筒で行う
    const geo = new THREE.CylinderGeometry(R_M, R_M, 1.6, 128, 160, true), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getX(i), p.getZ(i)), y = p.getY(i), k = Math.max(0, Math.abs(a) - 0.95), r = R_M * (1 + Math.min(1, k * 3) * (0.022 * Math.sin(a * 6 + y * 21) + 0.018 * Math.sin(a * 11 - y * 57) + 0.012 * Math.sin(y * 140 + a * 4))); p.setXYZ(i, Math.sin(a) * r, y, Math.cos(a) * r); }
    const u = geo.attributes.uv; geo.computeVertexNormals();
    { const n = geo.attributes.normal, w = 129; for (let j = 0; j <= 160; j++) { const a = j * w, b = a + 128, x = n.getX(a) + n.getX(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, z); n.setXYZ(a, x / l, 0, z / l); n.setXYZ(b, x / l, 0, z / l); } }
    const workMat = mori.bark({ u: 1, v: 160 / CIRC_CM, n: 0.85, moss: 0.7, base: -0.6, key: 'work' });
    workMat.color.setHex(0xe9ebec);
    const trunk = new THREE.Mesh(geo, workMat); trunk.position.y = 0.25; front.add(trunk);
    const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(R_M, R_M, 3, 96, 1, true), flat(0)); hitMesh.position.y = 1.5; hitMesh.updateMatrixWorld(true);

    const ph = (PATCH.vTop - PATCH.vBottom) / 100, py = (PATCH.vTop + PATCH.vBottom) / 200;
    const skin = (r, m, o) => { const x = new THREE.Mesh(new THREE.CylinderGeometry(R_M * r, R_M * r, ph, 96, 1, true, -Math.PI / 2, Math.PI), m); x.position.y = py; x.renderOrder = o; front.add(x); return x; };
    const ct = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t; };
    const scarTex = ct(world.scars), guideTex = ct(world.guide());
    const scarMat = scarMaterial(scarTex); skin(1.002, scarMat, 1);
    skin(1.006, flat(0xffffff, { map: guideTex, transparent: true, depthWrite: false }), 2);
    const MAX = 160, drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 18, 12), namaMat(), MAX); drops.count = 0; drops.frustumCulled = false; front.add(drops);
    const tools = makeTools(); for (const k of ['kama', 'kanna', 'mesashi', 'hera']) front.add(tools[k]);
    // 手元を照らす光：左上から斜めに当てて、溝と樹皮の凹凸を出す
    const key = new THREE.DirectionalLight(0xffffff, 1); key.position.set(-1.3, 1.5, 1.0); key.target.position.set(0, 0.25, 0); front.add(key, key.target);

    const st = { yaw: 0, focusY: 0.25 }; let bgKey = '', gk = null, bg = null, tx = 0, ty = 0;
    const cNama = new THREE.Color(COL.nama), cKatsu = new THREE.Color(COL.katsu), c = new THREE.Color();
    return {
      group: g, fog: [2.5, 15],
      dirty() { bgKey = ''; },
      update(w, sv) {
        const kizu = season === 'seika' || season === 'aki';
        if (forestHa !== env.ha || forestKizu !== kizu) {
          if (forest) { back.remove(forest); release(forest); }
          forestHa = env.ha; forestKizu = kizu;
          forest = mori.stand(trees.map((t) => ({ ...t, kizu: kizu && !t.low ? 4 : 0 })), env.ha, GY, { u: 2, v: 11 }); back.add(forest);
          setShadow(0, 0, 9, GY); bgKey = '';
        }
        mori.ground.position.y = GY;
        st.focusY += (w.focusV / 100 - st.focusY) * 0.08;
        camera.fov = 32; camera.updateProjectionMatrix();
        // 幹に寄せて、溝と枠を大きく見せる（#145。2026-12-05 0.36 から寄せた）
        camera.position.set(Math.sin(st.yaw) * 0.29, st.focusY + 0.02, Math.cos(st.yaw) * 0.29);
        camera.lookAt(0, st.focusY, 0); camera.updateMatrixWorld();
        const bk = [st.yaw.toFixed(3), W, H, season].join();
        if (bk !== bgKey) { bgKey = bk; bg = blurBackground([front]); }
        back.visible = false; mori.ground.visible = mori.far.visible = false; scene.background = bg;
        key.color.copy(sun.color); key.intensity = sun.intensity * 0.62; key.position.set(-1.3, 1.5, 1.0).applyAxisAngle(THREE.Object3D.DEFAULT_UP, st.yaw * 0.6);
        scarTex.needsUpdate = true; scarMat.userData.uNew.value = (w.newV - PATCH.vBottom) / (PATCH.vTop - PATCH.vBottom);
        if (w.guideKey !== gk) { gk = w.guideKey; guideTex.needsUpdate = true; }
        let n = 0;
        for (const d of w.drops()) {
          if (d.r <= 0.01 || n >= MAX - 2) continue;
          const a = (xOfU(uOfX(d.x)) / CIRC_CM) * 2 * Math.PI, r = d.r / 100, sx = Math.sin(a), sz = Math.cos(a);
          c.copy(cNama).lerp(cKatsu, d.brown);
          const put = (v, rx, ry, rz) => { mori.setE(drops, n, sx * R_M * 1.002, v / 100, sz * R_M * 1.002, rx, ry, rz, 0, a, 0); drops.setColorAt(n++, c); };
          put(d.v, r * 0.74, r * 0.96, r * 0.5);
          if (d.v0 - d.v < 0.12) put(d.v0, r * 1.15, r * 0.34, r * 0.3); // 溝に沿ってにじんだ分
          if (d.v0 - d.v > 0.1) put((d.v0 + d.v) / 2, r * 0.3, (d.v0 - d.v) / 200 + r * 0.4, r * 0.2); // 流れた跡
        }
        drops.count = n; drops.instanceMatrix.needsUpdate = true; if (drops.instanceColor) drops.instanceColor.needsUpdate = true;
        // 道具：触れている間と、漆を運んでいる間だけ指の先に出す
        const show = last.on && (w.down || w.load > 0) ? (w.load > 0 ? 'hera' : w.tool) : null;
        for (const k of ['kama', 'kanna', 'mesashi', 'hera']) tools[k].visible = k === show;
        if (show) {
          setRay(last.x, last.y);
          const h = ray.intersectObject(hitMesh, false)[0], q = h ? h.point : onPlane(new THREE.Vector3(Math.sin(st.yaw), 0, Math.cos(st.yaw)), -R_M);
          if (q) { const o = tools[show]; o.position.copy(q).multiply(tmp.set(1.03, 1, 1.03)); o.rotation.set(0, Math.max(-0.7, Math.min(0.7, Math.atan2(q.x, q.z))) * 0.8, 0); }
          tools.blob.visible = w.load > 0; const s = 0.0018 + Math.min(0.002, w.load * 0.0007); tools.blob.scale.set(s * 1.9, s * 0.8, s); tools.blob.position.set(0.006, 0.001 + s * 0.4, 0.002); tools.blob.material.color.copy(cNama);
        }
      },
      leave() { mori.ground.position.y = 0; mori.ground.visible = mori.far.visible = true; scene.background = env.skyC; back.visible = true; },
      free() { hitMesh.geometry.dispose(); hitMesh.material.dispose(); },
      hit() {
        const h = ray.intersectObject(hitMesh, false)[0];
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

  // ================= 歩ける林（山入り・木を選ぶ）：自分の目線 =================
  // 歩ける林の幹は、実際の太さの3.4倍で描く（細すぎて頼りなく見えたため。どの木にも同じ倍率。2026-11-26 ユーザー指示で1.7倍→3.4倍）
  const TRUNK_LOOK = 3.4;
  function makeWalk(world) {
    const g = new THREE.Group();
    const N = world.trees.length;
    // 選べる木（中央の林）と、そのまわりに同じ3m間隔で続く木（奥行きのため。選べない）
    const trees = world.trees.map((t) => ({ x: t.x, z: t.z, r: t.r * TRUNK_LOOK, h: 4.3 + t.d * 0.16, seed: t.id + 1, kizu: t.bark === 'kizu' ? 2 : 0, gap: 0.55, size: 0.42, face: t.id * 2.4 }));
    for (let gz = -24; gz <= 24; gz += 3) for (let gx = -24; gx <= 24; gx += 3) {
      if (Math.abs(gx) <= 12 && Math.abs(gz) <= 12) continue;
      const r = lcg((gx + 60) * 971 + (gz + 60) * 37); r();
      trees.push({ x: gx + (r() - 0.5) * 0.16, z: gz + (r() - 0.5) * 0.16, r: (0.02 + r() * 0.03) * TRUNK_LOOK, h: 4.4 + r() * 1.2, seed: (gx + 60) * 53 + gz + 60, low: true });
    }
    g.add(mori.stand(trees, env.ha, 0, { u: 2, v: 5 }));
    const weeds = mori.weeds({ R: 10, per: 9 }); g.add(weeds.group);
    const far = mori.weeds({ R: 26, per: 2, scale: 2.1, from: 8 }); g.add(far.group); // 遠くは大きめの茂みで埋め、奥の境目を隠す
    setShadow(0, 0, 21);
    // 歩く先の印・調べている木の輪・調べた木の目印（草に隠れない高さに出す）
    const ringGeo = new THREE.RingGeometry(0.28, 0.33, 48);
    const lookRing = new THREE.Mesh(ringGeo, flat(COL.nama, { side: THREE.DoubleSide })); lookRing.rotation.x = -Math.PI / 2; lookRing.position.y = 0.4; g.add(lookRing);
    const tapeMat = mat(COL.nama, { side: THREE.DoubleSide, roughness: 0.7 });
    const marks = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 0.05, 28, 1, true), tapeMat, N);
    marks.count = 0; g.add(marks);
    const dest = new THREE.Mesh(new THREE.RingGeometry(0.15, 0.21, 32), flat(COL.nama, { side: THREE.DoubleSide })); dest.rotation.x = -Math.PI / 2; dest.position.y = 0.4; g.add(dest);
    camera.rotation.order = 'YXZ';
    let lastChecked = -1;
    return {
      group: g, fog: [7, 40],
      update(w) {
        weeds.update(w.me.x, w.me.z); far.update(w.me.x, w.me.z);
        mori.far.position.x = w.me.x; mori.far.position.z = w.me.z;
        // 縦長の画面でも横に約55度見えるよう、縦の見える範囲を広げる（横長の画面は60度のまま）
        const hf = (55 * Math.PI) / 180;
        camera.fov = Math.min(85, Math.max(60, (2 * Math.atan(Math.tan(hf / 2) / camera.aspect) * 180) / Math.PI)); camera.updateProjectionMatrix();
        camera.position.set(w.me.x, 1.55, w.me.z);
        camera.rotation.set(-0.08, w.yaw, 0);
        lookRing.visible = w.look != null;
        if (w.look != null) { const t = w.trees[w.look]; lookRing.position.x = t.x; lookRing.position.z = t.z; const sc = Math.max(1, (t.r * TRUNK_LOOK + 0.05) / 0.28); lookRing.scale.set(sc, sc, 1); } // 太く描いた幹より輪が内側にならないよう広げる
        dest.visible = !!w.target;
        if (w.target) { dest.position.x = w.target.x; dest.position.z = w.target.z; }
        if (w.checked.size !== lastChecked) {
          // 調べた木に、目印のテープ（幹の胸の高さの輪）を巻いて見せる
          lastChecked = w.checked.size; let n = 0;
          for (const id of w.checked) { const t = w.trees[id]; const p = mori.at(trees[id], 1.3); mori.setE(marks, n++, p.x, 1.3, p.z, p.r * 1.07, 1, p.r * 1.07); }
          marks.count = n; marks.instanceMatrix.needsUpdate = true; marks.computeBoundingSphere();
        }
      },
      leave() { mori.far.position.x = mori.far.position.z = 0; },
      hit() {
        // 木は「半径0.28m・高さ2.6mの縦の筒」とみなし、指の線が最初に当たる木を自分で計算する
        const o = ray.ray.origin, d = ray.ray.direction;
        const a2 = d.x * d.x + d.z * d.z;
        let best = null, bt = Infinity;
        if (a2 > 1e-8) for (const t of world.trees) {
          const ox = o.x - t.x, oz = o.z - t.z, R = Math.max(0.28, t.r * TRUNK_LOOK + 0.05); // 太く描いた幹は、見えている幅で叩ける
          if (ox * ox + oz * oz < 0.36) continue; // 自分のすぐ横の木は叩く対象にしない
          const b2 = ox * d.x + oz * d.z, c2 = ox * ox + oz * oz - R * R;
          const disc = b2 * b2 - a2 * c2;
          if (disc < 0) continue;
          const tt = (-b2 - Math.sqrt(disc)) / a2;
          if (tt <= 0 || tt >= bt) continue;
          const y = o.y + d.y * tt;
          if (y < 0 || y > 2.6) continue;
          bt = tt; best = t;
        }
        if (best) return { x: best.x, z: best.z, id: best.id };
        const p = onPlane(new THREE.Vector3(0, 1, 0), 0);
        if (!p || p.distanceTo(camera.position) > 30) return null;
        return { x: p.x, z: p.z };
      },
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

  // 冬の木：幹と、葉の落ちた枝
  const stick = new THREE.CylinderGeometry(0.35, 1, 1, 6, 1, true); stick.translate(0, 0.5, 0); stick.userData.shared = true;
  function bareTreeMesh(o, hgt) {
    const r = o.d / 200, g = new THREE.Group(), q = lcg(Math.round((o.x + 40) * 97 + (o.z + 40) * 13)); g.position.set(o.x, 0, o.z);
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 1.12, hgt * 0.72, 12, 1, true).translate(0, hgt * 0.36, 0), barkMat));
    const B = 16, im = new THREE.InstancedMesh(stick, barkMat, B * 3), up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), p = new THREE.Vector3(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(); let n = 0;
    for (let i = 0; i < B; i++) {
      const y = hgt * (0.38 + 0.34 * (i / B)), a = i * 2.4 + q(), L = hgt * (0.3 - 0.12 * (i / B)) * (0.7 + q() * 0.5), w = r * 0.34;
      d.set(Math.cos(a), 0.75 + q() * 0.6, Math.sin(a)).normalize(); im.setMatrixAt(n++, M.compose(p.set(0, y, 0), Q.setFromUnitVectors(up, d), new THREE.Vector3(w, L, w)));
      const e = p.clone().addScaledVector(d, L * 0.6);
      for (const s of [0.8, -0.7]) { const f = new THREE.Vector3(Math.cos(a + s), 0.8 + q() * 0.5, Math.sin(a + s)).normalize(); im.setMatrixAt(n++, M.compose(e, Q.setFromUnitVectors(up, f), new THREE.Vector3(w * 0.45, L * 0.6, w * 0.45))); }
    }
    im.computeBoundingSphere(); g.add(im); return solid(g);
  }
  function stumpMesh(h) { const m = new THREE.Mesh(new THREE.CylinderGeometry(R_M, R_M * 1.12, h, 40), [barkMat, new THREE.MeshStandardMaterial({ map: mori.rings, roughness: 0.75 }), barkMat]); m.position.y = h / 2; m.castShadow = m.receiveShadow = true; return m; }

  function makeMuki(world) {
    const g = new THREE.Group();
    for (const o of world.others) g.add(bareTreeMesh(o, world.treeH));
    const zone = new THREE.Mesh(new THREE.RingGeometry(world.zoneR - 0.12, world.zoneR + 0.12, 96), flat(COL.hi, { side: THREE.DoubleSide }));
    zone.rotation.x = -Math.PI / 2; zone.position.y = 0.02; g.add(zone);
    // 開いている向き（2つ）を薄い扇形で、置き場を四角い枠で見せる
    for (const gp of world.gaps || []) {
      const fan = new THREE.Mesh(new THREE.CircleGeometry(world.treeH * 1.15, 24, gp.from, gp.to - gp.from), flat(0x5f6a72, { transparent: true, opacity: 0.32, side: THREE.DoubleSide }));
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
    setShadow(0, 0, 20);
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
    const m = logMat;
    for (let i = 0; i < 7; i++) {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.025, 1.1, 5), m);
      s.rotation.z = Math.PI / 2; s.rotation.y = (i - 3) * 0.08; s.position.set(0, 0.05 + (i % 3) * 0.04, (i - 3) * 0.05); b.add(s);
    }
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.02, 6, 16), mat(COL.katsu));
    band.rotation.y = Math.PI / 2; band.position.y = 0.09; b.add(band);
    const pick = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 0.8), flat(0, { visible: false })); b.add(pick);
    return solid(b);
  }

  function makeFallen(world) {
    const g = new THREE.Group();
    for (const o of world.others) g.add(bareTreeMesh(o, world.treeH));
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.03, R_M, 7.7, 24, 4), logMat);
    log.rotation.z = -Math.PI / 2; const lg = new THREE.Group(); log.position.set(0.3 + 7.7 / 2, R_M, 0); lg.add(log);
    log.castShadow = log.receiveShadow = true; lg.rotation.y = -world.dir; g.add(lg);
    g.add(stumpMesh(0.1));
    const p = world.pile, fm = flat(COL.sumi);
    for (const [x, z, w, d] of [[p.x, p.z - p.r, 2 * p.r, 0.06], [p.x, p.z + p.r, 2 * p.r, 0.06], [p.x - p.r, p.z, 0.06, 2 * p.r], [p.x + p.r, p.z, 0.06, 2 * p.r]]) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, d), fm); e.position.set(x, 0.02, z); g.add(e);
    }
    const bs = {};
    for (const b of world.bundles) { const m = bundleMesh(); m.userData.id = b.id; g.add(m); bs[b.id] = m; }
    setShadow(0, 0, 12);
    let moved = '';
    return {
      group: g, fog: [150, 300],
      update(w) {
        topCam(w, 1.45, 1.0);
        const mk = w.bundles.map((b) => [b.x.toFixed(1), b.z.toFixed(1), b.carried]).join() + w.grab; if (mk !== moved) { moved = mk; renderer.shadowMap.needsUpdate = true; }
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
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.013, 0.72, 8), mat(0x7a5a34)); stem.position.y = 0.36; tilt.add(stem);
    // 芽の葉は赤みのある若い色。草と見分けられるようにする
    const buds = mori.leafMat.clone(); buds.userData = {}; buds.onBeforeCompile = mori.leafMat.onBeforeCompile; buds.customProgramCacheKey = mori.leafMat.customProgramCacheKey; buds.color.setRGB(1.7, 1.2, 0.75);
    for (let i = 0; i < 9; i++) { // 羽状の葉を、茎の上の方に互い違いに付ける
      const leaf = new THREE.Mesh(mori.G.leaf, buds), a = i * 2.4 + q.id, h = new THREE.Group();
      leaf.rotation.y = Math.PI; leaf.position.z = 0.2; h.add(leaf); // 葉の付け根を茎に合わせる
      h.position.y = 0.3 + i * 0.036; h.rotation.set(-0.5 + i * 0.045, a, 0, 'YXZ'); h.scale.setScalar(0.95 - i * 0.035); tilt.add(h);
    }
    const tape = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.016, 8, 18), mat(COL.nama));
    tape.rotation.x = Math.PI / 2; tape.position.y = 0.68; // 葉に隠れないよう、茎の先に巻く
    tape.visible = false; tilt.add(tape);
    const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.04, 6), mat(COL.hi)); stub.position.y = 0.02; stub.visible = false; g.add(stub);
    const pick = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.8, 8), flat(0, { visible: false })); pick.position.y = 0.4; tilt.add(pick);
    g.position.set(q.x, 0, q.z);
    solid(g); return { g, tilt, tape, stub };
  }

  function makeMebuki(world) {
    const g = new THREE.Group();
    g.add(stumpMesh(0.08));
    const G = world.G, N = G.n * G.n;
    // 草：ます目ごとに、葉の広い草と細い草を少しずらして立てる。まわりは刈らない草で囲む
    const PER = 2;
    const kinds = [mori.G.broadLow, mori.G.grassLow].map((geo) => { const m = new THREE.InstancedMesh(geo, mori.weedMat, N * PER); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; g.add(m); return m; });
    const x1 = G.x0 + G.size * G.n, z1 = G.z0 + G.size * G.n;
    const around = mori.weeds({ R: 5, per: 26, scale: 0.55, lean: true, skip: (x, z) => x > G.x0 - 0.12 && x < x1 + 0.12 && z > G.z0 - 0.12 && z < z1 + 0.12 }); around.update(0, 0); g.add(around.group);
    const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), v4 = new THREE.Vector3(), s4 = new THREE.Vector3();
    let gs = 3; const grnd = () => (gs = (gs * 16807) % 2147483647) / 2147483647;
    const jit = Array.from({ length: N * PER }, () => [grnd() - 0.5, grnd() - 0.5, (grnd() - 0.5) * 0.7, (grnd() - 0.5) * 0.7, 0.7 + grnd() * 0.6]);
    const place = (w) => {
      for (let j = 0; j < G.n; j++) for (let i = 0; i < G.n; i++) {
        const k = j * G.n + i;
        for (let n = 0; n < PER; n++) {
          const [dx, dz, rx, rz, sc] = jit[k * PER + n], s = w.grass[k] ? sc : 0.0001;
          v4.set(G.x0 + (i + 0.5 + dx) * G.size, 0, G.z0 + (j + 0.5 + dz) * G.size);
          q4.setFromEuler(e4.set(rx * 0.4, jit[k * PER + n][4] * 40, rz * 0.4)); s4.setScalar(s * 0.34);
          const own = (k * 7 + n * 3) % 5 < 3 ? 0 : 1; kinds[own].setMatrixAt(k * PER + n, m4.compose(v4, q4, s4)); kinds[1 - own].setMatrixAt(k * PER + n, m4.makeScale(0, 0, 0));
        }
      }
      for (const m of kinds) m.instanceMatrix.needsUpdate = true;
      renderer.shadowMap.needsUpdate = true;
    };
    place(world);
    const sp = world.sprouts.map((q) => { const s = sproutMesh(q); g.add(s.g); return s; });
    let last = '', sk = '';
    setShadow(0, 0, 3.2);
    return {
      group: g, fog: [20, 60],
      update(w) {
        const k2 = w.sprouts.map((q) => [q.cut, q.tagged, q.bend.toFixed(1)]).join() + w.years; if (k2 !== sk) { sk = k2; renderer.shadowMap.needsUpdate = true; }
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
    const cutMat = (mode) => {
      // 2つの材質は中身が少し違うため、key を分けて描画の部品が使い回されないようにする
      return mori.bark({ u: 1, v: 800 / CIRC_CM, n: 1.0, moss: 0.35, side: THREE.DoubleSide, key: 'cut' + mode, extra: (sh) => {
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
      } });
    };
    const upperGeo = new THREE.CylinderGeometry(R_M, R_M, 8, 64, 40, true); upperGeo.translate(0, 4, 0);
    const pivot = new THREE.Group(); g.add(pivot);
    const upper = new THREE.Mesh(upperGeo, cutMat(0)); pivot.add(upper);
    // 葉の落ちた枝と、この一年の掻き跡
    const crown = bareTreeMesh({ x: 0, z: 0, d: 11 }, 9); crown.children[0].visible = false; upper.add(crown);
    upper.add(mori.scars([{ x: 0, z: 0, r: R_M * 1.06, h: 60, turn: 0, seed: 3, kizu: 5, gap: 0.42, size: 0.22, face: 0.25 }], 0.12));
    // 根元に寄った落ち葉と土
    const mound = new THREE.Mesh(new THREE.LatheGeometry([[0.24, -0.004], [0.13, 0.003], [0.09, 0.009], [R_M * 1.12, 0.017], [R_M * 0.96, 0.028]].map((p) => new THREE.Vector2(...p)), 48), mori.ground.material); mound.receiveShadow = true;
    { const p = mound.geometry.attributes.position, t = mound.geometry.attributes.uv; for (let i = 0; i < p.count; i++) t.setXY(i, (p.getX(i) + 72) / 144, (72 - p.getZ(i)) / 144); } g.add(mound);
    // まわりの冬の林
    const wr = lcg(41), ts = [];
    for (let gz = -5; gz <= 2; gz++) for (let gx = -6; gx <= 5; gx++) { if (Math.abs(gx) < 2 && gz > -2) continue; if (gx < 0 && gz >= -1) continue; ts.push({ x: gx * 2.6 + (wr() - 0.5) * 0.5, z: gz * 2.6 + (wr() - 0.5) * 0.5, r: 0.09 + wr() * 0.05, h: 5.5 + wr() * 2, seed: gx * 13 + gz * 7 + 200, low: Math.hypot(gx, gz) > 3, kizu: Math.hypot(gx, gz) < 3.2 && wr() < 0.4 ? 3 : 0, face: wr() * 6 }); }
    g.add(mori.stand(ts, env.ha, 0, { u: 2, v: 5 })); setShadow(-2, -1, 12);
    // 切り株は上の幹と同じ形を使い、切った線より上を描かない（模様の継ぎ目が出ないように）
    const stump = new THREE.Mesh(upperGeo, cutMat(1)); g.add(stump); upper.castShadow = stump.receiveShadow = upper.receiveShadow = true;
    const top = new THREE.Mesh(new THREE.CircleGeometry(R_M, 40), new THREE.MeshStandardMaterial({ map: mori.rings, roughness: 0.75 })); top.rotation.x = -Math.PI / 2; top.visible = false; g.add(top);
    const sap = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.005, 8, 6), namaMat());
      const a = i * 1.1; d.position.set(Math.cos(a) * R_M * 0.6, 0.002, Math.sin(a) * R_M * 0.6); sap.add(d);
    }
    sap.visible = false; g.add(sap);
    const wedge = new THREE.Mesh(new THREE.BufferGeometry(), clipMat(0xD9CDB2)); g.add(wedge);
    const kerf = new THREE.Mesh(new THREE.BoxGeometry(1, 0.007, 2 * R_M), clipMat(COL.sumi)); g.add(kerf);
    const sawG = new THREE.Group();
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.012, 0.02), new THREE.MeshStandardMaterial({ color: 0x8b8a86, metalness: 0.85, roughness: 0.35 })); bar.position.x = -0.1; sawG.add(bar);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.08), mat(COL.ame, { roughness: 0.45 })); body.position.x = -0.24; sawG.add(body);
    sawG.position.z = R_M + 0.02; g.add(sawG);
    let lastUd = -1, lastT = -1;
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
        const sk = t + ud * 7 + (w.felled ? 9 : 0); if (sk !== lastT) { lastT = sk; renderer.shadowMap.needsUpdate = true; }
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
      const maker = { trunk: makeTrunk, walk: makeWalk, muki: makeMuki, fallen: makeFallen, mebuki: makeMebuki, base: makeBase }[key];
      groups[key] = maker(w);
      scene.add(groups[key].group);
    }
    if (current !== groups[key]) {
      for (const k in groups) groups[k].group.visible = groups[k] === groups[key];
      if (current && current.leave) current.leave();
      current = groups[key]; renderer.shadowMap.needsUpdate = true;
      scene.fog.near = current.fog[0]; scene.fog.far = current.fog[1];
    }
    return current;
  }

  // 重い端末では、描く細かさを1段ずつ下げる（40コマの平均で決める。下げるだけで、戻さない）
  function pace() {
    const t = performance.now(), d = t - lastT; lastT = t;
    if (fixed || d > 500 || step >= STEPS.length - 1) return;
    slow += d; if (++count < 40) return;
    if (slow / count > 30) { renderer.setPixelRatio(STEPS[++step]); resize(); }
    slow = count = 0;
  }

  function render(w, st) {
    if (!W || !H) return;
    pace();
    if (st.season !== season) {
      season = st.season; env = mori.setSeason(season); env.skyC = env.skyC || new THREE.Color(env.sky);
      scene.background = env.skyC; scene.fog.color.setHex(env.fog);
      hemi.color.setHex(env.hemi); hemi.groundColor.setHex(env.under); hemi.intensity = env.hemiI;
      sun.color.setHex(env.sun); sun.intensity = env.sunI; scene.environmentIntensity = env.env; renderer.toneMappingExposure = env.expo;
      renderer.shadowMap.needsUpdate = true; if (current && current.dirty) current.dirty();
    }
    const c = ensure(w);
    c.update(w, st);
    renderer.render(scene, camera);
  }

  function hit(clientX, clientY) { if (!current) return null; last.x = clientX; last.y = clientY; last.on = true; setRay(clientX, clientY); return current.hit(); }

  // 場面が変わったら（伐採の片付けの束など）作り直す
  // 場面を外すときに、その場面だけで使った形・材質・画像を解放する（練習をくり返しても記憶が増え続けないように）
  // ほかの場面と共有しているもの（userData.shared の印）は解放しない
  function release(obj) {
    obj.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      if (o.geometry && !isShared(o.geometry)) o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) {
        if (isShared(m)) continue;
        for (const k of ['map', 'bumpMap', 'normalMap']) if (m[k] && !isShared(m[k])) m[k].dispose();
        m.dispose();
      }
    });
  }
  function reset(key) {
    if (!groups[key]) return;
    if (current === groups[key] && current.leave) current.leave();
    scene.remove(groups[key].group); if (groups[key].free) groups[key].free();
    release(groups[key].group);
    if (current === groups[key]) current = null;
    delete groups[key];
  }
  function resetAll() { for (const k of Object.keys(groups)) reset(k); }

  return {
    resize, render, hit, reset, resetAll,
    orbit(dx) { if (current && current.orbit) current.orbit(dx); },
    canOrbit: () => !!(current && current.orbit),
    project: (u, v) => groups.trunk && groups.trunk.project(u, v),
    // 確認用：いま描画装置に載っている形・画像の数
    memory: () => ({ ...renderer.info.memory, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
    // 確認用：描く細かさを固定する（撮影・点検のとき）
    quality(q) { fixed = true; renderer.setPixelRatio(q); resize(); },
    pixelRatio: () => renderer.getPixelRatio(),
    // 確認用：世界の位置（m）→ 画面の位置
    projectWorld(x, y, z) { const p = new THREE.Vector3(x, y, z).project(camera); const r = canvas.getBoundingClientRect(); return [r.left + ((p.x + 1) / 2) * r.width, r.top + ((1 - p.y) / 2) * r.height, p.z]; },
    front() { if (groups.trunk) groups.trunk.front(); },
  };
}

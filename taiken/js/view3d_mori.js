// 立体の材料と林：樹皮・葉・地面の材質、木と下草の並べ方、遠景、光。決まりは DESIGN.md 12章
// 画像はすべて tools/make_3d_sozai.py が計算で作ったもの（写真は使っていない）
import * as THREE from 'three';

export const IMAGES = ['kawa_c', 'kawa_n', 'ji_c', 'ji_n', 'ha', 'enkei', 'kizuato'];

// 季節ごとの光と色。tint・amt：葉と草の緑をその色へ寄せる強さ、snow：雪、ha：葉の量（0〜1）
export const SEASON = {
  shoka: { sky: 0xdfe8cc, fog: 0x86a06a, sun: 0xfff0cf, sunI: 4.6, hemi: 0xdcebc6, under: 0x4b5a30, hemiI: 1.25, env: 0.45, tint: 0xffffff, amt: 0, snow: 0, ha: 1, expo: 1.0 },
  seika: { sky: 0xb9cf9c, fog: 0x57733f, sun: 0xffeabf, sunI: 5.4, hemi: 0xb9d6a0, under: 0x33451f, hemiI: 0.95, env: 0.38, tint: 0x8fb562, amt: 0.35, snow: 0, ha: 1, expo: 0.92 },
  aki: { sky: 0xefe2c4, fog: 0xc0a071, sun: 0xffd9a0, sunI: 5.0, hemi: 0xf0dcb4, under: 0x6b4a2b, hemiI: 1.2, env: 0.45, tint: 0xf2a33c, amt: 0.82, snow: 0, ha: 0.8, expo: 1.0 },
  fuyu: { sky: 0xe6e7e6, fog: 0xd3d5d4, sun: 0xfff4e4, sunI: 3.0, hemi: 0xe9edf2, under: 0xb9b6b0, hemiI: 1.7, env: 0.5, tint: 0xc09a68, amt: 0.95, snow: 1, ha: 0, expo: 0.95 },
  mebuki: { sky: 0xe6eed2, fog: 0xb2c48c, sun: 0xfff3d6, sunI: 4.8, hemi: 0xe4efcc, under: 0x5a5a34, hemiI: 1.3, env: 0.45, tint: 0xd6e86a, amt: 0.4, snow: 0, ha: 0.55, expo: 1.0 },
};

const share = (o) => { o.userData.shared = true; return o; };
export const isShared = (o) => !!(o && o.userData && o.userData.shared);
export const lcg = (s) => { let v = (s % 2147483646) + 1; return () => (v = (v * 16807) % 2147483647) / 2147483647; };

export function createMori(imgs, aniso) {
  const tex = (name, color, repeat = true) => {
    const t = share(new THREE.Texture(imgs[name]));
    t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = aniso; t.needsUpdate = true; return t;
  };
  const T = { kawa: tex('kawa_c', true), kawaN: tex('kawa_n'), ji: tex('ji_c', true), jiN: tex('ji_n'), ha: tex('ha', true, false), enkei: tex('enkei', true), kizu: tex('kizuato', true, false) };
  T.enkei.wrapT = THREE.ClampToEdgeWrapping;
  const U = { uTint: { value: new THREE.Color(1, 1, 1) }, uAmt: { value: 0 }, uSnow: { value: 0 }, uFar: { value: new THREE.Color(1, 1, 1) } };

  const VARY = 'varying vec3 vWp; varying vec3 vWn;';
  const WORLD = `
    vec4 mwp = vec4(transformed, 1.0); vec3 mwn = objectNormal;
    #ifdef USE_INSTANCING
      mwp = instanceMatrix * mwp; mwn = mat3(instanceMatrix) * mwn;
    #endif
    vWp = (modelMatrix * mwp).xyz; vWn = normalize(mat3(modelMatrix) * mwn);`;
  const NOISE = `
    float mh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float mn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mh(i), mh(i + vec2(1, 0)), f.x), mix(mh(i + vec2(0, 1)), mh(i + vec2(1, 1)), f.x), f.y); }
    float mf(vec2 p){ return mn(p) * 0.55 + mn(p * 2.3 + 7.1) * 0.3 + mn(p * 5.1 + 3.7) * 0.15; }`;
  const TINT = 'uniform vec3 uTint; uniform float uAmt, uSnow; vec3 tinted(vec3 c){ return mix(c, vec3(dot(c, vec3(0.3, 0.59, 0.11))) * uTint * 1.7, uAmt); }';
  // 材質に、世界の位置と季節の色を足す
  function patch(m, key, frag, extra) {
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VARY).replace('#include <project_vertex>', WORLD + '\n#include <project_vertex>');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${VARY}\n${NOISE}\n${TINT}`).replace('#include <map_fragment>', '#include <map_fragment>\n' + frag);
      if (extra) extra(sh);
    };
    m.customProgramCacheKey = () => 'mori-' + key;
    return m;
  }

  // 樹皮：根元と片側に苔、ところどころ濃淡を変えて同じ模様のくり返しを目立たせない
  const BARK = `
    { float bl = dot(diffuseColor.rgb, vec3(0.33));
      float big = mf(vWp.xz * 1.7 + vWp.y * vec2(0.9, 1.3));
      diffuseColor.rgb *= 0.72 + 0.6 * big;
      float side = smoothstep(-0.1, 0.9, dot(normalize(vWn + 1e-5), normalize(vec3(0.75, 0.0, -0.65))));
      float moss = smoothstep(0.42, 0.62, mf(vec2(atan(vWn.x, vWn.z) * 3.0, vWp.y * 3.2) + floor(vWp.xz / 1.5)) * 0.75 + 0.3 * side + 0.42 * (1.0 - smoothstep(0.0, 0.55, vWp.y - uBase)) - 0.12);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.125, 0.028) * (0.6 + bl * 3.2), moss * uMoss * 0.85);
      diffuseColor.rgb *= 0.45 + 0.55 * smoothstep(-0.03, 0.35, vWp.y - uBase); // 地面に近い所は影になる
    }`;
  function bark(opt = {}) {
    const map = T.kawa.clone(), nrm = T.kawaN.clone();
    for (const t of [map, nrm]) { t.userData = {}; t.repeat.set(opt.u || 1, opt.v || 1); t.needsUpdate = true; }
    const m = new THREE.MeshStandardMaterial({ map, normalMap: nrm, roughness: 0.92, side: opt.side || THREE.FrontSide });
    m.normalScale.set(opt.n || 1.3, opt.n || 1.3);
    const L = { uBase: { value: opt.base || 0 }, uMoss: { value: opt.moss ?? 1 } };
    return patch(m, 'bark' + (opt.key || ''), BARK, (sh) => {
      Object.assign(sh.uniforms, L);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uBase, uMoss;');
      if (opt.extra) opt.extra(sh);
    });
  }

  // 葉と草：裏からの光が透ける明るさを足し、裏表で暗さが変わらないようにする
  const NB = THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0');
  function foliage(key, glow, dim) {
    const m = share(new THREE.MeshStandardMaterial({ map: T.ha, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.78 }));
    m.shadowSide = THREE.DoubleSide;
    return patch(m, key, `diffuseColor.rgb = tinted(diffuseColor.rgb); ${dim}`, (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', NB).replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += diffuseColor.rgb * ${glow.toFixed(2)};`)
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.25; material.specularF90 = 0.15;'); // 逆光で白く光りすぎないように;
    });
  }
  const leafMat = foliage('leaf', 0.3, 'diffuseColor.rgb *= 0.72 + 0.62 * mn(vWp.xz * 1.9 + vWp.y); diffuseColor.rgb *= vec3(0.80, 0.80, 0.70);');
  // 下草は、根元ほど暗い
  const weedMat = foliage('weed', 0.12, 'diffuseColor.rgb *= (0.34 + 0.9 * smoothstep(0.0, 0.42, fract(vMapUv.y * 2.0))) * (0.7 + 0.55 * mf(vWp.xz * 0.8)) * vec3(0.56, 0.54, 0.42); diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.33))), diffuseColor.rgb, 0.8);');

  // 地面
  const groundTex = [T.ji, T.jiN].map((t) => { const c = t.clone(); c.userData = { shared: true }; c.repeat.set(48, 48); c.needsUpdate = true; return c; });
  const groundMat = share(patch(new THREE.MeshStandardMaterial({ map: groundTex[0], normalMap: groundTex[1], roughness: 0.97 }), 'ground', `
    { vec3 far2 = texture2D(map, vMapUv * 0.37 + 0.31).rgb;
      diffuseColor.rgb = mix(diffuseColor.rgb, far2, 0.35);
      float nr = 1.0 - smoothstep(0.9, 2.6, distance(cameraPosition, vWp)); // すぐ近くは、模様を細かくする
      diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(map, vMapUv * 3.3).rgb, nr);
      float g = clamp((diffuseColor.g - diffuseColor.r) * 9.0, 0.0, 1.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, tinted(diffuseColor.rgb), g);
      diffuseColor.rgb *= 0.62 + 0.75 * mf(vWp.xz * 0.55);
      float sn = smoothstep(0.28, 0.5, mf(vWp.xz * 0.9) * 0.8 + mf(vWp.xz * 7.0) * 0.3 - dot(diffuseColor.rgb, vec3(0.45)) + 0.07);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.82, 0.85) * (0.9 + 0.12 * mn(vWp.xz * 30.0)), sn * uSnow * 0.94); }`));
  groundMat.normalScale.set(1.2, 1.2);
  const ground = new THREE.Mesh(share(new THREE.PlaneGeometry(144, 144)), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;

  // 遠景：林の奥を描いた輪。見ている人についてくる
  T.enkei.repeat.set(3, 1);
  const farMat = share(new THREE.MeshBasicMaterial({ map: T.enkei, side: THREE.BackSide, fog: false, depthWrite: false }));
  farMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${TINT}\nuniform vec3 uFar;`)
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = mix(tinted(diffuseColor.rgb), uFar, clamp(0.16 + 0.2 * uSnow + (0.7 - 0.3 * uSnow) * (1.0 - smoothstep(0.0, 0.2, vMapUv.y - 0.385)), 0.0, 1.0));');
  };
  const far = new THREE.Mesh(share(new THREE.CylinderGeometry(46, 46, 72, 40, 1, true)), farMat);
  far.position.y = 72 * (0.5 - 0.385); far.renderOrder = -10;

  // ---- 形 ----
  // 幹（高さ1・根元の半径1）：根張り、わずかな曲がり、断面のゆがみ
  function trunkGeo(rad, hs) {
    const g = new THREE.CylinderGeometry(1, 1, 1, rad, hs, true); g.translate(0, 0.5, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), a = Math.atan2(p.getX(i), p.getZ(i));
      const r = (1 - 0.52 * y) * (1 + 0.5 * Math.exp(-y * 26) * (1 + 0.35 * Math.sin(a * 5 + 1)) + 0.05 * Math.sin(a * 3 + y * 9) + 0.03 * Math.sin(a * 2 - y * 23));
      const b = bendAt(y); p.setXYZ(i, Math.sin(a) * r + b[0], y, Math.cos(a) * r + b[1]);
    }
    g.computeVertexNormals();
    // 継ぎ目の法線をそろえる（縦の線が出ないように）
    const n = g.attributes.normal, w = rad + 1;
    for (let j = 0; j <= hs; j++) { const a = j * w, b = a + rad, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z); n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l); }
    return share(g);
  }
  function bendAt(y) { const k = Math.pow(Math.max(0, y - 0.3) / 0.7, 1.6); return [k * 2.6 + 0.16 * Math.sin(y * 9) * Math.min(1, y * 4), Math.sin(y * 5) * k * 1.3]; }
  const quad = (uv, w, h, seg, droop, up) => { // uv：ha.webp のどの4分の1か
    const g = new THREE.PlaneGeometry(w, h, seg, seg), p = g.attributes.position, t = g.attributes.uv, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      t.setXY(i, uv[0] + t.getX(i) * 0.5, uv[1] + t.getY(i) * 0.5);
      const x = p.getX(i), y = p.getY(i);
      if (!up) { const d = Math.hypot(x, y); p.setXYZ(i, x, -droop * d * d, y); n.setXYZ(i, x * 0.8, 1, y * 0.8); }
      else { p.setXYZ(i, x, y + h / 2, 0); n.setXYZ(i, 0, 1, 0); }
    }
    return g;
  };
  const merge = (gs) => { // 位置・法線・画像の座標だけをつなぐ
    const pos = [], nor = [], uv = [], idx = []; let o = 0;
    for (const g of gs) { pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); uv.push(...g.attributes.uv.array); for (const i of g.index.array) idx.push(i + o); o += g.attributes.position.count; g.dispose(); }
    const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); r.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); r.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); r.setIndex(idx); return share(r);
  };
  const cross = (uv, w, h) => merge([0, 1, 2].map((k) => quad(uv, w, h, 1, 0, true).rotateY((k * Math.PI) / 3).translate(Math.sin(k * 2.1) * w * 0.12, 0, Math.cos(k * 2.1) * w * 0.12)));
  // 見下ろす場面の草：外へ広がるように寝かせる（真上から見たとき、板が十字に見えないように）
  const fan = (uv, w, h) => merge([0, 1, 2, 3, 4, 5, 6].map((k) => quad(uv, w, h, 1, 0, true).rotateX(0.45 + (k % 3) * 0.32).rotateY(k * 2.4)));
  const G = {
    trunk: trunkGeo(14, 14), trunkLow: trunkGeo(8, 8),
    branch: (() => { const g = new THREE.CylinderGeometry(0.28, 1, 1, 6, 3, true); g.translate(0, 0.5, 0); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + Math.sin(y * 3.1) * 1.4); } g.computeVertexNormals(); return share(g); })(),
    spray: share(quad([0, 0.5], 1, 1, 4, 0.55, false)),
    leaf: share(quad([0.5, 0.5], 0.5, 0.5, 3, 0.7, false)),
    broad: cross([0, 0], 0.62, 0.5), grass: cross([0.5, 0], 0.5, 0.55), broadLow: fan([0, 0], 0.5, 0.44), grassLow: fan([0.5, 0], 0.4, 0.5),
  };

  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), q5 = new THREE.Quaternion(), v4 = new THREE.Vector3(), s4 = new THREE.Vector3(), e4 = new THREE.Euler();
  const UP = new THREE.Vector3(0, 1, 0), a3 = new THREE.Vector3(), b3 = new THREE.Vector3(), d3 = new THREE.Vector3();
  const setE = (mesh, i, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => mesh.setMatrixAt(i, m4.compose(v4.set(x, y, z), q4.setFromEuler(e4.set(rx, ry, rz)), s4.set(sx, sy, sz)));

  /** 木をまとめて並べる。trees: [{ x, z, r（根元の半径 m）, h, seed, low, kizu（掻き跡の数） }]。ha：葉の量 */
  function stand(trees, ha, y0 = 0, looks = {}) {
    const g = new THREE.Group();
    const barkMat = bark({ u: looks.u || 2, v: looks.v || 8, base: y0, key: 'stand' });
    const near = trees.filter((t) => !t.low), low = trees.filter((t) => t.low);
    const B = 6, SP = (t) => Math.round((t.low ? 16 : 34) * ha);
    const branches = new THREE.InstancedMesh(G.branch, barkMat, trees.length * B * 2);
    const sprays = new THREE.InstancedMesh(G.spray, leafMat, Math.max(1, trees.reduce((n, t) => n + SP(t), 0)));
    let bi = 0, si = 0;
    for (const [list, geo] of [[near, G.trunk], [low, G.trunkLow]]) {
      if (!list.length) continue;
      const trunks = new THREE.InstancedMesh(geo, barkMat, list.length);
      list.forEach((t, i) => {
        const r = lcg(t.seed * 7919 + 13), turn = r() * Math.PI * 2, lx = (r() - 0.5) * 0.07, lz = (r() - 0.5) * 0.07;
        t.turn = turn; t.lx = lx; t.lz = lz;
        q5.setFromEuler(e4.set(lx, turn, lz)); trunks.setMatrixAt(i, m4.compose(v4.set(t.x, y0, t.z), q5, s4.set(t.r, t.h, t.r)));
        const gray = 1.0 + r() * 0.5; trunks.setColorAt(i, new THREE.Color(gray, gray * (0.97 + r() * 0.05), gray * (0.92 + r() * 0.08)));
        const ends = [];
        for (let b = 0; b < B; b++) {
          const f = 0.5 + 0.09 * b, bd = bendAt(f), a = turn + b * 2.4 + (r() - 0.5) * 0.5, reach = (0.7 + r() * 0.75) * (1.15 - 0.4 * (f - 0.5));
          a3.set(bd[0] * t.r, f * t.h, bd[1] * t.r).applyQuaternion(q5).add(v4.set(t.x, y0, t.z));
          b3.set(a3.x + Math.cos(a) * reach, a3.y + 0.55 + r() * 0.8, a3.z + Math.sin(a) * reach);
          for (let k = 0; k < 2; k++) { // 枝と、その先の小枝
            d3.subVectors(b3, a3); const L = d3.length(), w = t.r * (k ? 0.13 : 0.3) * (1.2 - 0.4 * f);
            q4.setFromUnitVectors(UP, d3.normalize()); branches.setMatrixAt(bi++, m4.compose(a3, q4, s4.set(w, L, w)));
            ends.push(b3.clone()); a3.lerp(b3, 0.6); b3.set(a3.x + Math.cos(a + 1.1) * reach * 0.7, a3.y + 0.25 + r() * 0.5, a3.z + Math.sin(a + 1.1) * reach * 0.7);
          }
        }
        for (let k = 0, n = SP(t); k < n; k++) { // 枝先に葉。残りはそのまわりに散らして、葉の層に厚みを出す
          const e = ends[k % ends.length], o = k < ends.length ? 0.08 : 0.55, s = 0.75 + r() * 0.55;
          setE(sprays, si, e.x + (r() - 0.5) * 2 * o, e.y + (r() - 0.35) * 1.5 * o, e.z + (r() - 0.5) * 2 * o, s, s, s, (r() - 0.5) * 0.9, r() * 6.28, (r() - 0.5) * 0.9);
          const c = 0.7 + r() * 0.6; sprays.setColorAt(si++, new THREE.Color(c * (0.92 + r() * 0.2), c, c * 0.9));
        }
      });
      trunks.castShadow = trunks.receiveShadow = true; g.add(trunks);
    }
    branches.count = bi; branches.castShadow = true; g.add(branches);
    sprays.count = si; sprays.castShadow = sprays.receiveShadow = true; if (si) g.add(sprays); else sprays.dispose();
    const kz = trees.filter((t) => t.kizu); if (kz.length) g.add(scars(kz, y0));
    for (const o of g.children) o.computeBoundingSphere();
    return g;
  }

  /** 高さ y での幹の中心と半径（stand で並べたあとの木に使う） */
  function at(t, y) { const f = y / t.h, b = bendAt(f), c = Math.cos(t.turn), s = Math.sin(t.turn); return { x: t.x + (b[0] * c + b[1] * s) * t.r + y * Math.sin(-(t.lz || 0)), z: t.z + (-b[0] * s + b[1] * c) * t.r + y * Math.sin(t.lx || 0), r: t.r * (1 - 0.52 * f) * (1.05 + 0.5 * Math.exp(-f * 26)) }; }

  // 掻き跡：幹に沿って曲がった板に、逆三角の黒い溝の絵を貼る
  const scarGeo = share(new THREE.CylinderGeometry(1, 1, 1, 14, 1, true, -0.95, 1.9));
  const scarMat = share(new THREE.MeshStandardMaterial({ map: T.kizu, transparent: true, alphaTest: 0.03, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: 0.6 }));
  scarMat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.24, 0.9, smoothstep(0.01, 0.09, dot(diffuseColor.rgb, vec3(0.33))));'); };
  function scars(trees, y0) {
    const mesh = new THREE.InstancedMesh(scarGeo, scarMat, trees.reduce((n, t) => n + t.kizu * 2, 0)); let i = 0;
    for (const t of trees) for (let k = 0; k < t.kizu; k++) for (const back of [0, 1]) { // 表と裏で段をずらす
      const y = 0.42 + k * (t.gap || 0.42) + back * (t.gap || 0.42) / 2, f = y / t.h, w = t.r * (1 - 0.52 * f) * (1.045 + 0.5 * Math.exp(-f * 26)), b = bendAt(f), c = Math.cos(t.turn), s = Math.sin(t.turn);
      setE(mesh, i++, t.x + (b[0] * c + b[1] * s) * t.r, y0 + y, t.z + (-b[0] * s + b[1] * c) * t.r, w, t.size || 0.3, w, 0, (t.face || 0) + back * Math.PI + Math.sin(k * 3 + t.seed) * 0.12, 0);
    }
    mesh.count = i; mesh.receiveShadow = true; return mesh;
  }

  /** 下草：見ている人のまわりだけに生やし、区画をまたいだときに並べ直す */
  function weeds({ R = 9, per = 8, y0 = 0, scale = 1, from = 0, lean = false, skip = () => false }) {
    const g = new THREE.Group(), max = (2 * R + 1) ** 2 * per;
    const A = new THREE.InstancedMesh(lean ? G.broadLow : G.broad, weedMat, max), B = new THREE.InstancedMesh(lean ? G.grassLow : G.grass, weedMat, max);
    for (const m of [A, B]) { m.receiveShadow = true; m.frustumCulled = false; g.add(m); }
    let cx = Infinity, cz = Infinity; const col = new THREE.Color();
    return {
      group: g,
      update(x, z) {
        const ix = Math.floor(x), iz = Math.floor(z); if (ix === cx && iz === cz) return false; cx = ix; cz = iz;
        let a = 0, b = 0;
        for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
          const d = Math.hypot(i, j); if (d > R || d < from) continue;
          const X = ix + i, Z = iz + j, r = lcg((X + 500) * 7381 + (Z + 500) * 19333), n = Math.round(per * (d < R * 0.55 ? 1 : 0.6));
          const patchy = Math.sin(X * 0.9 + 1) + Math.sin(Z * 0.8 + X * 0.3);
          for (let k = 0; k < n; k++) {
            const px = X + r(), pz = Z + r(), t = r(), sr = r(), ry = r() * 6.28, c = 0.65 + r() * 0.6; if (skip(px, pz)) continue;
            const s = scale * (0.42 + sr * 0.75) * Math.min(1, (R - d) * 0.6 + 0.15), g2 = t < 0.5 + 0.18 * patchy;
            const m = g2 ? A : B, q = g2 ? a++ : b++;
            setE(m, q, px, y0 - 0.02, pz, s * 1.15, s, s * 1.15, 0, ry, 0); m.setColorAt(q, col.setRGB(c, c, c * 0.9));
          }
        }
        A.count = a; B.count = b;
        for (const m of [A, B]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
        return true;
      },
    };
  }

  // 切り口：年輪
  const rings = share(new THREE.CanvasTexture((() => {
    const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'), r = lcg(77);
    x.fillStyle = '#D9CDB2'; x.fillRect(0, 0, 512, 512);
    for (let k = 0; k < 15; k++) { const R = 16 + k * 16; x.beginPath(); for (let i = 0; i <= 80; i++) { const a = (i / 80) * Math.PI * 2, q = R * (1 + 0.03 * Math.sin(a * 2 + 1) + 0.014 * Math.sin(a * 5 + k)); x[i ? 'lineTo' : 'moveTo'](256 + Math.cos(a) * q, 256 + Math.sin(a) * q); } x.strokeStyle = `rgba(107,74,43,${0.22 + r() * 0.3})`; x.lineWidth = 2 + r() * 3; x.stroke(); }
    const g = x.createRadialGradient(256, 256, 10, 256, 256, 256); g.addColorStop(0, 'rgba(150,120,50,.5)'); g.addColorStop(0.72, 'rgba(180,150,80,.28)'); g.addColorStop(0.8, 'rgba(255,250,235,.25)'); g.addColorStop(0.95, 'rgba(90,60,36,.3)'); g.addColorStop(1, 'rgba(50,36,26,.9)'); x.fillStyle = g; x.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 260; i++) { const a = r() * 6.28, q = r() * 250; x.strokeStyle = 'rgba(80,54,34,.12)'; x.lineWidth = 1; x.beginPath(); x.moveTo(256 + Math.cos(a) * q, 256 + Math.sin(a) * q); x.lineTo(256 + Math.cos(a) * (q + 24), 256 + Math.sin(a) * (q + 24)); x.stroke(); }
    return c;
  })()));
  rings.colorSpace = THREE.SRGBColorSpace;

  function setSeason(k) {
    const s = SEASON[k]; U.uTint.value.setHex(s.tint); U.uAmt.value = s.amt; U.uSnow.value = s.snow; U.uFar.value.setHex(s.fog);
    return s;
  }
  return { T, G, U, bark, leafMat, weedMat, ground, far, stand, weeds, scars, at, rings, setE, setSeason, patch, NOISE };
}

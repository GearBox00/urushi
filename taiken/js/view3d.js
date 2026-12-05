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
    // 漆掻きの幹だけ、皮目の濃淡を弱めた材質にする（傷と似た皮目が触る所と紛れないように。#030）。ほかの場面の木は barkMat のまま
    const workMat = new THREE.MeshStandardMaterial({ map: barkTex, roughness: 0.95, color: 0xb4aea4, emissive: 0x3a352e });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(R_M, R_M, 3, 96, 1, true), workMat);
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
        // 幹に寄せて、溝と枠を大きく見せる（#145。2026-12-05 0.36 から寄せた）
        camera.position.set(Math.sin(st.yaw) * 0.29, st.focusY + 0.02, Math.cos(st.yaw) * 0.29);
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

  // ================= 歩ける林（山入り・木を選ぶ）：自分の目線 =================
  // 歩ける林の幹は、実際の太さの3.4倍で描く（細すぎて頼りなく見えたため。どの木にも同じ倍率。2026-11-26 ユーザー指示で1.7倍→3.4倍）
  const TRUNK_LOOK = 3.4;
  function makeWalk(world) {
    const g = new THREE.Group();
    const N = world.trees.length;
    const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), v4 = new THREE.Vector3(), s4 = new THREE.Vector3(), e4 = new THREE.Euler();
    let seed=2311;
    const rnd=()=> (seed=(seed*16807)%2147483647)/2147483647;
    const put=(mesh,i,x,y,z,sx,sy,sz,rx=0,ry=0,rz=0)=>{
      m4.compose(v4.set(x,y,z),q4.setFromEuler(e4.set(rx,ry,rz)),s4.set(sx,sy,sz));mesh.setMatrixAt(i,m4);
    };
    // この場面だけの地面（全場面で共通の季節の地面は、そのまま残す）
    // 地面は3枚が2mm間隔で重なる。遠くで奥行きの見分けが粗くなり、ちらつかないよう polygonOffset で前後を決める（2026-11-29）
    const earth=new THREE.Mesh(new THREE.PlaneGeometry(120,120),flat(BG.shoka,{polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
    earth.rotation.x=-Math.PI/2;earth.position.y=0.004;g.add(earth);
    // 地面の模様は1枚の絵で、毎回同じに描く：落ち葉、やわらかい土、木漏れ日
    const paper=document.createElement('canvas');paper.width=paper.height=1024;
    const c=paper.getContext('2d'), extent=world.half+2, pk=paper.width/(extent*2);
    c.fillStyle='#7FA05A';c.fillRect(0,0,1024,1024);
    for(let i=0;i<2400;i++){
      const x=rnd()*1024,y=rnd()*1024;
      c.fillStyle=i%3?'#E9EEDC':'#6E6358';c.globalAlpha=0.05+rnd()*0.13;
      c.beginPath();c.ellipse(x,y,2+rnd()*26,1+rnd()*10,rnd()*Math.PI,0,Math.PI*2);c.fill();
    }
    const gx=(world.sunny.x+extent)*pk,gy=(world.sunny.z+extent)*pk;
    const light=c.createRadialGradient(gx,gy,pk, gx,gy,(world.sunny.r+1)*pk);
    light.addColorStop(0,'#F1EBDD');light.addColorStop(0.6,'#A7BF6A');light.addColorStop(1,'rgba(167,191,106,0)');
    c.globalAlpha=0.8;c.fillStyle=light;c.fillRect(0,0,1024,1024);
    c.globalAlpha=0.22;c.fillStyle='#6B4A2B';
    for(let i=0;i<4000;i++) {const x=rnd()*1024,y=rnd()*1024;c.beginPath();c.ellipse(x,y,1+rnd()*3,0.6,rnd()*Math.PI,0,Math.PI*2);c.fill();}
    const groundTex=new THREE.CanvasTexture(paper);groundTex.colorSpace=THREE.SRGBColorSpace;groundTex.anisotropy=4;
    const floor=new THREE.Mesh(new THREE.PlaneGeometry(extent*2,extent*2),new THREE.MeshBasicMaterial({map:groundTex,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));
    floor.rotation.x=-Math.PI/2;floor.position.y=0.006;g.add(floor);
    // 根元の広がりと、わずかな曲がり。叩いて選ぶ幹の下の方は (x,z) の近くに残す
    const tex=barkTex.clone();tex.repeat.set(1,5);tex.needsUpdate=true;
    const trunkGeo=new THREE.CylinderGeometry(0.5,1,1,10,8,true);trunkGeo.translate(0,0.5,0);
    const p=trunkGeo.attributes.position;
    for(let i=0;i<p.count;i++) {
      const y=p.getY(i),flare=1+0.55*Math.exp(-y*22),bend=Math.pow(Math.max(0,y-0.45)/0.55,2);
      p.setXYZ(i,p.getX(i)*flare+bend*3,p.getY(i),p.getZ(i)*flare+Math.sin(y*5)*bend);
    }
    trunkGeo.computeVertexNormals();
    const trunks=new THREE.InstancedMesh(trunkGeo,new THREE.MeshStandardMaterial({map:tex,roughness:1}),N);
    const branchGeo=new THREE.CylinderGeometry(0.3,1,1,5,1,true);
    const branches=new THREE.InstancedMesh(branchGeo,mat(COL.hi),N*5);
    // 使い回す1枚の複葉：向かい合う小葉5対と、先端の小葉1枚
    // 曲がった小葉1枚を三角6つで作る（透けた板を使わないので、重なり順の乱れが出ない）
    const verts=[],cols=[],palette=[new THREE.Color(COL.leaf),new THREE.Color(GROUND.shoka),new THREE.Color(GROUND.mebuki)];
    const triangle=(a,b,d,color)=>{for(const v of [a,b,d]){verts.push(...v);cols.push(color.r,color.g,color.b);}};
    const leaf=(x,z,dx,dz,len,width)=>{
      const a=[x,0,z],tip=[x+dx*len,0,z+dz*len];
      const edge=(f,side,w)=>[x+dx*len*f-dz*width*side*w,0,z+dz*len*f+dx*width*side*w];
      const l1=edge(0.24,1,0.75),l2=edge(0.61,1,0.94),r1=edge(0.24,-1,0.75),r2=edge(0.61,-1,0.94);
      const mid=[x+dx*len*0.52,0.012,z+dz*len*0.52];
      triangle(a,l1,mid,palette[0]);triangle(l1,l2,mid,palette[1]);triangle(l2,tip,mid,palette[1]);
      triangle(a,mid,r1,palette[1]);triangle(r1,mid,r2,palette[1]);triangle(mid,tip,r2,palette[2]);
    };
    for(let j=0;j<5;j++)for(const side of [-1,1])leaf(0,0.18+j*0.15,side*0.89,0.45,0.38-j*0.025,0.083-j*0.005);
    leaf(0,0.92,0,1,0.30,0.075);
    triangle([-0.008,0,0],[0.008,0,0],[0.005,0,1],palette[0]);triangle([-0.008,0,0],[0.005,0,1],[-0.005,0,1],palette[0]);
    const leafGeo=new THREE.BufferGeometry();leafGeo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));leafGeo.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));leafGeo.computeVertexNormals();
    const crowns=new THREE.InstancedMesh(leafGeo,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}),N*20);
    const up=new THREE.Vector3(0,1,0),from=new THREE.Vector3(),to=new THREE.Vector3(),direction=new THREE.Vector3();
    world.trees.forEach((t,i)=>{
      seed=(t.id+1)*7919;const h=3.4+t.d*0.17+rnd()*0.65,turn=rnd()*Math.PI*2,cr=0.75+rnd()*0.4;
      const vr=t.r*TRUNK_LOOK; // 見た目の幹の半径
      put(trunks,i,t.x,0,t.z,vr,h,vr,0,turn,0);
      for(let b=0;b<5;b++){
        const a=turn+b*Math.PI*2/5+(rnd()-0.5)*0.4, reach=cr*(0.65+rnd()*0.5);
        const by=Math.max(2.6,h*(0.59+b*0.035)),f=by/h,bend=Math.pow(Math.max(0,f-0.45)/0.55,2);
        from.set(t.x+(3*Math.cos(turn)+Math.sin(f*5)*Math.sin(turn))*bend*vr,by,t.z+(-3*Math.sin(turn)+Math.sin(f*5)*Math.cos(turn))*bend*vr);
        to.set(t.x+Math.cos(a)*reach,h-1.05+rnd()*1.2,t.z+Math.sin(a)*reach);
        direction.subVectors(to,from);q4.setFromUnitVectors(up,direction.clone().normalize());
        m4.compose(v4.copy(from).add(to).multiplyScalar(0.5),q4,s4.set(vr*0.42,direction.length(),vr*0.42));branches.setMatrixAt(i*5+b,m4);
        for(let k=0;k<4;k++){
          const angle=a+k*1.6+(rnd()-0.5)*0.4,s=0.7+rnd()*0.35;
          put(crowns,i*20+b*4+k,to.x,to.y+(rnd()-0.5)*0.3,to.z,s,s,s,(rnd()-0.5)*0.65,-angle,(rnd()-0.5)*0.55);
        }
      }
    });
    g.add(trunks,branches,crowns);
    // 草は近くだけに生やす。細い草は、幹を叩いて選ぶ邪魔にならない
    const grassGeo=new THREE.BufferGeometry();
    grassGeo.setAttribute('position',new THREE.Float32BufferAttribute([-0.025,0,0,0.025,0,0,0.06,0.32,0, 0,0,-0.025,0,0,0.025,-0.04,0.23,0.04],3));grassGeo.computeVertexNormals();
    const grass=new THREE.InstancedMesh(grassGeo,flat(COL.leaf,{side:THREE.DoubleSide}),180);
    g.add(grass);let grassX=Infinity,grassZ=Infinity;
    // 調べた木の目印（樹皮の色の輪）と、いま調べている木の輪（墨）、歩く先の印
    const ringGeo = new THREE.RingGeometry(0.28, 0.34, 32);
    const lookRing = new THREE.Mesh(ringGeo, flat(COL.sumi, { side: THREE.DoubleSide })); lookRing.rotation.x = -Math.PI / 2; lookRing.position.y = 0.02; g.add(lookRing);
    const marks = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.25, 6, 20), mat(COL.nama), N);
    marks.count = 0; g.add(marks);
    const dest = new THREE.Mesh(new THREE.RingGeometry(0.15, 0.22, 24), flat(COL.nama, { side: THREE.DoubleSide })); dest.rotation.x = -Math.PI / 2; dest.position.y = 0.02; g.add(dest);
    camera.rotation.order = 'YXZ';
    let lastChecked = -1;
    return {
      group: g, fog: [6, 26],
      update(w) {
        // 歩いても草は同じ場所に残し、2mの区画をまたいだときだけ並べ直す
        const cellX=Math.floor(w.me.x/2),cellZ=Math.floor(w.me.z/2);
        if(cellX!==grassX||cellZ!==grassZ){
          grassX=cellX;grassZ=cellZ;let n=0;
          for(let z=cellZ-3;z<=cellZ+3;z++)for(let x=cellX-3;x<=cellX+3;x++){
            seed=((x+100)*7381+(z+100)*1933)%2147483646+1;
            for(let k=0;k<3;k++){
              const px=x*2+rnd()*2,pz=z*2+rnd()*2;
              if(Math.abs(px)>world.half||Math.abs(pz)>world.half||Math.hypot(px-world.sunny.x,pz-world.sunny.z)<world.sunny.r*0.75)continue;
              const s=0.4+rnd()*0.65;
              put(grass,n++,px,0.012,pz,s,s,s,0,rnd()*Math.PI,0);
            }
          }
          grass.count=n;grass.instanceMatrix.needsUpdate=true;grass.computeBoundingSphere();
        }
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
          for (const id of w.checked) { const t = w.trees[id]; m4.compose(v4.set(t.x, 1.3, t.z), q4.setFromEuler(e4.set(Math.PI / 2, 0, 0)), s4.set(t.r * TRUNK_LOOK * 1.15, t.r * TRUNK_LOOK * 1.15, 0.25)); marks.setMatrixAt(n++, m4); }
          marks.count = n; marks.instanceMatrix.needsUpdate = true;
        }
      },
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
      const maker = { trunk: makeTrunk, walk: makeWalk, forest: makeForest, muki: makeMuki, fallen: makeFallen, mebuki: makeMebuki, base: makeBase }[key];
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
  // 場面を外すときに、その場面だけで使った形・材質・画像を解放する（練習をくり返しても記憶が増え続けないように）
  // ほかの場面と共有している樹皮の材質・画像と、季節の地面は解放しない
  const shared = new Set([barkMat, barkTex, groundMat, ground.geometry]);
  function release(obj) {
    obj.traverse((o) => {
      if (o.geometry && !shared.has(o.geometry)) o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) {
        if (shared.has(m)) continue;
        for (const k of ['map', 'alphaMap', 'normalMap']) if (m[k] && !shared.has(m[k])) m[k].dispose();
        if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u && u.value && u.value.isTexture && !shared.has(u.value)) u.value.dispose();
        m.dispose();
      }
    });
  }
  function reset(key) {
    if (!groups[key]) return;
    scene.remove(groups[key].group);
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
    // 確認用：世界の位置（m）→ 画面の位置
    projectWorld(x, y, z) { const p = new THREE.Vector3(x, y, z).project(camera); const r = canvas.getBoundingClientRect(); return [r.left + ((p.x + 1) / 2) * r.width, r.top + ((1 - p.y) / 2) * r.height, p.z]; },
    front() { if (groups.trunk) groups.trunk.front(); },
  };
}

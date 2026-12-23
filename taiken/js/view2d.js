// 2D版（絵）：場面の中身（world）を canvas に描き、指の位置を場面の座標に直して返す
import { PATCH, DIAMETER_CM } from './kaki.js';

// 色はすべて DESIGN.md から
const C = {
  nama: '#F1EBDD', katsu: '#6B4A2B', ame: '#A8692E', sumi: '#2A2622', hi: '#6E6358', shu: '#B5442C',
  season: {
    shoka: { bg: '#E9EEDC', main: '#7FA05A' }, seika: { bg: '#22301E', main: '#4F6E3A' }, aki: { bg: '#EADFC8', main: '#A87C3C' },
    fuyu: { bg: '#F3F2EE', main: '#8A8F94' }, mebuki: { bg: '#EEF1E2', main: '#A7BF6A' },
  },
};
// trunk2d.webp の中の幹の位置（tools/raw/trunk2d.png を測った値。幅1024のうち左端370・右端650）
const IMG_TRUNK = { cx: 510, halfW: 140, x0: 370, x1: 650 };
const SEASON_TINT = { seika: 'rgba(20,34,18,0.55)', aki: 'rgba(168,124,60,0.28)' };
const TRUNK_LOOK = 7; // 2D の歩ける林で、幹を実際の太さの何倍で描くか
const UI_FONT = '"BIZ UDPGothic", sans-serif';

export function createView2D(canvas, img, e = {}) {
  let ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1, world = null, season = 'shoka', vCenter = 25;
  const geo = {}; // 最後に描いたときの位置合わせ（指の位置を直すのに使う）

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  }

  // ---------- 指の位置 → 場面の座標 ----------
  function hit(clientX, clientY) {
    if (!world) return null;
    const r = canvas.getBoundingClientRect();
    const x = clientX - r.left, y = clientY - r.top;
    if (world.kind === 'trunk') {
      const sx = (x - geo.cx) / geo.R;
      if (Math.abs(sx) > 0.98) return null;
      return { u: 0.5 + Math.asin(sx) / (2 * Math.PI), v: vCenter + (geo.cy - y) / geo.ppc };
    }
    if (world.kind === 'walk') {
      const wx = world.me.x + (x - W / 2) / geo.k, wz = world.me.z + (y - H * 0.6) / geo.k;
      let best = null, bd = 0.75; // 木の近く（樹冠の内側）を叩いたら、その木
      for (const t of world.trees) { const d = Math.hypot(t.x - wx, t.z - wz); if (d < bd) { bd = d; best = t; } }
      return best ? { x: best.x, z: best.z, id: best.id } : { x: wx, z: wz };
    }
    if (world.kind === 'forest') {
      for (const t of geo.trees || []) if (x >= t.x0 - 6 && x <= t.x1 + 6 && y <= t.base) return { id: t.id };
      return null;
    }
    if (world.kind === 'top') return { x: world.cx + (x - W / 2) / geo.k, z: world.cz + (y - H / 2) / geo.k };
    if (world.kind === 'base') return { s: (x - W / 2) / geo.ppc, h: (geo.gy - y) / geo.ppc };
    return null;
  }

  function render(w, st) {
    world = w; season = st.season;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (w.kind === 'trunk') drawTrunk(w);
    else if (w.kind === 'walk') drawWalk(w);
    else if (w.kind === 'forest') drawForest(w);
    else if (w.kind === 'top') { if (w.key === 'muki') drawMuki(w); else if (w.key === 'fallen') drawFallen(w); else drawMebuki(w); }
    else if (w.kind === 'base') drawBase(w);
  }

  // ---------- 幹（漆掻き） ----------
  function drawTrunk(w) {
    vCenter += (w.focusV - vCenter) * 0.08;
    // 幹は画面いっぱいまで大きく映し、溝と枠を大きく見せる（#145 大事なものを大きく。2026-12-05 0.39/0.3/190 から拡大）
    const R = Math.min(W * 0.55, H * 0.48, 260), cx = W / 2, cy = H * 0.5, ppc = R / (DIAMETER_CM / 2);
    Object.assign(geo, { R, cx, cy, ppc });
    const k = R / IMG_TRUNK.halfW;
    ctx.drawImage(img, cx - IMG_TRUNK.cx * k, (H - img.height * k) / 2, img.width * k, img.height * k);
    if (SEASON_TINT[season]) {
      ctx.fillStyle = SEASON_TINT[season];
      ctx.fillRect(0, 0, cx - R, H); ctx.fillRect(cx + R, 0, W - cx - R, H);
    }
    {
      // 作業中は幹に淡い膜をかけて、傷と似た形の皮目を目立たなくする。掻く所のまわりだけ膜を抜く（#030 判定のある物を強調）
      const fy = cy - (w.focusV - vCenter) * ppc, rx = R * 0.95, ry = R * 0.5;
      ctx.save(); ctx.beginPath(); ctx.rect(cx - R, 0, 2 * R, H); ctx.clip();
      ctx.translate(cx, fy); ctx.scale(1, ry / rx);
      const g = ctx.createRadialGradient(0, 0, rx * 0.55, 0, 0, rx * 1.15);
      g.addColorStop(0, 'rgba(164,155,140,0)'); g.addColorStop(1, 'rgba(164,155,140,0.62)');
      ctx.fillStyle = g; ctx.fillRect(-R * 1.2, -H * 4, R * 2.4, H * 8);
      ctx.restore();
    }
    const top = cy - (PATCH.vTop - vCenter) * ppc, h = (PATCH.vTop - PATCH.vBottom) * ppc, N = 96;
    for (let i = 0; i < N; i++) {
      const a = i / N, b = (i + 1) / N;
      const xa = cx + R * Math.sin((a - 0.5) * Math.PI), xb = cx + R * Math.sin((b - 0.5) * Math.PI);
      if (xb - xa < 0.2) continue;
      ctx.drawImage(w.patch, a * w.patch.width, 0, w.patch.width / N, w.patch.height, xa, top, xb - xa + 0.4, h);
    }
    roundShade(cx, R, 0, H);
  }

  function roundShade(cx, R, y0, h) {
    const g = ctx.createLinearGradient(cx - R, 0, cx + R, 0);
    g.addColorStop(0, 'rgba(42,38,34,0.28)'); g.addColorStop(0.18, 'rgba(42,38,34,0)');
    g.addColorStop(0.82, 'rgba(42,38,34,0)'); g.addColorStop(1, 'rgba(42,38,34,0.32)');
    ctx.fillStyle = g; ctx.fillRect(cx - R, y0, 2 * R, h);
  }

  // 生成した幹の絵の、幹の部分だけを切り出して貼る
  function trunkStrip(x, y, w, h) {
    // 絵の縦横の比は変えない。足りない分は、上下を返した絵を継いで伸ばす（引き伸ばすと別の木に見えるため。2026-12-23）
    const sw = IMG_TRUNK.x1 - IMG_TRUNK.x0, k = w / sw, piece = img.height * k;
    for (let n = 0, d = 0; d < h; n++, d += piece) {
      const ph = Math.min(piece, h - d);
      ctx.save(); ctx.translate(x, y + d);
      if (n % 2) { ctx.scale(1, -1); ctx.drawImage(img, IMG_TRUNK.x0, img.height - ph / k, sw, ph / k, 0, -ph, w, ph); }
      else ctx.drawImage(img, IMG_TRUNK.x0, 0, sw, ph / k, 0, 0, w, ph);
      ctx.restore();
    }
  }

  // ---------- 幹の絵から作った部品（DESIGN.md 10-1） ----------
  // 小葉1枚。(x,y) が付け根、angle は下向きを0とした向き。k は 0〜2 が緑、3 が赤い新芽
  function koba(c, x, y, len, wid, angle, k) {
    c.save(); c.translate(x, y); c.rotate(angle);
    c.drawImage(e.happa, k * 72, 0, 72, 176, -wid / 2, 0, wid, len);
    c.restore();
  }
  // 羽のような葉：軸の左右に小葉が並び、先に1枚（ウルシの葉）
  function hane(c, len, pairs, k, line) {
    c.strokeStyle = k === 3 ? C.katsu : C.season.seika.main; c.lineWidth = line; c.lineCap = 'round';
    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(len * 0.05, len * 0.45, 0, len * 0.74); c.stroke();
    for (let j = 0; j < pairs; j++) {
      const y = len * (0.24 + 0.46 * j / Math.max(1, pairs - 1)), l = len * (0.36 - 0.04 * Math.abs(j - 1));
      koba(c, 0, y, l, l * 0.42, -1.12, k === 3 ? 3 : (j + k) % 3); koba(c, 0, y + len * 0.02, l, l * 0.42, 1.12, k === 3 ? 3 : (j + k + 1) % 3);
    }
    koba(c, 0, len * 0.7, len * 0.32, len * 0.14, 0, k);
  }
  // 地面を敷く。場面の(0,0)に合わせてくり返すので、動いても地面が滑らない
  function jimen(im, ox, oy, size, top = 0) {
    for (let y = ((oy % size) - size) % size; y < H; y += size) for (let x = ((ox % size) - size) % size; x < W; x += size) {
      if (y + size > top) ctx.drawImage(im, x, y, size + 0.6, size + 0.6);
    }
  }
  // 上から見た幹：樹皮を丸く貼り、墨の輪郭
  function mikiUe(c, x, y, r, line) {
    c.save(); c.beginPath(); c.ellipse(x, y, r, r * 0.92, 0, 0, Math.PI * 2); c.clip();
    c.drawImage(img, IMG_TRUNK.x0 + 20, 300, 240, 240, x - r, y - r, 2 * r, 2 * r); c.restore();
    c.strokeStyle = C.sumi; c.lineWidth = line; c.beginPath(); c.ellipse(x, y, r, r * 0.92, 0, 0, Math.PI * 2); c.stroke();
  }
  // 切り株：樹皮の輪の中に、切り口と年輪
  function kirikabu(x, y, r) {
    mikiUe(ctx, x, y, r, 1.2);
    ctx.fillStyle = '#D9CDB2'; ctx.beginPath(); ctx.ellipse(x, y, r * 0.8, r * 0.73, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = C.hi; ctx.lineWidth = 0.8;
    for (const k of [0.8, 0.55, 0.3]) { ctx.beginPath(); ctx.ellipse(x + r * 0.03, y, r * k, r * k * 0.9, 0.3, 0, Math.PI * 2); ctx.stroke(); }
  }
  // 根元が太く、先が細い枝
  function eda(x0, y0, x1, y1, w0) {
    const a = Math.atan2(y1 - y0, x1 - x0) + Math.PI / 2, dx = Math.cos(a) * w0 / 2, dy = Math.sin(a) * w0 / 2, mx = (x0 + x1) / 2 + dx, my = (y0 + y1) / 2 + dy;
    ctx.beginPath(); ctx.moveTo(x0 + dx, y0 + dy); ctx.quadraticCurveTo(mx + dx * 0.6, my + dy * 0.6, x1, y1); ctx.quadraticCurveTo(mx - dx * 0.6, my - dy * 0.6, x0 - dx, y0 - dy); ctx.closePath(); ctx.fill();
  }

  // ---------- 歩ける林（上から見た絵地図。自分は画面の中ほど少し下） ----------
  function drawWalk(w) {
    const S = C.season[season];
    geo.k = Math.min(W, H) / 13;
    const X = (x) => W / 2 + (x - w.me.x) * geo.k, Z = (z) => H * 0.6 + (z - w.me.z) * geo.k;
    // 林の絵は、決まった細かさで一度だけ描いておき、歩くときはそれを写すだけにする。
    // 描いた絵はこの表示の中だけで持ち、当たり判定や場面のデータとは分けておく。
    if (!geo.walkArt || geo.walkArt.trees !== w.trees || geo.walkArt.season !== season) {
      const pad = 6, size = (w.half + pad) * 2, scale = 64;
      const paper = document.createElement('canvas');
      paper.width = paper.height = Math.ceil(size * scale);
      const c = paper.getContext('2d'), origin = w.half + pad;
      c.scale(scale, scale); c.translate(origin, origin);
      let seed = 2311;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const wash = (x, z, rx, rz, color, alpha) => {
        c.save(); c.translate(x,z); c.rotate(rnd()*Math.PI); c.fillStyle=color; c.globalAlpha=alpha;
        const pts=[];
        for(let i=0;i<12;i++) {const a=i/12*Math.PI*2,r=0.82+rnd()*0.25;pts.push([Math.cos(a)*rx*r,Math.sin(a)*rz*r]);}
        c.beginPath();c.moveTo((pts[11][0]+pts[0][0])/2,(pts[11][1]+pts[0][1])/2);
        for(let i=0;i<12;i++) {const p=pts[i],n=pts[(i+1)%12];c.quadraticCurveTo(p[0],p[1],(p[0]+n[0])/2,(p[1]+n[1])/2);}
        c.closePath();c.fill();c.restore();
      };
      for(let gx=-origin;gx<origin;gx+=6) for(let gz=-origin;gz<origin;gz+=6) c.drawImage(e.kusa,gx,gz,6.02,6.02);
      // ところどころ紙の地を残すように淡く色を置く（地図の四角い枠や方眼は描かない）
      for(let i=0;i<260;i++) {
        const x=(rnd()*2-1)*(origin-1),z=(rnd()*2-1)*(origin-1);
        const sunlit=Math.hypot(x-w.sunny.x,z-w.sunny.z)<w.sunny.r;
        wash(x,z,0.6+rnd()*1.7,0.3+rnd()*0.8,sunlit?C.nama:S.main,sunlit?0.28:0.06);
      }
      wash(w.sunny.x,w.sunny.z,w.sunny.r,w.sunny.r*0.88,C.nama,0.48);
      // 土・落ち葉・草を、小さな筆の跡としてまばらに描く
      c.lineWidth=0.012;
      for(let i=0;i<1500;i++) {
        const x=(rnd()*2-1)*(origin-1),z=(rnd()*2-1)*(origin-1);
        c.strokeStyle=i%3?C.hi:C.season.seika.main;c.globalAlpha=0.10+rnd()*0.12;
        c.beginPath();c.moveTo(x,z);c.quadraticCurveTo(x+0.03,z-0.04,x+0.08+rnd()*0.08,z-0.03);c.stroke();
      }
      c.globalAlpha=1;
      const leaflet=(x,y,length,width,angle,k)=>koba(c,x,y,length,width*2,angle,k);
      for(const t of w.trees) {
        seed=(t.id+1)*7919;
        c.save();c.translate(t.x,t.z);
        // 枝を広げた、左右のそろわない樹冠。枝の先に、羽のような葉（奇数羽状複葉）が付く
        // 枝の数・向き・長さを木ごとに変え、どの木も同じ星形に見えないようにする（2026-11-29 ユーザー指示）
        const spread=0.5+rnd()*0.3+t.d*0.018, turn=rnd()*Math.PI*2, nb=4+Math.floor(rnd()*3);
        // 幹は葉より下なので先に描く（DESIGN.md 9-7 の5）。見やすさのため、どの木にも同じ倍率で太く描く（掻ける木かどうかで変えない）
        const r=Math.max(0.07,t.r*TRUNK_LOOK); // 幹は実際の太さの7倍（どの木にも同じ倍率。2026-11-26 ユーザー指示）
        c.globalAlpha=0.8;c.strokeStyle=C.hi;c.lineWidth=0.025;
        for(let b=0;b<3;b++){const a=turn+b*2.1;c.beginPath();c.moveTo(0,0);c.lineTo(Math.cos(a)*(r+0.09),Math.sin(a)*(r+0.09));c.stroke();}
        c.globalAlpha=1;mikiUe(c,0,0,r,0.02);
        for(let b=0;b<nb;b++) {
          const angle=turn+(b+(rnd()-0.5)*0.8)*Math.PI*2/nb;
          c.save();c.rotate(angle);const reach=spread*(0.55+rnd()*0.6), bend=(rnd()-0.5)*0.3;
          c.strokeStyle=C.hi;c.globalAlpha=0.55;c.lineWidth=0.018;
          c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(bend,reach*0.5,0,reach);c.stroke();
          const pairs=Math.max(2,Math.min(5,Math.round(reach*4.5)));
          c.globalAlpha=1;
          for(let j=0;j<pairs;j++) {
            const y=0.18+(reach-0.25)*j/pairs,len=(0.31-j*0.025)*(0.85+rnd()*0.3);
            leaflet(0,y,len,0.085,-1.05+(rnd()-0.5)*0.25,(b+j)%3);
            leaflet(0,y+0.045,len*0.92,0.08,1.05+(rnd()-0.5)*0.25,(b+j+1)%3);
          }
          c.globalAlpha=1;leaflet(0,reach*0.79,0.29,0.09,0,b%3);
          // 幹の縁に葉をかぶせる（切り株に葉が付いたように見えないように。幹の太さは見えるまま。DESIGN.md 11-4 の3）
          for(const [dx,sp] of [[-0.35,-0.5],[0.35,0.55]]) leaflet(r*dx,r*0.42,Math.max(0.2,r*1.05),Math.max(0.06,r*0.28),sp+(rnd()-0.5)*0.4,(b+1)%3);
          c.restore();
        }
        c.restore();
      }
      geo.walkArt={trees:w.trees,season,paper,origin,size};
    }
    const a=geo.walkArt;
    ctx.fillStyle=S.bg;ctx.fillRect(0,0,W,H);
    ctx.drawImage(a.paper,X(-a.origin),Z(-a.origin),a.size*geo.k,a.size*geo.k);
    label('日だまり',X(w.sunny.x),Z(w.sunny.z),'center',C.hi);
    for(const t of w.trees) if(w.checked.has(t.id)) {
      // 調べた木の目印：墨の細い輪（生漆の輪は、葉の無い淡い中心と同じ色で見えなかったため。2026-11-26）
      ctx.strokeStyle=C.sumi;ctx.lineWidth=2;ctx.beginPath();ctx.arc(X(t.x),Z(t.z),Math.max(4,t.r*geo.k*TRUNK_LOOK)+3,0,Math.PI*2);ctx.stroke();
    }
    if(w.look!=null) {
      const t=w.trees[w.look];ctx.strokeStyle=C.sumi;ctx.lineWidth=1.5;
      ctx.beginPath();ctx.ellipse(X(t.x),Z(t.z),geo.k*0.87,geo.k*0.94,-0.15,0,Math.PI*2);ctx.stroke();
    }
    if(w.target) {
      ctx.strokeStyle=C.sumi;ctx.lineWidth=2;const tx=X(w.target.x),tz=Z(w.target.z);
      ctx.beginPath();ctx.moveTo(tx-6,tz-6);ctx.lineTo(tx+6,tz+6);ctx.moveTo(tx+6,tz-6);ctx.lineTo(tx-6,tz+6);ctx.stroke();
    }
    const fx=-Math.sin(w.yaw),fz=-Math.cos(w.yaw),px=X(w.me.x),pz=Z(w.me.z);
    ctx.fillStyle=C.sumi;ctx.strokeStyle=C.nama;ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(px+fx*13,pz+fz*13);ctx.lineTo(px-fz*8-fx*7,pz+fx*8-fz*7);ctx.lineTo(px+fz*8-fx*7,pz-fx*8-fz*7);ctx.closePath();ctx.fill();ctx.stroke();
  }

  // ---------- 林（木を選ぶ・旧） ----------
  function drawForest(w) {
    const S = C.season[season];
    ctx.fillStyle = S.bg; ctx.fillRect(0, 0, W, H);
    const gy = H * 0.8;
    ctx.fillStyle = S.main; ctx.globalAlpha = 0.35; ctx.fillRect(0, gy - H * 0.12, W, H); ctx.globalAlpha = 1;
    const list = [...w.trees].sort((a, b) => a.z - b.z);
    geo.trees = [];
    for (const t of list) {
      const f = 1 - -t.z * 0.2;
      const base = gy + t.z * H * 0.08;
      const tw = Math.max(6, t.d * (W / 95) * f);
      const x = W / 2 + t.x * W * 0.28 * f - tw / 2;
      trunkStrip(x, 0, tw, base);
      roundShade(x + tw / 2, tw / 2, 0, base);
      ctx.strokeStyle = C.sumi; ctx.lineWidth = 1; ctx.globalAlpha = 0.5;
      ctx.beginPath(); ctx.ellipse(x + tw / 2, base, tw * 0.7, 4, 0, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
      if (w.picked === t.id) {
        ctx.strokeStyle = t.d >= 10 ? C.sumi : C.hi; ctx.lineWidth = 2;
        ctx.strokeRect(x - 4, 8, tw + 8, base - 8);
        label(`約${t.d}cm`, x + tw / 2, base + 18, 'center');
      }
      geo.trees.unshift({ id: t.id, x0: x, x1: x + tw, base: base + 8 });
    }
  }

  function label(text, x, y, align = 'left', color = C.sumi, size = 12) {
    ctx.font = `${size}px ${UI_FONT}`; ctx.textAlign = align; ctx.textBaseline = 'middle';
    if (season === 'fuyu') { ctx.strokeStyle = C.season.fuyu.bg; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeText(text, x, y); } // 枝に重なっても読めるように縁取る
    ctx.fillStyle = season === 'seika' ? C.nama : color; ctx.fillText(text, x, y);
  }

  // ---------- 上から見た図の共通 ----------
  function topSetup(w) {
    geo.k = Math.min(W, H) / (2 * w.span);
    ctx.fillStyle = C.season[season].bg; ctx.fillRect(0, 0, W, H);
    jimen(season === 'mebuki' ? e.tsuchi : e.yuki, W / 2 - w.cx * geo.k, H / 2 - w.cz * geo.k, Math.max(240, 4 * geo.k));
  }
  const TX = (w, x) => W / 2 + (x - w.cx) * geo.k;
  const TZ = (w, z) => H / 2 + (z - w.cz) * geo.k;

  function bareTree(x, y, r) { // 冬の木を上から：樹皮の幹と、二股に分かれる枝
    ctx.fillStyle = C.hi;
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05 + r + Math.sin(x + i * 2.3) * 0.25, l = r * (2.6 + Math.sin(y + i * 1.7) * 0.7), mx = x + Math.cos(a) * l * 0.55, my = y + Math.sin(a) * l * 0.55;
      eda(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, r * 0.5);
      for (const d of [0.55, -0.5]) eda(mx, my, mx + Math.cos(a + d) * l * 0.45, my + Math.sin(a + d) * l * 0.45, r * 0.25);
    }
    mikiUe(ctx, x, y, r * 0.8, 1);
  }

  // ---------- 倒す向き ----------
  function drawMuki(w) {
    topSetup(w);
    const x0 = TX(w, 0), z0 = TZ(w, 0);
    ctx.setLineDash([5, 6]); ctx.strokeStyle = C.hi; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(x0, z0, w.zoneR * geo.k, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    // 開いている向き（2つ）を、薄い扇形で見せる
    for (const g of w.gaps || []) {
      ctx.fillStyle = C.season.fuyu.main; ctx.globalAlpha = 0.3;
      ctx.beginPath(); ctx.moveTo(x0, z0); ctx.arc(x0, z0, w.treeH * 1.15 * geo.k, g.from, g.to); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1;
    }
    // 置き場（片付けのときに枝を運ぶ所）
    const pl = { x: 3.2, z: 1.3 };
    ctx.setLineDash([3, 4]); ctx.strokeStyle = C.sumi; ctx.lineWidth = 1;
    ctx.strokeRect(TX(w, pl.x) - 9, TZ(w, pl.z) - 9, 18, 18); ctx.setLineDash([]);
    for (const o of w.others) bareTree(TX(w, o.x), TZ(w, o.z), Math.max(3, o.d * 0.35));
    label('置き場', TX(w, pl.x) + 13, TZ(w, pl.z));
    label('人を入れない範囲（木の高さの2倍）', x0, z0 - w.zoneR * geo.k + 14, 'center', C.hi);
    if (w.dir != null) {
      const ex = TX(w, Math.cos(w.dir) * w.treeH), ez = TZ(w, Math.sin(w.dir) * w.treeH);
      ctx.strokeStyle = w.dirOk ? C.sumi : C.shu; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x0, z0); ctx.lineTo(ex, ez); ctx.stroke();
      const a = w.dir;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(ex + Math.cos(a + 2.5) * 16, ez + Math.sin(a + 2.5) * 16); ctx.lineTo(ex, ez);
      ctx.lineTo(ex + Math.cos(a - 2.5) * 16, ez + Math.sin(a - 2.5) * 16); ctx.stroke();
      label('倒れる所', ex + Math.cos(a) * 18, ez + Math.sin(a) * 18 + 4, Math.cos(a) < 0 ? 'right' : 'left', w.dirOk ? C.sumi : C.shu);
    }
    ctx.fillStyle = C.sumi; ctx.beginPath(); ctx.arc(x0, z0, 7, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = C.nama; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x0, z0, 3, 0, Math.PI * 2); ctx.stroke();
    label('この木', x0 + 12, z0 - 12);
  }

  // ---------- 片付け ----------
  function bundle(x, y, s, grabbed) {
    for (let i = -3; i <= 3; i++) {
      const y0 = y + i * s * 0.12, y1 = y + i * s * 0.08 - s * 0.1;
      ctx.fillStyle = i % 2 ? C.hi : C.katsu;
      eda(x - s, y0, x + s, y1, Math.max(3, s * 0.13));
      eda(x + s * 0.2, (y0 + y1) / 2, x + s * 0.75, y1 + (i % 2 ? -1 : 1) * s * 0.16, Math.max(1.6, s * 0.06));
    }
    ctx.lineCap = 'round'; ctx.strokeStyle = C.sumi; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x, y - s * 0.45); ctx.lineTo(x, y + s * 0.4); ctx.stroke();
    ctx.strokeStyle = C.ame; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y - s * 0.45); ctx.lineTo(x, y + s * 0.4); ctx.stroke();
    if (grabbed) { ctx.strokeStyle = C.sumi; ctx.lineWidth = 1.5; ctx.strokeRect(x - s - 5, y - s * 0.6, 2 * s + 10, s * 1.2); }
  }

  function drawFallen(w) {
    topSetup(w);
    for (const o of w.others) bareTree(TX(w, o.x), TZ(w, o.z), Math.max(3, o.d * 0.35));
    const p = w.pile;
    ctx.setLineDash([4, 5]); ctx.strokeStyle = C.sumi; ctx.lineWidth = 1.2;
    ctx.strokeRect(TX(w, p.x - p.r), TZ(w, p.z - p.r), 2 * p.r * geo.k, 2 * p.r * geo.k); ctx.setLineDash([]);
    label('置き場', TX(w, p.x), TZ(w, p.z - p.r) - 10, 'center');
    // 倒れた幹
    const tw = Math.max(10, 0.18 * geo.k), tl = 7.7 * geo.k;
    ctx.save(); ctx.translate(TX(w, 0), TZ(w, 0)); ctx.rotate(w.dir - Math.PI / 2);
    trunkStrip(-tw / 2, 0.3 * geo.k, tw, tl); roundShade(0, tw / 2, 0.3 * geo.k, tl);
    ctx.strokeStyle = C.sumi; ctx.lineWidth = 1; ctx.strokeRect(-tw / 2, 0.3 * geo.k, tw, tl); ctx.restore();
    kirikabu(TX(w, 0), TZ(w, 0), Math.max(8, 0.12 * geo.k));
    label('切り株', TX(w, 0) + 10, TZ(w, 0) - 12);
    let stack = 0;
    for (const b of w.bundles) {
      if (b.carried) { bundle(TX(w, p.x), TZ(w, p.z) + 10 - stack * 7, 0.45 * geo.k, false); stack++; }
    }
    for (const b of w.bundles) if (!b.carried) bundle(TX(w, b.x), TZ(w, b.z), 0.55 * geo.k, w.grab === b.id);
  }

  // ---------- 芽吹き ----------
  function drawMebuki(w) {
    topSetup(w);
    const G = w.G;
    const main = C.season.mebuki.main, cs = G.size * geo.k;
    for (let j = 0; j < G.n; j++) for (let i = 0; i < G.n; i++) {
      if (!w.grass[j * G.n + i]) continue;
      const x = TX(w, G.x0 + i * G.size), y = TZ(w, G.z0 + j * G.size);
      for (let q = 0; q < 5; q++) {
        const h = (n) => { const v = Math.sin((i * 12.9898 + j * 78.233 + q * 37.719 + n) * 1.7) * 43758.5453; return v - Math.floor(v); }; // 並びがそろわないように散らす
        const bx = x + h(1) * cs, by = y + h(2) * cs, t = (i * 3 + j * 5 + q) % 4;
        ctx.fillStyle = t ? main : C.season.shoka.main;
        for (const d of [-4, 0.5, 4.5]) eda(bx, by + 5, bx + d + (q % 2 ? 1 : -1), by - 6 + Math.abs(d) * 0.6, 2.4);
      }
    }
    // 切り株
    kirikabu(TX(w, 0), TZ(w, 0), Math.max(14, 0.145 * geo.k)); // 実際の1.8倍（DESIGN.md 11-4 の4）
    for (const q of w.sprouts) sprout(w, q);
  }

  function sprout(w, q) {
    const x = TX(w, q.x), y = TZ(w, q.z);
    if (q.cut) { ctx.fillStyle = C.hi; ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill(); return; }
    const big = w.years > 1;
    const r = (big ? 0.24 : 0.14) * geo.k;
    const shake = q.hit > 0 ? Math.sin(q.hit * 40) * 3 : 0;
    ctx.save(); ctx.translate(x + shake + q.bend * r * 0.9, y + q.bend * r * 0.4);
    ctx.scale(1, 1 - q.bend * 0.55);
    // 開いたばかりの芽は赤く、育つと緑の葉になる
    const n = big ? 5 : 3;
    for (let i = 0; i < n; i++) {
      ctx.save(); ctx.rotate((i + ((q.id * 7 + i * 5) % 4) * 0.08) / n * Math.PI * 2 + q.id * 1.3);
      hane(ctx, r * (big ? 1.25 : 1.5) * (1 - ((i * 3 + q.id) % 3) * 0.1), big ? 4 : 2, big ? (i + q.id) % 3 : 3, 1.4);
      ctx.restore();
    }
    if (big) for (let i = 0; i < 2; i++) { ctx.save(); ctx.rotate(i * 2.6 + q.id); hane(ctx, r * 0.5, 2, 3, 1); ctx.restore(); }
    ctx.restore();
    if (q.tagged) {
      ctx.strokeStyle = C.sumi; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = C.nama; ctx.lineWidth = 4; ctx.stroke();
    }
  }

  // ---------- 根元（受け口・追い口・倒れる） ----------
  function drawBase(w) {
    const S = C.season[season];
    ctx.fillStyle = S.bg; ctx.fillRect(0, 0, W, H);
    const ppc0 = Math.min(W / 40, H / 70);
    const zoom = w.felled ? 1 : 1 - 0.93 * w.fall; // 切り口の場面では、切り株に寄って見せる
    const ppc = ppc0 * zoom;
    const gy = H * (0.82 - (w.felled ? 0 : 0.1 * w.fall));
    Object.assign(geo, { ppc, gy });
    const X = (s) => W / 2 + s * ppc, Y = (h) => gy - h * ppc;
    const D = w.D, R = D / 2;
    // 冬の林の遠景（細い幹を薄く並べる。遠くのものなので、切り株に寄っても大きさは変えない。2026-12-05 桜井スキルの見直し #010・#063）
    // 描くのは一度だけで、あとはその絵を写す（地面より下は、このあと地面の絵で隠れる）
    if (!geo.enkei || geo.enkei.W !== W || geo.enkei.H !== H) {
      const cv = document.createElement('canvas'), q = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.ceil(W * q); cv.height = Math.ceil(H * q);
      const keep = ctx; ctx = cv.getContext('2d'); ctx.scale(q, q);
      let sd = 97; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
      for (let layer = 0; layer < 2; layer++) {
        const n = layer ? 9 : 14, wMax = layer ? 9 : 5;
        for (let i = 0; i < n; i++) {
          const x = (i + 0.2 + rnd() * 0.6) / n * W, tw = 2 + rnd() * wMax;
          ctx.globalAlpha = layer ? 0.5 : 0.28;
          trunkStrip(x - tw / 2, 0, tw, H);
          ctx.fillStyle = S.main;
          for (let k = 0; k < 3; k++) { const y = H * (0.08 + rnd() * 0.4), sgn = rnd() < 0.5 ? -1 : 1; eda(x, y, x + sgn * (10 + rnd() * 22), y - 8 - rnd() * 16, Math.max(1.4, tw * 0.3)); }
        }
      }
      ctx = keep; geo.enkei = { W, H, cv };
    }
    ctx.drawImage(geo.enkei.cv, 0, 0, W, H);
    // 地面
    ctx.save(); ctx.beginPath(); ctx.rect(0, gy, W, H - gy); ctx.clip(); jimen(e.yuki, 0, gy, 360, gy); ctx.restore();
    ctx.strokeStyle = C.hi; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();

    const uh = w.uke.h || 0, ud = w.uke.depth * D, od = w.oi.depth * D, oh = w.oi.h || uh + 2;
    const cutH = w.uke.depth > 0 ? uh : 0;
    const hingeS = -R + ud;

    // 切り株（切った高さより下）
    if (cutH > 0) {
      trunkStrip(X(-R), Y(cutH), D * ppc, cutH * ppc);
      roundShade(X(0), R * ppc, Y(cutH), cutH * ppc);
    }
    // 上の部分（倒れるときは、つるを軸に回る）
    const topH = 800;
    ctx.save();
    if (w.felled) ctx.globalAlpha = 0; // 倒した木は運び出したので描かない
    if (w.fall > 0) { ctx.translate(X(hingeS), Y(uh)); ctx.rotate(-w.fall * Math.PI / 2 * 0.98); ctx.translate(-X(hingeS), -Y(uh)); }
    ctx.save();
    ctx.beginPath();
    // 受け口（くさび）を取り除いた形で切り抜く
    ctx.moveTo(X(-R), Y(topH)); ctx.lineTo(X(R), Y(topH)); ctx.lineTo(X(R), Y(cutH));
    ctx.lineTo(X(-R), Y(cutH));
    if (ud > 0) { ctx.lineTo(X(-R), Y(uh)); ctx.lineTo(X(-R + ud), Y(uh)); ctx.lineTo(X(-R), Y(uh + ud * 0.9)); }
    ctx.closePath(); ctx.clip('evenodd');
    // 切り口のそばの樹皮が切り株とそろうように、切り口から上へ貼る
    ctx.save(); ctx.translate(0, Y(cutH)); ctx.scale(1, -1); trunkStrip(X(-R), 0, D * ppc, (topH - cutH) * ppc); ctx.restore();
    roundShade(X(0), R * ppc, Y(topH), (topH - cutH) * ppc);
    ctx.restore();
    ctx.restore();

    if (w.fall === 0) {
      // 受け口の切り口
      if (ud > 0) {
        ctx.fillStyle = S.bg; ctx.beginPath();
        ctx.moveTo(X(-R), Y(uh)); ctx.lineTo(X(-R + ud), Y(uh)); ctx.lineTo(X(-R), Y(uh + ud * 0.9)); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = C.sumi; ctx.lineWidth = 2; ctx.stroke();
        label('受け口', X(-R) - 8, Y(uh + ud * 0.45), 'right');
      }
      // 追い口の切り口
      if (od > 0) {
        ctx.strokeStyle = C.sumi; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(X(R), Y(oh)); ctx.lineTo(X(R - od), Y(oh)); ctx.stroke();
        label('追い口', X(R) + 8, Y(oh), 'left');
      }
      // つる（切り残し）
      if (ud > 0 && w.step === 'oi') {
        const hx0 = X(-R + ud), hx1 = X(R - od);
        ctx.strokeStyle = w.fail > 0 ? C.shu : C.ame; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(hx0, Y(uh + 1)); ctx.lineTo(Math.max(hx0, hx1), Y(uh + 1)); ctx.stroke();
        label('つる', (hx0 + hx1) / 2, Y(uh) + 16, 'center', w.fail > 0 ? C.shu : C.sumi);
      }
      // 伐る高さの目安
      if (w.step === 'uke' && w.uke.depth === 0) {
        ctx.setLineDash([4, 5]); ctx.strokeStyle = C.hi; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(X(-R - 6), Y(20)); ctx.lineTo(X(R + 6), Y(20)); ctx.stroke(); ctx.setLineDash([]);
        label('この線より下で伐る', X(R + 7), Y(20), 'left', C.hi);
      }
      if (w.sawing) saw(w.sawing === 'uke' ? X(-R + ud) : X(R - od), w.sawing === 'uke' ? Y(uh) : Y(oh), w.sawing === 'uke' ? -1 : 1);
    }
    if (w.felled) {
      // 切り口（上から少し見下ろした楕円）から、白い樹液がにじむ
      const cy = Y(cutH), rx = R * ppc, ry = rx * 0.32;
      ctx.fillStyle = '#D9CDB2'; ctx.strokeStyle = C.hi; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(X(0), cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 0.8; ctx.globalAlpha = 0.5;
      for (const k of [0.35, 0.65]) { ctx.beginPath(); ctx.ellipse(X(0), cy, rx * k, ry * k, 0, 0, Math.PI * 2); ctx.stroke(); }
      ctx.globalAlpha = 1;
      ctx.fillStyle = C.nama; ctx.strokeStyle = 'rgba(42,38,34,0.45)'; ctx.lineWidth = 1;
      for (let i = 0; i < 7; i++) {
        const a = i * 0.9, rr = 0.82 - (i % 3) * 0.06;
        const x = X(0) + Math.cos(a) * rx * rr, y = cy + Math.sin(a) * ry * rr;
        ctx.beginPath(); ctx.ellipse(x, y, 3.5, 3, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      label('切り口から、白い樹液がにじむ', X(0), cy - ry - 18, 'center');
    }
  }

  function saw(x, y, side) { // チェンソー（刃を幹に当てた形）
    ctx.save(); ctx.translate(x, y); ctx.scale(side, 1);
    ctx.fillStyle = C.hi; ctx.strokeStyle = C.sumi; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.rect(-6, -5, 70, 10); ctx.fill(); ctx.stroke();       // 刃（ガイドバー）
    ctx.fillStyle = C.ame; ctx.beginPath(); ctx.rect(60, -16, 44, 30); ctx.fill(); ctx.stroke(); // 本体
    ctx.restore();
  }

  return { resize, render, hit };
}

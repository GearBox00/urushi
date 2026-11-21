// 「木を選ぶ」「伐採」「芽吹き」の手順と判定（2D版と3D版で共通）。
// どの場面も同じ形で外に見せる：state() / setTool(t) / pointer(type, p) / update(dt) / action() / sheetNext() / world()
// p（指の位置）は、world().kind ごとに決まった座標で受け取る。
//   forest … { id }（触れた木）
//   top    … { x, z, id? }（地面の上の位置 m。上から見た図。z が大きいほど手前）
//   base   … { s, h }（幹の根元を横から見た位置 cm。s は幹の中心からの横の距離。倒す側が負＝画面の左）
// 数字の出典：00.書類関連/05.メモ/20261121_漆の調査まとめ.md、04.仕様と取り決め/20261121_漆をとってみる_体験の流れ.md
// 遊びの決まり（2026-11-22）：00.書類関連/05.メモ/20261121_桜井スキルでの点検.md

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const blank = () => ({ message: '', feedback: '', feedbackLevel: '', action: null, sheet: null, done: false });
const pick = (s) => ({ message: s.message, feedback: s.feedback, feedbackLevel: s.feedbackLevel, action: s.action, sheet: s.sheet, done: s.done });
const noop = () => {};

// ================= 1. 木を選ぶ =================
export function createErabu(o = {}) {
  const sfx = o.sfx || noop;
  // 太さ（cm）。10〜15cm に育った木だけが掻ける
  const trees = [
    { id: 0, x: -1.5, z: -0.9, d: 7 }, { id: 1, x: -0.7, z: -0.2, d: 13 }, { id: 2, x: 0.05, z: -1.2, d: 5 },
    { id: 3, x: 0.75, z: -0.35, d: 9 }, { id: 4, x: 1.5, z: -0.8, d: 14 },
  ];
  const s = { ...blank(), picked: null };
  s.message = '林の中から、漆を掻く木を一本選びます。指で木に触れてください。';

  return {
    state: () => ({ season: 'shoka', seasonName: '初夏', title: '木を選ぶ', tools: null, ...pick(s) }),
    setTool: noop,
    pointer(type, p) {
      if (type !== 'down' || !p || p.id == null || s.sheet) return false;
      const t = trees[p.id]; s.picked = t.id;
      if (t.d < 10) {
        s.feedback = `太さ約${t.d}cm。まだ若い木です。植えてから15年ほど、太さ10〜15cmほどに育った木から掻きます。別の木を選んでください。`;
        s.feedbackLevel = 'warn'; sfx('ng');
      } else {
        s.feedback = ''; s.feedbackLevel = ''; sfx('ok');
        s.sheet = {
          head: `太さ約${t.d}cm、植えてから15年ほどの木です`,
          lines: ['この木から、この夏のあいだ漆を採ります。', '漆を採り終えた木は弱るため、冬に伐ります。この木にとって、最後の一年が始まります。'],
          primary: '目立てへ',
        };
      }
      return true;
    },
    update: noop, action: noop,
    sheetNext() { s.sheet = null; s.done = true; },
    world: () => ({ kind: 'forest', trees, picked: s.picked }),
  };
}

// ================= 7. 伐採 =================
const TREE_H = 8; // 木の高さ（m）。人を入れない範囲は、その2倍
const D_CM = 12;  // 幹の太さ（cm）
// 倒してよい向き（atan2(z, x)。上から見た図で 0 が右、画面の下が +z）
// 広い向き：左下の開けた斜面。安全だが、置き場まで遠い
// 狭い向き：右下の木の間。置き場に近いが、倒れる向きが少しずれると、隣の木に掛かる
const GAPS = [
  { id: 'hiroi', from: 2.15, to: 3.1, name: '左下の開けた斜面', note: '広く開けていて安全です。そのかわり、置き場まで枝を遠く運びます。' },
  { id: 'semai', from: 0.62, to: 0.92, name: '右下の木の間', note: '置き場に近く、片付けが楽です。そのかわり、すき間が狭く、倒れる向きが少しでもずれると隣の木に掛かります。' },
];
const PILE = { x: 3.2, z: 1.3, r: 1.0 };

export function createBassai(o = {}) {
  const sfx = o.sfx || noop, sawSound = o.saw || noop, shake = o.shake || noop;
  // まわりの木（m）。2つの向きだけが開けている
  const others = [];
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const inGap = (a, m) => GAPS.some((g) => a > g.from - m && a < g.to + m);
  while (others.length < 22) {
    const a = rnd() * Math.PI * 2, d = 2.5 + rnd() * 12;
    if (inGap(a, 0.06)) continue;
    others.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, d: 8 + rnd() * 8 });
  }
  // 狭い向きの両脇には、必ず近い木を立てる（掛かる相手を見せる）
  for (const a of [GAPS[1].from - 0.08, GAPS[1].to + 0.08]) others.push({ x: Math.cos(a) * 4.5, z: Math.sin(a) * 4.5, d: 13 });

  const s = {
    ...blank(), step: 'muki', dir: null, gap: null, fallDir: null, hung: false,
    uke: { depth: 0, h: 0 }, oi: { depth: 0, h: 0 }, saw: null, fall: 0, failFlash: 0, landed: false,
    bundles: [], grab: null, pile: PILE,
  };

  function enter(step) {
    s.step = step; s.feedback = ''; s.feedbackLevel = ''; s.action = null;
    if (step === 'muki') s.message = '漆を掻いた木は弱り、やがて枯れます。伐ることで、根から次の芽が出ます。まず倒す向きを決めます。木のまわりを指でなぞってください。開いている向きは2つあります。';
    if (step === 'uke') s.message = '倒す側（左）の根元に、くさび形の「受け口」を切ります。幹の左側に指を当てたまま押さえると、チェンソーが切り進みます。太さの4分の1から3分の1ほどで指を離します。';
    if (step === 'oi') s.message = '反対側（右）から「追い口」を切ります。受け口との間に、太さの1割ほどの切り残し（つる）を残して止めます。つるの残し方がずれるほど、倒れる向きもずれます。';
    if (step === 'katazuke') s.message = '枝を払い、束ねました。束を指で引いて、置き場まで運び出してください。芽は日当たりのよい所に出ます。伐ったら必ず片付けます。';
  }
  enter('muki');

  const hinge = () => 1 - s.uke.depth - s.oi.depth;
  const gapOf = (a) => GAPS.find((g) => a > g.from && a < g.to) || null;

  function makeBundles() {
    const c = Math.cos(s.fallDir), z = Math.sin(s.fallDir);
    const ts = [2.2, 3.6, 5.0, 6.3, 7.4];
    s.bundles = ts.map((t, i) => ({ id: i, x: c * t + (i % 2 ? 0.55 : -0.55) * -z, z: z * t + (i % 2 ? 0.55 : -0.55) * c, carried: false }));
    if (s.hung) {
      // 掛かった木を外したぶん、枝が散らばって束が増える
      for (let i = 0; i < 2; i++) s.bundles.push({ id: 5 + i, x: c * (4 + i * 2) + 1.1 * -z, z: z * (4 + i * 2) + 1.1 * c, carried: false });
    }
  }

  function pointer(type, p) {
    if (s.sheet) return false;
    if (s.step === 'muki') {
      if (type === 'up' || !p) return true;
      if (Math.hypot(p.x, p.z) < 0.6) return true;
      let a = Math.atan2(p.z, p.x); if (a < 0) a += Math.PI * 2;
      s.dir = a; s.gap = gapOf(a);
      if (s.gap) {
        s.feedback = `${s.gap.name}。${s.gap.note}`; s.feedbackLevel = s.gap.id === 'hiroi' ? 'good' : 'warn';
        s.action = { label: 'この向きに倒す' };
      } else {
        s.feedback = 'その向きには、ほかの木があります。倒れた木が掛かってしまいます。'; s.feedbackLevel = 'warn';
        s.action = null;
      }
      return true;
    }
    if (s.step === 'uke' || s.step === 'oi') {
      if (type === 'up') { if (s.saw) stopSaw(); return true; }
      if (type !== 'down' || !p) return true;
      if (Math.abs(p.s) > D_CM / 2 + 3 || p.h > 70) return false;
      if (s.step === 'uke') {
        if (p.s > 0) { s.feedback = '受け口は、倒したい側（左）から切ります。'; s.feedbackLevel = 'info'; return true; }
        if (s.uke.depth === 0) {
          if (p.h > 20) { s.feedback = '切り株を長く残すと、折れやすい芽が出てしまいます。地面の近く（地際）で伐ります。'; s.feedbackLevel = 'warn'; sfx('ng'); return true; }
          s.uke.h = clamp(p.h, 4, 20);
        }
      } else {
        if (p.s < 0) { s.feedback = '追い口は、受け口の反対側（右）から切ります。'; s.feedbackLevel = 'info'; return true; }
        s.oi.h = s.uke.h + 2;
      }
      s.saw = { t: 0 }; s.feedback = ''; s.feedbackLevel = '';
      sawSound(true);
      return true;
    }
    if (s.step === 'katazuke') {
      if (type === 'down' && p) {
        let best = null, bd = 0.9;
        for (const b of s.bundles) {
          if (b.carried) continue;
          const d = p.id === b.id ? 0 : Math.hypot(b.x - p.x, b.z - p.z);
          if (d < bd) { bd = d; best = b; }
        }
        if (best) { s.grab = { b: best, dx: best.x - p.x, dz: best.z - p.z }; sfx('bundle'); return true; }
        return false;
      }
      if (type === 'move' && s.grab && p) { s.grab.b.x = p.x + s.grab.dx; s.grab.b.z = p.z + s.grab.dz; return true; }
      if (type === 'up' && s.grab) {
        const b = s.grab.b; s.grab = null;
        if (Math.hypot(b.x - s.pile.x, b.z - s.pile.z) < s.pile.r + 0.3) {
          b.carried = true; sfx('bundle');
          const left = s.bundles.filter((x) => !x.carried).length;
          s.feedback = left ? `あと${left}束です。` : ''; s.feedbackLevel = left ? 'info' : 'good';
          if (!left) {
            sfx('ok');
            s.sheet = {
              head: '片付けが終わりました',
              lines: [
                '昔は、伐った木の枝からも漆を採りました（枝掻き）。木は薪や、干し場の支柱にも使いました。',
                '切り株の切り口からは、白い樹液がにじみます。春になるまで乾きません。',
              ],
              primary: '春を待つ',
            };
            s.step = 'kirikuchi';
          }
        }
        return true;
      }
      return true;
    }
    return false;
  }

  function stopSaw() {
    s.saw = null; sawSound(false);
    if (s.step === 'uke') {
      const d = s.uke.depth;
      if (d < 0.22) { s.feedback = `いま太さの${Math.round(d * 100)}%。もう少し深く切ります。もう一度押さえてください。`; s.feedbackLevel = 'info'; }
      else if (d > 0.36) { s.feedback = '受け口が深すぎます。太さの3分の1までにします。やり直します。'; s.feedbackLevel = 'danger'; s.uke.depth = 0; sfx('ng'); }
      else { enter('oi'); s.feedback = 'ちょうどよい受け口です。斜めに切り下ろして、くさび形を取りました。'; s.feedbackLevel = 'good'; sfx('ok'); }
    } else if (s.step === 'oi') {
      const h = hinge();
      if (h > 0.16) { s.feedback = `まだ倒れません。つるが太さの${Math.round(h * 100)}%残っています。もう少し切り進めます。`; s.feedbackLevel = 'info'; return; }
      // つるが1割ちょうどに近いほど、決めた向きに倒れる。ずれるほど向きもずれる
      const err = Math.max(0, Math.abs(h - 0.1) - 0.02);
      const off = Math.min(0.5, err * 6) * (Math.random() < 0.5 ? -1 : 1);
      s.fallDir = s.dir + off;
      s.hung = !gapOf(s.fallDir) && !(s.gap && s.gap.id === 'hiroi'); // 広い向きは周りに木が無いので掛からない
      if (s.gap && s.gap.id === 'hiroi') s.fallDir = clamp(s.fallDir, GAPS[0].from + 0.02, GAPS[0].to - 0.02);
      s.hingeAt = h;
      s.step = 'fall'; s.fall = 0; s.action = null; s.landed = false;
      s.message = 'つるを残して止めました。つるが蝶番の代わりになり、木はゆっくり倒れていきます。';
      s.feedback = ''; s.feedbackLevel = '';
      sfx('creak');
    }
  }

  function update(dt) {
    if (s.saw) {
      s.saw.t += dt;
      if (s.step === 'uke') {
        s.uke.depth = Math.min(0.5, s.uke.depth + dt * 0.1);
        if (s.uke.depth >= 0.5) stopSaw();
      } else if (s.step === 'oi') {
        s.oi.depth = Math.min(1 - s.uke.depth, s.oi.depth + dt * 0.11);
        if (hinge() < 0.04) {
          s.saw = null; sawSound(false); s.oi.depth = 0; s.failFlash = 1.2; sfx('ng');
          s.feedback = 'つる（切り残し）が無くなりました。こうなると、木が思わぬ向きに倒れることがあります。追い口をやり直します。';
          s.feedbackLevel = 'danger';
        }
      }
    }
    if (s.failFlash > 0) s.failFlash = Math.max(0, s.failFlash - dt);
    if (s.step === 'fall') {
      s.fall = Math.min(1, s.fall + dt * (0.12 + s.fall * 0.9)); // ゆっくり傾きはじめ、だんだん速く
      if (s.fall >= 1 && !s.landed) { s.landed = true; sfx('fall'); shake(); }
      if (s.fall >= 1 && !s.sheet) {
        const hp = Math.round(s.hingeAt * 100);
        const good = Math.abs(s.hingeAt - 0.1) <= 0.02;
        s.sheet = s.hung ? {
          head: '隣の木に掛かってしまいました',
          lines: [`つるが太さの${hp}%で、倒れる向きが少しずれました。狭いすき間を抜けられず、隣の木に寄りかかりました。`, '引き外すのに手間がかかり、枝も散らばりました。片付ける束が増えます。'],
          primary: '片付ける',
        } : {
          head: good ? '狙いどおりに倒れました' : '木が倒れました',
          lines: [good ? `つるは太さの${hp}%。蝶番がよく効いて、決めた向きにまっすぐ倒れました。` : `つるは太さの${hp}%。倒れる向きが少しずれました。`, '15年育った木が倒れました。このあと枝を払い、束ねて運び出します。'],
          primary: '片付ける',
        };
      }
    }
  }

  function fallenView() {
    const pts = [{ x: 0, z: 0 }, s.pile, ...s.bundles];
    const xs = pts.map((p) => p.x), zs = pts.map((p) => p.z);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
    const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) / 2 + 1.6;
    return { cx, cz, span };
  }

  return {
    state: () => ({
      season: 'fuyu', seasonName: '冬',
      title: { muki: '伐採　倒す向き', uke: '伐採　受け口', oi: '伐採　追い口', fall: '伐採', katazuke: '伐採　片付け', kirikuchi: '伐採　切り口' }[s.step],
      tools: s.step === 'uke' || s.step === 'oi' ? ['saw'] : null, tool: 'saw', needTool: null,
      step: s.step, uke: { ...s.uke }, oi: { ...s.oi }, hinge: hinge(), dir: s.dir, gap: s.gap && s.gap.id, hung: s.hung, ...pick(s),
    }),
    setTool: noop,
    pointer, update,
    action() { if (s.step === 'muki' && s.gap) { sfx('ok'); enter('uke'); } },
    sheetNext() {
      s.sheet = null;
      if (s.step === 'fall') { makeBundles(); s.view = fallenView(); enter('katazuke'); }
      else if (s.step === 'kirikuchi') s.done = true;
    },
    world() {
      if (s.step === 'muki') return { kind: 'top', key: 'muki', span: 17, cx: 0, cz: 0, others, treeH: TREE_H, dir: s.dir, dirOk: !!s.gap, gaps: GAPS, zoneR: TREE_H * 2 };
      if (s.step === 'katazuke') return { kind: 'top', key: 'fallen', ...s.view, others, treeH: TREE_H, dir: s.fallDir, hung: s.hung, bundles: s.bundles, pile: s.pile, grab: s.grab && s.grab.b.id };
      return {
        kind: 'base', key: 'base', D: D_CM, uke: s.uke, oi: s.oi, fall: s.step === 'fall' ? easeFall(s.fall) : s.step === 'kirikuchi' ? 1 : 0,
        felled: s.step === 'kirikuchi', sawing: s.saw ? (s.step === 'uke' ? 'uke' : 'oi') : null, step: s.step, fail: s.failFlash, hinge: hinge(),
      };
    },
  };
}
const easeFall = (t) => t * t * (3 - 2 * t);

// ================= 8. 芽吹き =================
export function createMebuki(o = {}) {
  const sfx = o.sfx || noop;
  let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // 切り株のまわりの芽（m）。power：0＝押すと倒れる弱い芽 〜 3＝びくともしない芽
  // 見た目では見分けられない。押して、しなり方を見比べて選ぶ
  const POWER = [3, 1, 2, 0, 3, 1, 2, 0];
  const sprouts = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + rnd() * 0.5, d = 0.5 + rnd() * 0.55;
    sprouts.push({ id: i, x: Math.cos(a) * d, z: Math.sin(a) * d, power: POWER[i], tested: false, bend: 0, tagged: false, cut: false, hit: 0 });
  }
  // 草（下刈りの対象）：切り株のまわり 3.2m 四方の格子
  const G = { x0: -1.6, z0: -1.6, n: 10, size: 3.2 / 10 };
  const grass = new Array(G.n * G.n).fill(true);
  const s = { ...blank(), step: 'kari', tool: 'kama', down: false, press: null, years: 1, lostSprouts: 0, last: null };
  s.message = '翌春。切り株のまわりから、芽がいくつも出てきました。カマで、まわりの草を刈ります（下刈り）。芽を刈ってしまわないよう、よけてなぞってください。';

  const alive = () => sprouts.filter((q) => !q.cut);
  const nearSprout = (p, r) => {
    if (p.id != null) { const q = sprouts.find((x) => x.id === p.id && !x.cut); if (q) return q; }
    let best = null, bd = r;
    for (const q of sprouts) { if (q.cut) continue; const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; best = q; } }
    return best;
  };

  function mowAt(x, z) {
    const q = nearSprout({ x, z }, 0.13);
    if (q) {
      // 芽を刈ってしまう。ただし、元気な芽（2以上）が2本より少なくならないようにする（選べなくなるため）
      const strongLeft = alive().filter((a) => a.power >= 2 && a !== q).length;
      if (q.power >= 2 && strongLeft < 2) { q.hit = 0.6; s.feedback = 'それは漆の芽です。危うく刈るところでした。'; s.feedbackLevel = 'warn'; return; }
      q.cut = true; s.lostSprouts++; sfx('ng');
      s.feedback = 'しまった、漆の芽を刈ってしまいました。芽はよけて刈ります。'; s.feedbackLevel = 'danger';
      return;
    }
    let any = false;
    for (let j = 0; j < G.n; j++) for (let i = 0; i < G.n; i++) {
      const cx = G.x0 + (i + 0.5) * G.size, cz = G.z0 + (j + 0.5) * G.size;
      if (grass[j * G.n + i] && Math.hypot(cx - x, cz - z) < 0.3) { grass[j * G.n + i] = false; any = true; }
    }
    if (any) sfx('mow');
    const left = grass.filter(Boolean).length / grass.length;
    if (left < 0.2 && !s.sheet) {
      sfx('ok');
      s.sheet = {
        head: '下刈りが終わりました',
        lines: [s.lostSprouts ? `芽を${s.lostSprouts}本刈ってしまいました。残った芽から選びます。` : '芽を一本も刈らずに済みました。', 'それから2〜3年。芽は人の背ほどに伸びました。'],
        primary: '2〜3年後へ',
      };
    }
  }
  function mow(p) {
    const from = s.last || p;
    const n = Math.max(1, Math.ceil(Math.hypot(p.x - from.x, p.z - from.z) / 0.1));
    for (let i = 1; i <= n && !s.sheet; i++) mowAt(from.x + ((p.x - from.x) * i) / n, from.z + ((p.z - from.z) * i) / n);
    s.last = p;
  }

  const POWER_TEXT = ['押すと倒れてしまいます。弱い芽です。', '大きくしなります。あまり強くない芽です。', '少ししなりますが、戻ります。元気な芽です。', 'びくともしません。とても元気な芽です。'];

  function pointer(type, p) {
    if (s.sheet) return false;
    if (type === 'up') { s.down = false; s.press = null; s.last = null; return true; }
    if (!p) return true;
    if (s.step === 'kari') {
      if (type === 'down') { s.down = true; s.last = null; }
      if (s.down) mow(p);
      return true;
    }
    if (s.step === 'erabi' && type === 'down') {
      const q = nearSprout(p, 0.35);
      if (!q) return false;
      if (s.tool === 'te') {
        q.tested = true; s.press = q; sfx('press', q.power >= 2);
        s.feedback = POWER_TEXT[q.power]; s.feedbackLevel = q.power >= 2 ? 'good' : 'info';
      } else if (s.tool === 'tape') {
        if (q.tagged) { q.tagged = false; s.feedback = 'テープを外しました。'; s.feedbackLevel = 'info'; }
        else if (!q.tested) { s.feedback = '先に「手」で押して、元気な芽かどうか確かめます。'; s.feedbackLevel = 'info'; }
        else if (q.power === 0) { s.feedback = 'その芽は、押すと倒れる弱い芽です。残すのは元気な芽です。'; s.feedbackLevel = 'warn'; sfx('ng'); }
        else if (sprouts.filter((x) => x.tagged).length >= 3) { s.feedback = '残す芽は2〜3本です。別の芽のテープを外してから巻きます。'; s.feedbackLevel = 'warn'; }
        else { q.tagged = true; s.feedback = '目印のテープを巻きました。'; s.feedbackLevel = 'good'; sfx('tape'); }
        const n = sprouts.filter((x) => x.tagged).length;
        s.action = n >= 2 ? { label: `ほかの芽を切る（${n}本を残す）` } : null;
      }
      return true;
    }
    return true;
  }

  function update(dt) {
    for (const q of sprouts) {
      // 押している間、弱い芽ほど大きくしなる
      const target = s.press === q ? [1, 0.6, 0.25, 0.05][q.power] : 0;
      q.bend += (target - q.bend) * Math.min(1, dt * 6);
      if (q.hit > 0) q.hit = Math.max(0, q.hit - dt);
    }
  }

  function quality() {
    const tagged = sprouts.filter((x) => x.tagged);
    const best = alive().map((q) => q.power).sort((a, b) => b - a).slice(0, tagged.length).reduce((a, b) => a + b, 0);
    const got = tagged.reduce((a, q) => a + q.power, 0);
    return { got, best, perfect: got >= best };
  }

  return {
    state: () => ({
      season: 'mebuki', seasonName: '芽吹き', title: s.step === 'kari' ? '翌春　下刈り' : s.step === 'erabi' ? '2〜3年後　芽を選ぶ' : '芽吹き',
      tools: s.step === 'erabi' ? ['te', 'tape'] : s.step === 'kari' ? ['kama'] : null, tool: s.tool, needTool: null,
      step: s.step, tagged: sprouts.filter((x) => x.tagged).length, lostSprouts: s.lostSprouts, ...pick(s),
    }),
    setTool(t) { s.tool = t; },
    pointer, update,
    action() {
      if (s.step !== 'erabi') return;
      const qa = quality(); // ほかの芽を切る前に、残せた芽を株の中で比べる
      for (const q of sprouts) if (!q.tagged) q.cut = true;
      s.result = qa;
      s.action = null; s.step = 'owari'; s.feedback = ''; s.feedbackLevel = '';
      s.message = 'ほかの芽を根元から切りました。';
      sfx('ok');
      s.sheet = {
        head: qa.perfect ? '一番元気な芽を残せました' : 'この芽が、次の木になります',
        lines: [
          qa.perfect ? '残した芽は、どれもこの株で一番元気な芽です。' : 'もっと元気な芽もありました。押したときのしなり方を見比べると、見分けられます。',
          'テープを巻いた芽が、10〜15年後に、また漆を採れる木に育ちます。一本の木の最後の一年は、次の15年の始まりでもあります。',
        ],
        primary: '結果を見る',
      };
    },
    sheetNext() {
      s.sheet = null;
      if (s.step === 'kari') {
        s.step = 'erabi'; s.years = 3; s.tool = 'te';
        for (let i = 0; i < grass.length; i++) grass[i] = Math.random() < 0.25;
        s.message = '芽を選びます。「手」で芽を押すと、しなり方で強さが分かります。見比べて、元気な芽2〜3本に「テープ」で目印を巻きます。';
        s.feedback = ''; s.feedbackLevel = '';
      } else if (s.step === 'owari') s.done = true;
    },
    result: () => s.result || null,
    world: () => ({ kind: 'top', key: 'mebuki', span: 1.9, cx: 0, cz: 0, sprouts, grass, G, years: s.years, step: s.step }),
  };
}

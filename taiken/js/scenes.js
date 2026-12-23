// 「木を選ぶ」「伐採」「芽吹き」の手順と判定（2D版と3D版で共通）。
// どの場面も同じ形で外に見せる：state() / setTool(t) / pointer(type, p) / update(dt) / action() / sheetNext() / world()
// p（指の位置）は、world().kind ごとに決まった座標で受け取る。
//   walk   … { x, z, id? }（林を歩く。地面の位置 m と、触れた木）
//   top    … { x, z, id? }（地面の上の位置 m。上から見た図。z が大きいほど手前）
//   base   … { s, h }（幹の根元を横から見た位置 cm。s は幹の中心からの横の距離。倒す側が負＝画面の左）
// 数字の出典：00.書類関連/05.メモ/20261121_漆の調査まとめ.md、04.仕様と取り決め/20261121_漆をとってみる_体験の流れ.md
// 遊びの決まり（2026-11-22）：00.書類関連/05.メモ/20261121_桜井スキルでの点検.md

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const blank = () => ({ message: '', feedback: '', feedbackLevel: '', action: null, sheet: null, done: false });
const pick = (s) => ({ message: s.message, feedback: s.feedback, feedbackLevel: s.feedbackLevel, action: s.action, sheet: s.sheet, done: s.done });
const noop = () => {};

// ================= 1. 木を選ぶ（山入り：林を歩いて、木を調べて選ぶ） =================
// 2026-11-22 ユーザー指示で作り替え。world().kind は 'walk'。
// p（指の位置）は { x, z, id? }（地面の上の位置 m。id は触れた木）。
// 調査まとめ：6月上旬の「山入り」で木を選ぶ。植えてから15年ほど、太さ10〜15cmの木から掻く（根拠あり）。
// 日当たり・樹皮の様子が漆の出方と木の元気に効くのは、体験の中だけの決まり（根拠なし。画面にもそう書く）。
const WALK = { speed: 1.5, reach: 1.7, half: 13, me: 0.3 };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)); // 角度を -π〜π にそろえる
export function createErabu(o = {}) {
  const sfx = o.sfx || noop;
  let seed = 23; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // 植林した林：3m間隔の格子にそろえて並べる（ずれは数cmだけ。2026-11-26 ユーザー指示）。北東（右上）は木の無い日だまり
  const SUNNY = { x: 6.5, z: -6.5, r: 4.5 };
  const trees = [];
  for (let gz = -12; gz <= 12; gz += 3) for (let gx = -12; gx <= 12; gx += 3) {
    const x = gx + (rnd() - 0.5) * 0.16, z = gz + (rnd() - 0.5) * 0.16;
    if (Math.hypot(x, z - 9) < 2.4) continue; // 歩き始める所（0, 9）のまわりは空けておく
    if (Math.hypot(x - SUNNY.x, z - SUNNY.z) < SUNNY.r - 1.5) continue; // 日だまりの真ん中は空き地
    const d = Math.round(4 + rnd() * 5); // 4〜9cm。まだ若い木（掻ける木は、下で4本だけ置き直す）
    trees.push({ id: trees.length, x, z, d, bark: rnd() < 0.2 ? 'kizu' : 'yoi' });
  }
  // 掻ける太さの木を、条件を変えて置き直す（日当たりよし・傷なし／日当たりよし・傷あり／日陰・傷なし など）
  const near = (x, z) => trees.reduce((b, t) => (Math.hypot(t.x - x, t.z - z) < Math.hypot(b.x - x, b.z - z) ? t : b));
  // 位置は格子のまま変えず、太さと樹皮だけを置き換える（並びを崩さないため）
  const plant = (x, z, d, bark) => Object.assign(near(x, z), { d, bark });
  plant(0, 6, 13, 'yoi');        // 歩き始めて正面：太さは十分、日陰
  plant(6, -3, 14, 'yoi');       // 日だまりの縁：一番よい木
  plant(9, -3, 12, 'kizu');      // 日だまりの縁：樹皮に古い傷
  plant(-9, -9, 11, 'yoi');      // 奥の日陰
  plant(3, 6, 9, 'yoi');         // 近いが、まだ細い
  for (const t of trees) {
    const dSun = Math.hypot(t.x - SUNNY.x, t.z - SUNNY.z);
    t.sun = dSun < SUNNY.r + 0.8 ? 'yoi' : dSun < SUNNY.r + 4 ? 'futsu' : 'kage';
    t.r = t.d / 200; // 幹の半径（m）
  }
  const s = { ...blank(), me: { x: 0, z: 9 }, yaw: 0, /* 向き：正面は (-sin yaw, -cos yaw)。0＝林の奥（-z）を向く */ target: null, goal: null, look: null, checked: new Set(), picked: null, chosen: null };
  s.message = '6月の山入り。林の中を歩いて、漆を掻く木を探します。地面を叩くとそこへ歩き、木を叩くと近づいて調べます。立体では、指で横になぞると向きを変えます。';

  const tooThin = (t) => t.d < 10;
  function inspect(t) {
    s.look = t.id; s.checked.add(t.id); s.goal = null; s.target = null;
    s.yaw = Math.atan2(t.x - s.me.x, t.z - s.me.z) + Math.PI; // 木の方を向く（カメラは -z 方向が正面）
    sfx('press', !tooThin(t));
    const sunText = { yoi: '頭の上が開けていて、よく日が当たっています。', futsu: 'ほどほどに日が当たっています。', kage: 'まわりの木の陰で、あまり日が当たりません。' }[t.sun];
    const barkText = t.bark === 'kizu' ? '樹皮に、古い傷が残っています。' : '樹皮はなめらかで、傷がありません。';
    if (tooThin(t)) {
      s.sheet = {
        head: `巻き尺を当てると、太さ約${t.d}cm`,
        lines: ['まだ若い木です。植えてから15年ほど、太さ10\u2060〜\u206015cmほどに育った木から掻きます。', sunText + barkText],
        primary: 'ほかの木を探す',
      };
    } else {
      s.sheet = {
        head: `巻き尺を当てると、太さ約${t.d}cm`,
        lines: ['植えてから15年ほどの、掻ける太さの木です。', sunText + barkText, '体験の中では、日当たりがよいほど漆が多く出て、樹皮に傷がある木ははじめから少し弱っている決まりにしています。'],
        primary: 'この木に決める', secondary: 'ほかの木を探す',
      };
    }
  }

  // 選んだ木の良し悪し（体験の中の決まり）：漆の出方の倍率と、木の元気の始まりの値
  const quality = (t) => ({ mul: { yoi: 1.12, futsu: 1, kage: 0.85 }[t.sun], health: t.bark === 'kizu' ? 82 : 100 });

  function choose(t) {
    const q = quality(t);
    s.chosen = { id: t.id, d: t.d, sun: t.sun, bark: t.bark, ...q };
    s.picked = t.id;
    sfx('ok');
    const good = t.sun === 'yoi' && t.bark === 'yoi';
    s.sheet = {
      head: good ? 'よい木を選びました' : `太さ約${t.d}cmの木に決めました`,
      lines: [
        good ? '日当たりがよく、樹皮にも傷のない木です。' : t.bark === 'kizu' ? '樹皮の古い傷のぶん、木ははじめから少し弱っています。' : t.sun === 'kage' ? '日陰の木なので、漆の出は少なめになりそうです。' : '悪くない木です。',
        'この木から、この夏のあいだ漆を採ります。漆を採り終えた木は弱るため、冬に伐ります。この木にとって、最後の一年が始まります。',
      ],
      primary: '目立てへ',
    };
    s.step = 'decided';
  }

  // 歩く：まっすぐ向かい、木にぶつかったら横へすべる
  function step(dt) {
    if (!s.target) return;
    const dx = s.target.x - s.me.x, dz = s.target.z - s.me.z, dist = Math.hypot(dx, dz);
    if (dist < 0.08) {
      s.target = null;
      if (s.goal != null) inspect(trees[s.goal]);
      return;
    }
    const k = Math.min(1, (WALK.speed * dt) / dist);
    let nx = s.me.x + dx * k, nz = s.me.z + dz * k;
    for (const t of trees) {
      const min = t.r + WALK.me, ex = nx - t.x, ez = nz - t.z, e = Math.hypot(ex, ez);
      if (e < min) { nx = t.x + (ex / (e || 1)) * min; nz = t.z + (ez / (e || 1)) * min; }
    }
    nx = clamp(nx, -WALK.half, WALK.half); nz = clamp(nz, -WALK.half, WALK.half);
    const moved = Math.hypot(nx - s.me.x, nz - s.me.z);
    s.me.x = nx; s.me.z = nz;
    s.yaw = wrap(s.yaw + wrap(Math.atan2(dx, dz) + Math.PI - s.yaw) * Math.min(1, dt * 6)); // 歩く向きへ少しずつ向く
    s.walkT = (s.walkT || 0) + moved;
    if (s.walkT > 0.7) { s.walkT = 0; sfx('mow'); } // 足音（下草を踏む音）
    if (moved < WALK.speed * dt * 0.15) { s.stuck = (s.stuck || 0) + dt; if (s.stuck > 0.6) { s.target = null; s.stuck = 0; if (s.goal != null) { const t = trees[s.goal]; if (Math.hypot(t.x - s.me.x, t.z - s.me.z) < WALK.reach + 0.6) inspect(t); s.goal = null; } } } else s.stuck = 0;
  }

  return {
    state: () => ({
      season: 'shoka', seasonName: '初夏', title: '山入り　木を選ぶ', tools: null, step: s.step || 'walk',
      me: { ...s.me }, walking: !!s.target, looking: s.look, checked: s.checked.size, chosen: s.chosen, ...pick(s),
    }),
    setTool: noop,
    // 叩いたとき（main.js が、指を動かさずに離したときに呼ぶ）
    tap(p) {
      if (!p || s.sheet) return false;
      if (p.id != null) {
        const t = trees[p.id];
        const dist = Math.hypot(t.x - s.me.x, t.z - s.me.z);
        if (dist <= WALK.reach) { inspect(t); return true; }
        // 木の手前（自分の側）約1.1mまで歩いて、着いたら調べる
        const ux = (s.me.x - t.x) / dist, uz = (s.me.z - t.z) / dist;
        s.target = { x: t.x + ux * (t.r + 1.1), z: t.z + uz * (t.r + 1.1) }; s.goal = t.id;
        return true;
      }
      s.target = { x: clamp(p.x, -WALK.half, WALK.half), z: clamp(p.z, -WALK.half, WALK.half) }; s.goal = null; s.look = null;
      return true;
    },
    // 向きを変える（3D：指で横になぞったとき）
    turn(da) { s.yaw = wrap(s.yaw + da); s.target = null; s.goal = null; }, // なぞったら歩くのを止めて、向きの操作を優先する
    pointer: () => false,
    update(dt) { step(dt); },
    action: noop,
    sheetNext() {
      if (s.step === 'decided') { s.sheet = null; s.done = true; return; }
      const t = trees[s.look];
      if (t && !tooThin(t) && s.sheet && s.sheet.secondary) { choose(t); return; } // 「この木に決める」
      s.sheet = null; s.look = null;
    },
    sheetSecond() { s.sheet = null; s.look = null; }, // 「ほかの木を探す」
    chosen: () => s.chosen,
    world: () => ({ kind: 'walk', trees, me: s.me, yaw: s.yaw, target: s.target, look: s.look, checked: s.checked, sunny: SUNNY, half: WALK.half, picked: s.picked }),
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
          s.feedback = 'つるが無くなり、思わぬ向きに倒れるおそれがあります。追い口をやり直します。';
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
        lines: [s.lostSprouts ? `芽を${s.lostSprouts}本刈ってしまいました。残った芽から選びます。` : '芽を一本も刈らずに済みました。', 'それから2\u2060〜\u20603年。芽は人の背ほどに伸びました。'],
        primary: '2\u2060〜\u20603年後へ',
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
        else if (sprouts.filter((x) => x.tagged).length >= 3) { s.feedback = '残す芽は2\u2060〜\u20603本です。別の芽のテープを外してから巻きます。'; s.feedbackLevel = 'warn'; }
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
      season: 'mebuki', seasonName: '芽吹き', title: s.step === 'kari' ? '翌春　下刈り' : s.step === 'erabi' ? '2\u2060〜\u20603年後　芽を選ぶ' : '芽吹き',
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
          'テープを巻いた芽が、15年ほどで、また漆を採れる木に育ちます。一本の木の最後の一年は、次の15年の始まりでもあります。',
        ],
        primary: '結果を見る',
      };
    },
    sheetNext() {
      s.sheet = null;
      if (s.step === 'kari') {
        s.step = 'erabi'; s.years = 3; s.tool = 'te';
        for (let i = 0; i < grass.length; i++) grass[i] = Math.random() < 0.25;
        s.message = '芽を選びます。「手」で芽を押すと、しなり方で強さが分かります。見比べて、元気な芽2\u2060〜\u20603本に「テープ」で目印を巻きます。';
        s.feedback = ''; s.feedbackLevel = '';
      } else if (s.step === 'owari') s.done = true;
    },
    result: () => s.result || null,
    world: () => ({ kind: 'top', key: 'mebuki', span: 1.9, cx: 0, cz: 0, sprouts, grass, G, years: s.years, step: s.step }),
  };
}

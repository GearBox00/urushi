// 音：すべてブラウザの中で作る（Web Audio）。素材ファイルは使わない。DESIGN.md 5-2
// 大きさの順：木が倒れる ＞ カンナ ＞ 雫 ＞ チェンソー ＞ カマ・メサシ ＞ 環境音
export function createOto() {
  let ac = null, master = null, on = true, amb = null, ambKind = null, sawNode = null, noiseBuf = null;
  let lastKama = 0;

  function ensure() {
    if (ac) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ac = new AC();
    master = ac.createGain(); master.gain.value = on ? 0.9 : 0; master.connect(ac.destination);
    const len = ac.sampleRate * 2;
    noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }
  // 最初に画面に触れたときに呼ぶ（ブラウザは、触れる前の音を止めているため）
  function unlock() { if (!ensure()) return; if (ac.state === 'suspended') ac.resume(); if (ambKind && !amb) ambience(ambKind); }

  const now = () => ac.currentTime;
  function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  function noise(t, dur, type, freq, q, peak, attack = 0.005, out = master) {
    const src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ac.createGain(); env(g, t, attack, peak, dur);
    src.connect(f).connect(g).connect(out); src.start(t, Math.random()); src.stop(t + attack + dur + 0.05);
    return { f, g };
  }
  function tone(t, type, f0, f1, dur, peak, attack = 0.005) {
    const o = ac.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ac.createGain(); env(g, t, attack, peak, dur);
    o.connect(g).connect(master); o.start(t); o.stop(t + attack + dur + 0.05);
  }

  function play(name, arg) {
    if (!on || !ensure() || ac.state !== 'running') return;
    const t = now();
    switch (name) {
      case 'kama': { // 樹皮を削る：ザッと短く（鳴らしすぎない）。深く削るほど低く長い
        if (t - lastKama < 0.07) return; lastKama = t;
        const d = typeof arg === 'number' ? arg : 0.7;
        noise(t, 0.05 + d * 0.06, 'bandpass', 3200 - d * 1600 + Math.random() * 500, 1.2, 0.08 + d * 0.08); break;
      }
      case 'store': { // タカッポに入れる：とろりと注ぐ音
        noise(t, 0.35, 'lowpass', 700, 2, 0.18, 0.03);
        tone(t, 'sine', 300, 170, 0.35, 0.14, 0.02);
        tone(t + 0.18, 'sine', 620, 620, 0.18, 0.06, 0.01);
        break;
      }
      case 'kanna-step': noise(t, 0.04, 'bandpass', 1500, 2, 0.06); break;
      case 'kanna': { // 彫り終え：アタック強め・残響ほどほど。深いほど低く重い
        const deep = arg === 'deep', shallow = arg === 'shallow';
        noise(t, shallow ? 0.08 : 0.16, 'bandpass', deep ? 700 : shallow ? 2600 : 1400, 1.5, deep ? 0.5 : 0.35, 0.003);
        tone(t, 'triangle', deep ? 180 : shallow ? 520 : 320, deep ? 90 : 260, deep ? 0.25 : 0.12, deep ? 0.25 : 0.12, 0.003);
        break;
      }
      case 'mesashi': noise(t, 0.05, 'highpass', 3000, 0.7, 0.2, 0.002); tone(t, 'square', 1800, 1200, 0.03, 0.04, 0.002); break;
      case 'drop': { // 雫をすくう：ぽっ。数が多いほど少し高く
        const n = Math.min(4, arg || 1);
        for (let i = 0; i < n; i++) tone(t + i * 0.045, 'sine', 900 + i * 120 + Math.random() * 60, 420, 0.12, 0.18, 0.004);
        break;
      }
      case 'lost': tone(t, 'sine', 380, 180, 0.18, 0.08, 0.01); break;
      case 'ok': tone(t, 'sine', 660, 660, 0.12, 0.12); tone(t + 0.1, 'sine', 990, 990, 0.2, 0.12); break;
      case 'ng': tone(t, 'triangle', 300, 220, 0.2, 0.15); break;
      case 'creak': { // 木が傾きはじめる：きしむ音
        const o = ac.createOscillator(); o.type = 'sawtooth';
        o.frequency.setValueAtTime(70, t); o.frequency.linearRampToValueAtTime(45, t + 1.6);
        const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 400; f.Q.value = 6;
        const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.18, t + 0.3); g.gain.linearRampToValueAtTime(0.0001, t + 1.7);
        o.connect(f).connect(g).connect(master); o.start(t); o.stop(t + 1.8); break;
      }
      case 'fall': { // 木が地面に着く：一番大きい音
        tone(t, 'sine', 90, 38, 0.7, 0.9, 0.004);
        noise(t, 0.6, 'lowpass', 900, 0.8, 0.7, 0.004);
        noise(t + 0.05, 1.2, 'lowpass', 300, 0.5, 0.35, 0.05);
        for (let i = 0; i < 6; i++) noise(t + 0.08 + Math.random() * 0.4, 0.06, 'bandpass', 1800 + Math.random() * 1500, 2, 0.12); // 枝が折れる
        break;
      }
      case 'bundle': noise(t, 0.18, 'bandpass', 900, 1, 0.2, 0.01); break;
      case 'mow': noise(t, 0.06, 'bandpass', 3200, 1.5, 0.08); break;
      case 'tape': noise(t, 0.12, 'highpass', 2500, 0.5, 0.1, 0.01); tone(t + 0.1, 'sine', 880, 880, 0.15, 0.08); break;
      case 'press': tone(t, 'sine', arg ? 260 : 160, arg ? 240 : 110, 0.2, 0.12, 0.01); break;
      default: break;
    }
  }

  // チェンソー：押さえている間だけ鳴る
  function saw(onOff) {
    if (!ensure()) return;
    if (onOff && !sawNode && on && ac.state === 'running') {
      const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 95;
      const lfo = ac.createOscillator(); lfo.frequency.value = 28; const lg = ac.createGain(); lg.gain.value = 12; lfo.connect(lg).connect(o.frequency);
      const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400;
      const g = ac.createGain(); g.gain.value = 0.0001; g.gain.exponentialRampToValueAtTime(0.16, now() + 0.15);
      const n = noise(now(), 30, 'bandpass', 2200, 0.8, 0.05, 0.1, g);
      o.connect(f).connect(g).connect(master); o.start(); lfo.start();
      sawNode = { o, lfo, g, n };
    } else if (!onOff && sawNode) {
      const { o, lfo, g } = sawNode; sawNode = null;
      g.gain.cancelScheduledValues(now()); g.gain.setTargetAtTime(0.0001, now(), 0.05);
      o.stop(now() + 0.3); lfo.stop(now() + 0.3);
    }
  }

  // 環境音：季節ごと。小さく
  function ambience(kind) {
    ambKind = kind;
    if (!ac || ac.state !== 'running') return;
    if (amb) { const old = amb; amb = null; old.stop(); }
    if (!kind) return;
    const g = ac.createGain(); g.gain.value = on ? 1 : 0; g.connect(master);
    const nodes = [];
    let timer = null;
    const bed = (type, freq, q, vol) => {
      const src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const v = ac.createGain(); v.gain.value = vol; src.connect(f).connect(v).connect(g); src.start(); nodes.push(src);
      return v;
    };
    const chirp = (base) => {
      const t = now();
      const n = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const o = ac.createOscillator(); o.type = 'sine';
        const f0 = base * (0.9 + Math.random() * 0.3);
        o.frequency.setValueAtTime(f0, t + i * 0.12); o.frequency.exponentialRampToValueAtTime(f0 * 1.4, t + i * 0.12 + 0.08);
        const e = ac.createGain(); env(e, t + i * 0.12, 0.01, 0.025, 0.08);
        o.connect(e).connect(g); o.start(t + i * 0.12); o.stop(t + i * 0.12 + 0.12);
      }
    };
    if (kind === 'shoka' || kind === 'mebuki') { bed('lowpass', 500, 0.5, 0.02); timer = setInterval(() => { if (Math.random() < 0.55) chirp(2600 + Math.random() * 1400); }, 1300); }
    if (kind === 'seika') { // 蝉：高い音の帯を、ゆっくり強弱させる
      const v = bed('bandpass', 4300, 6, 0.05);
      const lfo = ac.createOscillator(); lfo.frequency.value = 0.15; const lg = ac.createGain(); lg.gain.value = 0.03;
      lfo.connect(lg).connect(v.gain); lfo.start(); nodes.push(lfo);
    }
    if (kind === 'aki') { bed('lowpass', 400, 0.5, 0.02); timer = setInterval(() => { const t = now(); for (let i = 0; i < 6; i++) { const o = ac.createOscillator(); o.frequency.value = 4800; const e = ac.createGain(); env(e, t + i * 0.06, 0.005, 0.012, 0.04); o.connect(e).connect(g); o.start(t + i * 0.06); o.stop(t + i * 0.06 + 0.06); } }, 900); }
    if (kind === 'fuyu') { const v = bed('lowpass', 350, 0.7, 0.05); const lfo = ac.createOscillator(); lfo.frequency.value = 0.08; const lg = ac.createGain(); lg.gain.value = 0.03; lfo.connect(lg).connect(v.gain); lfo.start(); nodes.push(lfo); }
    if (kind === 'rain') { bed('highpass', 1800, 0.4, 0.07); bed('lowpass', 600, 0.4, 0.04); }
    amb = { stop() { clearInterval(timer); for (const n of nodes) { try { n.stop(); } catch (e) { /* 止まっている */ } } g.disconnect(); } };
  }

  return {
    unlock, play, saw, ambience,
    get on() { return on; },
    setOn(v) { on = v; if (master) master.gain.setTargetAtTime(v ? 0.9 : 0, now(), 0.05); if (!v) saw(false); },
  };
}

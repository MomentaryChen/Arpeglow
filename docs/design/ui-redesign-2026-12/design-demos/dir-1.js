/* Direction 1: the instrument is the interface. One canvas keeps the instrument; panels are placed from its geometry. */
(() => {
  const { S, SONGS, SHAPES, OPEN, STRING_NAMES, POS, NAV, LABEL, RESULT } = AG;
  const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)];
  const body = document.body, cv = $('#stage'), screen2d = cv.getContext('2d'); let c = screen2d;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const FC = { 1: '#38d2e8', 2: '#6c9bff', 3: '#b98aff', 4: '#ff8abb' }, FN = { 1: '食指', 2: '中指', 3: '無名指', 4: '小指' };
  const IVORY = '#fbf0dc', LACQ = '#21130f', INK = '#160c0a', TAU = Math.PI * 2;
  const NOTE = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'], SOL = { 0: 'Do', 2: 'Re', 4: 'Mi', 5: 'Fa', 7: 'Sol', 9: 'La', 11: 'Si' };
  let W = 0, H = 0, dpr = 1, phone = false, V = null, tween = null, homeChord = 'C', entrySong = {}, waiting = null, pending = null, prep = 'idle', prepIn = 'midi', dirty = true;
  const text = (el, t) => { if (el && el._t !== t) { el._t = t; el.textContent = t; } };
  const font = (px, w = 700) => `${w} ${px}px "Cabin","Noto Sans TC",sans-serif`;

  /* ---------- materials, baked once per size ---------- */
  const hash = (x, y) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const a = hash(i, j), b = hash(i + 1, j), d = hash(i, j + 1), e = hash(i + 1, j + 1); return a + (b - a) * u + (d - a) * v + (a - b - d + e) * u * v; };
  const fbm = (x, y) => noise(x, y) * 0.55 + noise(x * 2.1 + 7, y * 2.1) * 0.3 + noise(x * 4.3, y * 4.3 + 3) * 0.15;
  const WOOD = {
    rosewood: { a: [38, 20, 16], b: [104, 60, 42], pore: 'rgba(16,6,4,.5)', curl: 0 },
    koa: { a: [116, 62, 26], b: [205, 140, 74], pore: 'rgba(74,34,10,.28)', curl: 0.11 },
    head: { a: [62, 30, 20], b: [116, 62, 40], pore: 'rgba(24,8,4,.4)', curl: 0 },
  };
  const cache = new Map();
  const canvas = (w, h) => { const k = document.createElement('canvas'); k.width = Math.max(1, Math.round(w)); k.height = Math.max(1, Math.round(h)); return k; };
  /** wood with the grain running along the longer way of the neck */
  function wood(kind, w, h, vertical) {
    const m = WOOD[kind], k = canvas(w * dpr, h * dpr), x = k.getContext('2d'), im = x.createImageData(k.width, k.height), d = im.data;
    for (let j = 0, o = 0; j < k.height; j++) for (let i = 0; i < k.width; i++, o += 4) {
      const al = (vertical ? j : i) / dpr, ac = (vertical ? i : j) / dpr;
      const g = fbm(al * 0.0028, ac * 0.045), ring = Math.sin(ac * 0.16 + g * 11 + al * 0.0012) * 0.5 + 0.5, fine = noise(al * 0.03, ac * 1.3);
      const t = Math.min(1, Math.max(0, g * 0.62 + ring * 0.2 + fine * 0.2 - 0.05));
      const s = m.curl ? 1 + m.curl * (Math.sin(al * 0.2 + fbm(al * 0.016, ac * 0.014) * 13) * 0.6 + Math.sin(al * 0.47 + fbm(al * 0.03, ac * 0.02) * 9) * 0.4) * (0.25 + 1.5 * noise(al * 0.007, ac * 0.02 + 40)) : 1;
      for (let q = 0; q < 3; q++) d[o + q] = (m.a[q] + (m.b[q] - m.a[q]) * t) * s; d[o + 3] = 255;
    }
    x.putImageData(im, 0, 0); x.scale(dpr, dpr); x.strokeStyle = m.pore; x.lineWidth = 0.7; x.beginPath();
    for (let n = 0; n < (w * h) / 190; n++) { const px = hash(n, 5) * w, py = hash(n, 9) * h, l = 4 + hash(n, 2) * 20; x.moveTo(px, py); vertical ? x.lineTo(px + 0.4, py + l) : x.lineTo(px + l, py + 0.4); }
    x.stroke(); return k;
  }
  let ivoryTex;
  const ivory = () => { if (ivoryTex) return ivoryTex; const k = canvas(256, 512), x = k.getContext('2d'), im = x.createImageData(256, 512); for (let j = 0, o = 0; j < 512; j++) for (let i = 0; i < 256; i++, o += 4) { im.data[o] = 110; im.data[o + 1] = 74; im.data[o + 2] = 30; im.data[o + 3] = 26 * fbm(i * 0.22, j * 0.012); } x.putImageData(im, 0, 0); return (ivoryTex = c.createPattern(k, 'repeat')); };

  /* ---------- views: where the instrument sits on each screen ---------- */
  const OCT = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6], isBlack = (p) => [1, 3, 6, 8, 10].includes(p % 12), wi = (p) => Math.floor(p / 12) * 7 + OCT[p % 12];
  const songNow = () => (S.screen === 'entry' && S.instrument !== 'piano' ? entrySong[S.instrument] || 'twinkle' : S.song);
  function target() {
    const i = S.instrument, scr = S.screen, tab = songNow() === 'ode' && scr !== 'home' && scr !== 'result' ? 1 : 0, playing = scr === 'play' && !S.prepareOpen;
    if (i === 'piano') {
      let lo = wi(phone ? 43 : 36), n = phone ? 15 : 29;
      if (phone && scr === 'play' && S.hands !== 'both') { lo = wi(S.hands === 'right' ? 60 : 43); n = 8; }
      const h = phone ? H * 0.27 : Math.min(H * 0.37, (W / 29) * 6.35), top = H - h, small = phone ? (top - 82 - (scr === 'result' ? 330 : 322)) / 32 : (top - 190) / 32;
      return { lo, n, top, h, ppb: scr === 'play' ? (phone ? 78 : 112) : small, lift: scr === 'home' ? 58 : 0, notes: scr === 'entry' || (scr === 'play' && S.prepareOpen) ? 0 : 1, grid: scr === 'play' ? 1 : 0, ceil: scr === 'play' ? (phone ? 190 : 72) : 0 };
    }
    if (i === 'guitar') {
      const nut = phone ? 46 : 118, h = phone ? H * 0.375 : Math.min(H * 0.345, 330), top = Math.round(phone ? H * 0.31 : H * 0.385);
      return { nut, s: tab ? (phone ? 0.98 : 4.4) : (W - nut) / (phone ? 141 : 228), center: top + h / 2, half: h / 2, lane: tab, strum: playing && !tab ? 1 : 0 };
    }
    return { nut: phone ? 152 : 124, s: tab ? (phone ? 3.5 : 5.2) : phone ? 5.1 : 7.7, center: phone ? W - 75 : W - 232, half: phone ? 62 : 136, lane: tab, strum: playing && !tab ? 1 : 0 };
  }
  /* neck geometry, shared by guitar (lying) and ukulele (standing) */
  const NECK = {
    guitar: { v: false, n: 6, len: 648, taper: 0.1, wood: 'rosewood', inlay: [3, 5, 7, 9], gauge: [1.35, 1.07, 0.81, 0.61, 0.41, 0.3] },
    ukulele: { v: true, n: 4, len: 345, taper: 0.09, wood: 'koa', inlay: [5, 7, 10], gauge: [0.64, 0.95, 0.8, 0.6] },
  };
  const nk = () => NECK[S.instrument], fretU = (f, v = V) => v.nut + nk().len * (1 - 2 ** (-f / 12)) * v.s;
  const endU = () => (nk().v ? H : W), halfAt = (u) => V.half * (1 + (nk().taper * (u - V.nut)) / Math.max(1, endU() - V.nut));
  const across = (i, u) => { const n = nk().n, t = ((i - (n - 1) / 2) / ((n - 1) / 2)) * halfAt(u) * 0.83; return V.center + (nk().v ? t : -t); };
  const pt = (u, i) => (nk().v ? [across(i, u), u] : [u, across(i, u)]);
  const midFret = (f) => (f ? fretU(f - 1) + (fretU(f) - fretU(f - 1)) * 0.54 : V.nut - (phone ? 21 : 34));
  const hitU = () => fretU(3) + (phone ? 27 : 72), lanePpb = () => (phone ? (nk().v ? 78 : 54) : nk().v ? 96 : 128);
  const gap = () => (V.half * 0.83 * 2) / (nk().n - 1);
  const dotR = () => Math.min(gap() * 0.44, phone ? 21 : 32, V.lane ? (phone && !nk().v ? 18 : 24) : 99);

  /* piano geometry */
  const kw = () => W / V.n, keyX = (p) => (wi(p) - V.lo) * kw();
  const BO = { 1: -0.13, 3: 0.13, 6: -0.16, 8: 0, 10: 0.16 }; // black keys are not centred on the gaps
  const keyBox = (p) => (isBlack(p) ? [keyX(p) + kw() * (1 + BO[p % 12] - 0.29), kw() * 0.58] : [keyX(p), kw()]);
  const railY = () => V.top - (phone ? 10 : 14);

  /* ---------- drawing ---------- */
  const rr = (x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
  function label(t, x, y, px, col, w) { c.font = font(px, w); c.fillStyle = col; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, x, y + px * 0.04); }
  const held = new Map(); // pointer or key id -> pitch
  const handNotes = () => { const s = SONGS.ode; return [...(S.hands !== 'left' ? s.melody : []), ...(S.hands !== 'right' ? s.left : [])]; };
  const weakBars = RESULT.piano.sections.map((x) => x < 0.8);
  function drawPiano(now) {
    const ry = railY(), k = kw(), beat = S.screen === 'play' ? S.beat : 0;
    if (V.notes > 0.01) {
      c.save(); c.globalAlpha = V.notes; c.beginPath(); c.rect(0, V.ceil, W, ry - V.ceil); c.clip();
      const base = ry - V.lift;
      if (V.grid > 0.01) for (let b = Math.ceil(beat); b < beat + ry / V.ppb && b <= 32; b++) { const y = base - (b - beat) * V.ppb; c.globalAlpha = V.notes * V.grid; c.fillStyle = b % 4 ? 'rgba(251,240,220,.1)' : 'rgba(251,240,220,.36)'; c.fillRect(phone ? 0 : 40, y, phone ? W : keyX(69) - 48, 1); if (b % 4 === 0 && b < 32 && !phone) label(String(b / 4 + 1), 24, y - 13, 16, IVORY, 700); }
      c.globalAlpha = V.notes;
      handNotes().forEach((e) => {
        const [x, w] = keyBox(e.pitch), bot = base - (e.beat - beat) * V.ppb, hh = e.beats * V.ppb - (V.ppb > 40 ? 5 : 1.5), y = bot - hh; if (bot < 0 || y > ry) return;
        const iw = Math.min(w * 0.82, 58), ix = x + (w - iw) / 2, R = e.hand === 'R', dim = S.screen === 'result' && !weakBars[Math.floor(e.beat / 4)];
        c.globalAlpha = V.notes * (dim ? 0.42 : 1); rr(ix, y, iw, hh, Math.min(5, hh / 3)); c.fillStyle = R ? IVORY : LACQ; c.fill();
        if (V.ppb > 40) { if (!R) { c.strokeStyle = 'rgba(251,240,220,.35)'; c.lineWidth = 1; c.stroke(); } const ny = Math.min(bot, ry) - 17; if (ny > y + 9) label(String(e.finger), ix + iw / 2, ny, Math.min(26, iw * 0.68), R ? LACQ : IVORY); }
      });
      c.restore();
    }
    /* rail and felt, then keys */
    const need = S.screen === 'play' && !S.prepareOpen ? handNotes().filter((e) => S.beat >= e.beat - (waiting ? 0.01 : 0) && S.beat < e.beat + e.beats - 0.05) : S.screen === 'result' ? SONGS.ode.melody.filter((e) => e.beat >= 28) : [];
    const act = new Map(); need.forEach((e) => act.set(e.pitch, e)); const down = new Set(held.values()); if (S.playing && S.input.piano !== 'screen') need.forEach((e) => down.add(e.pitch));
    /* the keyboard is redrawn only when a key changes; frames in between copy it */
    const state = [V.lo, V.n, V.top, V.h, W, H, dpr, [...act].map(([p, e]) => p + e.hand), [...down], fontsIn].join();
    if (state !== keys.state) { keys.state = state; if (keys.cv?.width !== cv.width || keys.cv?.height !== cv.height) keys.cv = canvas(cv.width, cv.height); c = keys.cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H); drawKeys(ry, k, act, down); c = screen2d; }
    const sy = Math.floor(ry * dpr); c.drawImage(keys.cv, 0, sy, cv.width, cv.height - sy, 0, sy / dpr, W, H - sy / dpr);
  }
  const keys = {}; let fontsIn = 0;
  function drawKeys(ry, k, act, down) {
    const g0 = c.createLinearGradient(0, ry, 0, V.top); g0.addColorStop(0, '#4a302b'); g0.addColorStop(0.18, '#2a1815'); g0.addColorStop(1, '#170c0a'); c.fillStyle = g0; c.fillRect(0, ry, W, V.top - ry);
    c.fillStyle = '#120908'; c.fillRect(0, V.top, W, V.h); ivory().setTransform(new DOMMatrix().translate(0, V.top));
    const lo = Math.floor(V.lo) - 1, hi = Math.ceil(V.lo + V.n) + 1, lip = phone ? 9 : 15, whites = [], blacks = [];
    for (let p = 24; p < 100; p++) { const w = wi(p); if (w >= lo && w <= hi) (isBlack(p) ? blacks : whites).push(p); }
    whites.forEach((p) => {
      const x = keyX(p), pr = down.has(p), y0 = V.top, hh = V.h - lip + (pr ? 5 : 0), g = c.createLinearGradient(0, y0, 0, y0 + hh);
      if (act.has(p) || pr) { g.addColorStop(0, '#c99f4c'); g.addColorStop(0.25, '#e9c678'); g.addColorStop(1, '#f3d995'); } else { g.addColorStop(0, '#c9b998'); g.addColorStop(0.1, '#ece0c6'); g.addColorStop(0.75, '#f8f0de'); g.addColorStop(1, '#fbf5e7'); }
      c.fillStyle = '#c3b390'; rr(x + 0.75, y0, k - 1.5, V.h - (pr ? 0 : 1), [0, 0, 4, 4]); c.fill();
      c.fillStyle = g; rr(x + 0.75, y0, k - 1.5, hh, [0, 0, 4, 4]); c.fill(); c.fillStyle = ivory(); c.fill();
      c.fillStyle = 'rgba(255,255,255,.7)'; c.fillRect(x + 1.2, y0, 1, hh - 4); c.fillStyle = 'rgba(80,50,20,.16)'; c.fillRect(x + k - 2.4, y0, 1.4, hh - 3);
      const e = act.get(p), ly = y0 + hh - (phone ? 20 : 26), used = p >= 43 && p <= 67 && [43, 48, 50, 55, 60, 62, 64, 65, 67].includes(p);
      if (e) { const r = Math.min(k * (phone ? 0.52 : 0.42), 23); c.beginPath(); c.arc(x + k / 2, ly - r - 12, r, 0, TAU); c.fillStyle = e.hand === 'R' ? IVORY : LACQ; c.fill(); c.lineWidth = 1.5; c.strokeStyle = LACQ; c.stroke(); label(String(e.finger), x + k / 2, ly - r - 12, r * 1.3, e.hand === 'R' ? LACQ : IVORY); }
      if (used || p % 12 === 0) label(NOTE[p % 12] + (p % 12 === 0 ? Math.floor(p / 12) - 1 : ''), x + k / 2, ly, Math.min(17, Math.max(13, k * 0.42)), used ? '#3a2416' : '#7a6548', 700);
    });
    const bh = V.h * 0.63;
    const sh = c.createLinearGradient(0, V.top, 0, V.top + 16); sh.addColorStop(0, 'rgba(20,6,4,.5)'); sh.addColorStop(1, 'rgba(20,6,4,0)'); c.fillStyle = sh; c.fillRect(0, V.top, W, 16);
    blacks.forEach((p) => {
      const [x, w] = keyBox(p), pr = down.has(p), hh = bh - (pr ? 0 : 0), f = pr ? 5 : 11;
      c.fillStyle = 'rgba(48,24,10,.32)'; rr(x + 3, V.top, w + (pr ? 1 : 4), hh + (pr ? 3 : 8), [0, 0, 6, 6]); c.fill();
      c.fillStyle = '#0f0b0c'; rr(x, V.top, w, hh, [0, 0, 4, 4]); c.fill();
      const g = c.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, '#4b4344'); g.addColorStop(0.16, '#2b2526'); g.addColorStop(0.8, '#262021'); g.addColorStop(1, '#171213'); c.fillStyle = g; rr(x + w * 0.11, V.top, w * 0.78, hh - f, [0, 0, 3, 3]); c.fill();
      c.fillStyle = 'rgba(255,240,225,.16)'; c.fillRect(x + w * 0.16, V.top + hh - f - 1.5, w * 0.68, 1.2);
    });
  }

  const amp = [0, 0, 0, 0, 0, 0], ampAt = [0, 0, 0, 0, 0, 0], bump = (i, a = 1) => { amp[i] = a; ampAt[i] = performance.now(); dirty = true; };
  function bakeNeck() {
    const N = nk(), key = [S.instrument, W, H, dpr, V.half, V.nut, V.center].join(); if (cache.has(key)) return cache.get(key);
    const k = canvas(W * dpr, H * dpr), x = k.getContext('2d'), E = endU(), a = V.half, b = halfAt(E), C = V.center; x.scale(dpr, dpr);
    const poly = (p) => { x.beginPath(); p.forEach(([u, t], i) => { const q = N.v ? [C + t, u] : [u, C + t]; i ? x.lineTo(...q) : x.moveTo(...q); }); x.closePath(); };
    const tex = (kind) => { const w = N.v ? b * 2 + 90 : W, h = N.v ? H : b * 2 + 90; x.drawImage(wood(kind, w, h, N.v), N.v ? C - w / 2 : 0, N.v ? 0 : C - h / 2, w, h); };
    /* headstock flares away from the nut */
    const hs = phone ? 12 : 30, head = [[V.nut, -a], [V.nut - (phone ? 20 : 46), -a - hs * 0.55], [-4, -a - hs], [-4, a + hs], [V.nut - (phone ? 20 : 46), a + hs * 0.55], [V.nut, a]], board = [[V.nut, -a], [E + 4, -b], [E + 4, b], [V.nut, a]];
    x.save(); x.shadowColor = 'rgba(30,10,4,.42)'; x.shadowBlur = 26 * dpr; x.shadowOffsetX = N.v ? -7 * dpr : 0; x.shadowOffsetY = 9 * dpr; x.fillStyle = '#2a1510'; poly(head); x.fill(); poly(board); x.fill(); x.restore();
    x.save(); poly(head); x.clip(); tex(N.v ? 'koa' : 'head'); x.fillStyle = N.v ? 'rgba(60,24,6,.28)' : 'rgba(10,2,0,.12)'; x.fillRect(0, 0, W, H); x.restore();
    x.save(); poly(board); x.clip(); tex(N.wood);
    /* cross-section shading: the board is slightly cambered, light from top left */
    const g = N.v ? x.createLinearGradient(C - b, 0, C + b, 0) : x.createLinearGradient(0, C - b, 0, C + b);
    g.addColorStop(0, 'rgba(255,225,185,.2)'); g.addColorStop(0.14, 'rgba(255,225,185,.05)'); g.addColorStop(0.55, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(16,4,0,.42)'); x.fillStyle = g; x.fillRect(0, 0, W, H); x.restore();
    /* binding on the guitar, bare rounded edge on the ukulele */
    [-1, 1].forEach((s) => { const line = (off, col, w) => { x.beginPath(); const p = (u, t) => (N.v ? [C + s * (t + off), u] : [u, C + s * (t + off)]); x.moveTo(...p(V.nut, a)); x.lineTo(...p(E + 4, b)); x.strokeStyle = col; x.lineWidth = w; x.stroke(); }; if (!N.v) { line(-2.5, '#e7d3a6', phone ? 3.5 : 5); line(-5.5, 'rgba(20,8,4,.6)', 1); } else line(-1, s < 0 ? 'rgba(255,226,170,.55)' : 'rgba(50,20,4,.6)', 2); });
    cache.clear(); cache.set(key, k); return k;
  }
  function drawNeck(now) {
    const N = nk(), E = endU(), bar = (u, w, fill, ext = 0) => { const h = halfAt(u) + ext; c.fillStyle = fill; N.v ? c.fillRect(V.center - h, u - w / 2, h * 2, w) : c.fillRect(u - w / 2, V.center - h, w, h * 2); };
    c.drawImage(bakeNeck(), 0, 0, W, H);
    const hit = hitU();
    /* inlays, pearl */
    N.inlay.forEach((f) => { const u = (fretU(f) + fretU(f - 1)) / 2; if (u > E) return; const p = N.v ? [V.center, u] : [u, V.center], r = phone ? 6 : 10; c.globalAlpha = V.lane && u > hit ? 1 - V.lane : 1; const g = c.createLinearGradient(p[0] - r, p[1] - r, p[0] + r, p[1] + r); g.addColorStop(0, '#f7f2e6'); g.addColorStop(0.5, '#cfd6d2'); g.addColorStop(1, '#efe0d2'); c.beginPath(); c.arc(...p, r, 0, TAU); c.fillStyle = g; c.fill(); c.strokeStyle = 'rgba(20,8,4,.55)'; c.lineWidth = 1; c.stroke(); c.globalAlpha = 1; });
    /* frets, nickel */
    for (let f = 1; f <= 15; f++) { const u = fretU(f); if (u > E + 8) break; c.globalAlpha = V.lane && u > hit ? 1 - V.lane : 1; const w = phone ? 3.5 : 5; bar(u + w * 0.7, w, 'rgba(14,4,0,.4)', -3); bar(u, w, '#8d8a86', -2); bar(u - w * 0.18, w * 0.42, '#f1eee8', -2); c.globalAlpha = 1; }
    if (V.lane > 0.01) { const g = N.v ? c.createLinearGradient(0, hit - 20, 0, hit + 30) : c.createLinearGradient(hit - 20, 0, hit + 30, 0), k = N.v ? 'rgba(66,30,8,' : 'rgba(18,7,4,'; g.addColorStop(0, k + '0)'); g.addColorStop(1, k + 0.55 * V.lane + ')'); c.fillStyle = g; const h = halfAt(E) - 7; N.v ? c.fillRect(V.center - h, hit - 20, h * 2, E) : c.fillRect(hit - 20, V.center - h, E, h * 2); }
    /* nut, bone */
    const nw = phone ? 7 : 12; bar(V.nut + 2, nw, 'rgba(14,4,0,.45)'); bar(V.nut - 2, nw, '#e9dcc0', 1); bar(V.nut - 2 - nw * 0.3, nw * 0.25, '#fffaf0', 1);
    /* strings */
    const lit = S.prepareOpen && S.screen === 'play' ? (prep === 'heard' ? -1 : prep === 'listen' && N.v ? 3 : 0) : -1;
    for (let i = 0; i < N.n; i++) {
      const low = N.v && i === 0 && S.ukeG === 'low', gz = low ? 1 : N.gauge[i], w = Math.max(1.2, gz * (phone ? (N.v ? 4.4 : 3.4) : N.v ? 6.4 : 5.6)), wound = N.v ? low : i < (S.guitarType === 'electric' ? 3 : 4);
      const a = amp[i] * Math.exp(-(now - ampAt[i]) / 330), path = (dx, dy, sw = 0) => { c.beginPath(); const n = a > 0.03 ? 40 : 2; for (let q = 0; q <= n; q++) { const u = V.nut + ((E + 10 - V.nut) * q) / n, p = pt(u, i), o = sw * Math.sin((Math.PI * q) / n); N.v ? c.lineTo(p[0] + dx + o, p[1] + dy) : c.lineTo(p[0] + dx, p[1] + dy + o); } };
      const h0 = pt(V.nut, i), fan = N.v ? [V.center + (h0[0] - V.center) * 1.12, -6] : [-6, V.center + (h0[1] - V.center) * 1.12], sw = a * (phone ? 6 : 9) * Math.sin(now * 0.09 + i);
      const run = (dx, dy, col, lw) => { c.strokeStyle = col; c.lineWidth = lw; path(dx, dy, sw); c.stroke(); c.beginPath(); c.moveTo(h0[0] + dx, h0[1] + dy); c.lineTo(fan[0] + dx, fan[1] + dy); c.stroke(); };
      if (i === lit) { c.globalAlpha = 0.5 + 0.2 * (calm.matches ? 1 : Math.sin(now / 420)); run(0, 0, 'rgba(255,246,214,.75)', w + 16); c.globalAlpha = 1; }
      if (i !== lit) run(N.v ? 4 : 1, N.v ? 2 : 5, 'rgba(10,3,0,.42)', w);
      if (N.v && !low) { run(0, 0, '#d9d2c2', w); run(-w * 0.16, 0, '#fffdf6', w * 0.5); }
      else { run(0, 0, wound ? '#8f6b3e' : '#a9a9a8', w); run(N.v ? -w * 0.16 : 0, N.v ? 0 : -w * 0.16, wound ? '#e2bd84' : '#f4f3f0', w * 0.42); if (wound) { c.setLineDash([1.1, 1.3]); run(0, 0, 'rgba(58,34,12,.5)', w); c.setLineDash([]); } }
    }
    V.lane > 0.5 ? drawLane() : drawChord(now);
  }
  function dot(u, i, r, t, finger, ghost, ring) {
    const p = pt(u, i), col = finger ? FC[finger] : IVORY; c.beginPath(); c.arc(...p, r, 0, TAU);
    if (ghost) { c.fillStyle = 'rgba(22,9,5,.62)'; c.fill(); c.setLineDash([5, 4]); c.strokeStyle = col; c.lineWidth = 2; c.stroke(); c.setLineDash([]); label(t, ...p, r * 1.15, col); return; }
    if (!finger) { c.fillStyle = 'rgba(22,9,5,.72)'; c.fill(); c.strokeStyle = IVORY; c.lineWidth = Math.max(2.5, r * 0.16); c.stroke(); if (t) label(t, ...p, r * 1.2, IVORY); return; }
    c.save(); c.shadowColor = 'rgba(10,2,0,.55)'; c.shadowBlur = 8 * dpr; c.shadowOffsetY = 3 * dpr; c.fillStyle = col; c.fill(); c.restore(); label(t, ...p, r * 1.35, INK);
    if (ring) { c.beginPath(); c.arc(...p, r + 6, 0, TAU); c.setLineDash([5, 4]); c.strokeStyle = IVORY; c.lineWidth = 2; c.stroke(); c.setLineDash([]); }
  }
  function capsule(f, i0, i1, r, finger, ghost) { const a = pt(midFret(f), i0), b = pt(midFret(f), i1); c.lineCap = 'round'; c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.strokeStyle = ghost ? 'rgba(22,9,5,.62)' : FC[finger]; c.lineWidth = r * (ghost ? 2 : 2); c.stroke(); c.lineCap = 'butt'; if (ghost) { const x = Math.min(a[0], b[0]) - r, y = Math.min(a[1], b[1]) - r; c.setLineDash([5, 4]); c.strokeStyle = FC[finger]; c.lineWidth = 2; rr(x, y, Math.abs(a[0] - b[0]) + r * 2, Math.abs(a[1] - b[1]) + r * 2, r); c.stroke(); c.setLineDash([]); } label(String(finger), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, r * 1.3, ghost ? FC[finger] : INK); }
  function shape(name, ghost, other) {
    const sh = SHAPES[S.instrument][name], r = dotR() * (ghost ? 0.82 : 1); if (!sh) return;
    const barre = {}; sh.frets.forEach((f, i) => { if (f) (barre[sh.fingers[i] + '-' + f] ??= []).push(i); });
    if (!ghost) sh.frets.forEach((f, i) => { const u = midFret(0), q = phone ? 9 : 14; if (f === 0) dot(u, i, q, '', null); if (f === null) { const p = pt(u, i); c.strokeStyle = IVORY; c.lineWidth = 3; c.beginPath(); c.moveTo(p[0] - q * 0.6, p[1] - q * 0.6); c.lineTo(p[0] + q * 0.6, p[1] + q * 0.6); c.moveTo(p[0] + q * 0.6, p[1] - q * 0.6); c.lineTo(p[0] - q * 0.6, p[1] + q * 0.6); c.stroke(); } });
    Object.entries(barre).forEach(([k, is]) => {
      const [finger, f] = k.split('-').map(Number), same = (i) => other && other.frets[i] === f;
      if (ghost && is.every(same)) return; // the finger that stays is ringed on the current shape instead
      if (is.length > 1) capsule(f, is[0], is[is.length - 1], r, finger, ghost); else dot(midFret(f), is[0], r, String(finger), finger, ghost, !ghost && same(is[0]));
    });
  }
  function drawChord(now) {
    const scr = S.screen, N = nk();
    if (scr === 'play' && S.prepareOpen) return;
    if (scr === 'home' || scr === 'entry') return shape(scr === 'home' ? homeChord : 'C');
    if (scr === 'result') {
      const [a, b] = RESULT[S.instrument].weak, A = SHAPES[S.instrument][a], B = SHAPES[S.instrument][b]; shape(b, true, A); shape(a, false, B);
      /* each finger's way to its next place */
      A.fingers.forEach((g, i) => { const j = B.fingers.indexOf(g); if (!g || j < 0 || (i === j && A.frets[i] === B.frets[j])) return; const p = pt(midFret(A.frets[i]), i), q = pt(midFret(B.frets[j]), j), d = Math.hypot(q[0] - p[0], q[1] - p[1]), r = dotR(), ux = (q[0] - p[0]) / d, uy = (q[1] - p[1]) / d; if (d < r * 2.4) return; const e = [q[0] - ux * r * 0.95, q[1] - uy * r * 0.95]; c.strokeStyle = FC[g]; c.lineWidth = 3; c.beginPath(); c.moveTo(p[0] + ux * r * 1.1, p[1] + uy * r * 1.1); c.lineTo(...e); c.moveTo(e[0] - ux * 11 - uy * 7, e[1] - uy * 11 + ux * 7); c.lineTo(...e); c.lineTo(e[0] - ux * 11 + uy * 7, e[1] - uy * 11 - ux * 7); c.stroke(); });
      return;
    }
    const cur = AG.current(), nx = AG.nextChange(); if (!cur) return;
    const A = SHAPES[S.instrument][cur.chord], B = nx && SHAPES[S.instrument][nx.chord]; if (nx) shape(nx.chord, true, A); shape(cur.chord, false, B);
    if (V.strum > 0.01) strumMarks(A, now);
  }
  /** strokes drawn through exactly the strings that should sound */
  function strumMarks(sh, now) {
    const N = nk(), first = sh.frets.findIndex((f) => f !== null), bt = Math.floor(S.beat % 4), fr = S.beat % 1, E = endU();
    const stroke = (u, on, past, k) => {
      const a = pt(u, first), b = pt(u, N.n - 1), o = gap() * (phone && N.v ? 0.2 : 0.42), s = N.v ? [a[0] - o, a[1]] : [a[0], a[1] + o], e = N.v ? [b[0] + o, b[1]] : [b[0], b[1] - o], m = [s[0] + (e[0] - s[0]) * k, s[1] + (e[1] - s[1]) * k];
      c.globalAlpha = V.strum * (on ? 1 : past ? 0.28 : 0.62); c.strokeStyle = 'rgba(12,4,2,.55)'; c.lineWidth = on ? 13 : 7; c.lineCap = 'round'; c.beginPath(); c.moveTo(...s); c.lineTo(...e); c.stroke();
      c.strokeStyle = IVORY; c.lineWidth = on ? 8 : 3; c.beginPath(); c.moveTo(...s); c.lineTo(...m); const h = on ? 14 : 9; if (k > 0.2) { if (N.v) { c.moveTo(m[0] - h, m[1] - h); c.lineTo(...m); c.lineTo(m[0] - h, m[1] + h); } else { c.moveTo(m[0] - h, m[1] + h); c.lineTo(...m); c.lineTo(m[0] + h, m[1] + h); } } c.stroke(); c.lineCap = 'butt'; c.globalAlpha = 1;
    };
    const k = S.playing ? Math.min(1, fr * 3.2 + 0.15) : 1;
    if (phone || N.v) return stroke(N.v ? (phone ? Math.min(E - 120, fretU(4) + 70) : fretU(4) + 66) : fretU(3) + 38, true, false, k);
    const u0 = fretU(4) + 62, st = (E - 56 - u0) / 3; for (let i = 0; i < 4; i++) stroke(u0 + st * i, i === bt, i < bt, i === bt ? k : 1);
  }
  function drawLane() {
    const N = nk(), hit = hitU(), pb = lanePpb(), beat = S.screen === 'play' ? S.beat : 0, r = dotR(), E = endU(), mel = SONGS.ode.melody; if (S.prepareOpen && S.screen === 'play') return;
    const h = halfAt(hit) - 5; c.fillStyle = IVORY; N.v ? c.fillRect(V.center - h, hit - 2, h * 2, 4) : c.fillRect(hit - 2, V.center - h, 4, h * 2);
    for (let b = Math.ceil(beat); b < beat + (E - hit) / pb && b <= 32; b++) { if (b % 4) continue; const u = hit + (b - beat) * pb - pb * 0.5 + 0; if (u < hit + 8) continue; const g = halfAt(u) - 6; c.fillStyle = 'rgba(251,240,220,.3)'; N.v ? c.fillRect(V.center - g, u, g * 2, 1.5) : c.fillRect(u, V.center - g, 1.5, g * 2); }
    for (let q = mel.length - 1; q >= 0; q--) {
      const e = mel[q], u = hit + (e.beat - beat) * pb, u2 = hit + (e.beat + e.beats - beat) * pb - r * 1.25, [i, f, g] = POS[S.instrument][e.pitch]; if (u > E + r || u2 < hit) continue;
      const now = beat >= e.beat && beat < e.beat + e.beats, s = Math.max(u, hit); c.globalAlpha = 1; c.strokeStyle = g ? FC[g] : IVORY; c.lineWidth = 5; if (u2 > s) { c.beginPath(); c.moveTo(...pt(s, i)); c.lineTo(...pt(u2, i)); c.stroke(); }
      dot(s, i, now ? r * 1.12 : r, String(f), g);
      if (g && !now) { const p = pt(s, i), z = phone ? 8.5 : 10, x = p[0] + r * 0.82, y = p[1] + r * 0.82; c.beginPath(); c.arc(x, y, z, 0, TAU); c.fillStyle = INK; c.fill(); label(String(g), x, y, phone ? 14 : 16, FC[g], 700); }
    }
    /* the same note where the finger really goes */
    const cur = AG.current(beat, mel), nx = AG.next(beat, mel), put = (e, ghost) => { const [i, f, g] = POS[S.instrument][e.pitch]; if (f) dot(midFret(f), i, r * (ghost ? 0.85 : 1.05), String(g), g, ghost); else dot(midFret(0), i, r * (ghost ? 0.55 : 0.75), '', null, false); };
    if (nx && cur && nx.pitch !== cur.pitch && POS[S.instrument][nx.pitch][1]) put(nx, true); if (cur) put(cur);
  }
  function draw(now = performance.now()) { c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H); S.instrument === 'piano' ? drawPiano(now) : drawNeck(now); }

  /* ---------- stage loop: draws only when something moves ---------- */
  const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
  function loop(now) {
    if (tween) { const t = Math.min(1, (now - tween.at) / 850), k = ease(t); for (const q in tween.to) V[q] = tween.from[q] + (tween.to[q] - tween.from[q]) * k; if (t === 1) tween = null; place(); dirty = true; }
    const ringing = S.instrument !== 'piano' && amp.some((a, i) => a && now - ampAt[i] < 1500), pulse = S.prepareOpen && S.instrument !== 'piano' && !calm.matches;
    if (V && (dirty || ringing || pulse)) { dirty = false; draw(now); }
    requestAnimationFrame(loop);
  }
  function place() { // hand the instrument's geometry to the panels
    const st = body.style, px = (k, v) => st.setProperty(k, v.toFixed(1) + 'px');
    if (S.instrument === 'piano') { px('--kb', V.top); px('--rail', railY()); if (!phone || S.screen !== 'play') { px('--lx', keyX(43)); px('--lw', keyX(55) + kw() - keyX(43)); px('--rx', keyX(60)); px('--rw', keyX(67) + kw() - keyX(60)); } px('--right', keyX(69) + 24); }
    else if (S.instrument === 'guitar') { px('--nut', V.nut); px('--btop', V.center - halfAt(W)); px('--bbot', V.center + halfAt(W)); px('--f3', fretU(3)); }
    else px('--neckside', W - V.center + V.half * 1.09 + (phone ? 8 : 34));
  }
  function resize() { W = innerWidth; H = innerHeight; dpr = Math.min(2, devicePixelRatio || 1); phone = W <= 760; cv.width = W * dpr; cv.height = H * dpr; if (V) { V = target(); tween = null; place(); masteryLabels(); } dirty = true; }

  /* ---------- panels ---------- */
  const ICON = { ok: '<svg viewBox="0 0 18 18"><circle cx="9" cy="9" r="8"/></svg>', early: '<svg viewBox="0 0 18 18"><path d="M14 1v16L2 9z"/></svg>', late: '<svg viewBox="0 0 18 18"><path d="M4 1v16l12-8z"/></svg>' };
  const VC = { piano: ['#7bd88f', '#8fc0ff', '#ffc24d'], guitar: ['#14613a', '#1d4fa0', '#7c3d00'], ukulele: ['#7bd88f', '#9ccaff', '#ffc24d'] };
  $('#switch').innerHTML = Object.entries(LABEL).map(([k, v]) => `<button data-inst="${k}">${v}</button>`).join('');
  $$('.tempo').forEach((e) => { e.innerHTML = '<button data-speed="-0.1" aria-label="慢一點">−</button><output></output><button data-speed="0.1" aria-label="快一點">＋</button>'; });
  $$('.transport').forEach((e) => { e.innerHTML = '<button class="pp" aria-label="播放"><svg class="pl" viewBox="0 0 24 24"><path d="M7 4.5v15L20 12z"/></svg><svg class="pa" viewBox="0 0 24 24"><path d="M6 5h4.2v14H6zM13.8 5H18v14h-4.2z"/></svg></button><div class="tempo"><button data-speed="-0.1" aria-label="慢一點">−</button><output></output><button data-speed="0.1" aria-label="快一點">＋</button></div><div class="pos"><span></span><input type="range" min="0" step="0.5" aria-label="歌曲位置"></div>'; });
  $$('.beats').forEach((e) => { e.setAttribute('aria-label', '刷法：每拍往下刷一次'); const lying = e.closest('[data-i=guitar]'); /* same direction as the stroke on the strings: guitar uses the pick-down sign, ukulele runs left to right */
    e.innerHTML = `<i><svg viewBox="0 0 22 22"><path d="${lying ? 'M4 19V5h14v14M4 7h14' : 'M2 11h17M13 5l6 6-6 6'}"/></svg>下</i>`.repeat(4); });
  $$('.chords').forEach((e) => { e.innerHTML = ['C', 'F', 'G'].map((x) => `<button data-chord="${x}" aria-label="${x} 和弦">${x}</button>`).join(''); });
  $('.tune').innerHTML = STRING_NAMES.ukulele.map((n, i) => `<button data-tune="${i}" aria-label="聽第 ${4 - i} 弦 ${n}">${n}</button>`).join('');
  const charBeats = [];
  $('#u-ly').innerHTML = SONGS.twinkle.lines.map((l, i) => `<div class="l">${l.map((g, j) => { const b = 8 + i * 8 + j * 2; return `<span class="g" data-c="${g.chord}">${[...g.lyric].map((ch, k) => { charBeats.push([b + k, g.lyric.length === 1 ? 2 : 1, i]); return `<span class="c">${ch}</span>`; }).join('')}</span>`; }).join('')}</div>`).join('');
  const uLines = $$('#u-ly .l'), uChars = $$('#u-ly .c'), uGroups = $$('#u-ly .g');
  const lineHTML = (l, n) => `<div class="lyr${n ? ' n' : ''}">${l.map((g) => `<span><em>${g.chord}</em>${g.lyric}</span>`).join('')}</div>`;
  let gLine = null;
  $('#u-sol').innerHTML = Array.from({ length: 8 }, (_, k) => `<div>${SONGS.ode.melody.filter((e) => Math.floor(e.beat / 4) === k).map((e) => `<span>${SOL[e.pitch % 12]}</span>`).join('')}</div>`).join('');
  const sBars = $$('#u-sol div'), sNotes = $$('#u-sol span');
  function masteryLabels() { const m = $('#mastery'); if (S.instrument !== 'piano' || S.screen !== 'result' || !V) return; const T = target(), mid = (keyX(55) + kw() + keyX(60)) / 2; m.innerHTML = RESULT.piano.sections.map((s, i) => `<b class="${weakBars[i] ? 'weak' : ''}" style="left:${mid}px;top:${T.top - (phone ? 10 : 14) - (i * 4 + 2) * T.ppb}px">${Math.round(s * 100)}%</b>`).join(''); }

  let lastRoute = '';
  function render() {
    const i = S.instrument, route = i + S.screen, first = !lastRoute, changed = route !== lastRoute, sameInst = lastRoute.startsWith(i);
    body.dataset.i = i; body.dataset.s = S.screen;
    const isBar = S.screen === 'play' || S.screen === 'result'; $('#top').hidden = isBar; $('#bar').hidden = !isBar; text($('#songname'), SONGS[S.song].title); $('#status').hidden = S.screen !== 'play';
    $$('#ui>[data-i]').forEach((e) => { e.hidden = !(e.dataset.i === i && e.dataset.s.split(' ').includes(S.screen) && (!e.dataset.song || e.dataset.song === S.song)); });
    $$('#ui section [data-song]:not(button)').forEach((e) => { e.hidden = e.dataset.song !== S.song; });
    if ($('#nav')._i !== i) { $('#nav')._i = i; $('#nav').innerHTML = NAV[i].map((n, k) => `<button ${k ? 'data-toast' : 'aria-current="page" data-home'}>${n}</button>`).join(''); }
    const press = (q, f) => $$(q).forEach((b) => b.setAttribute('aria-pressed', String(f(b.dataset))));
    press('[data-inst]', (d) => d.inst === i); press('[data-mode]', (d) => d.mode === S.mode); press('[data-hands]', (d) => d.hands === S.hands); press('[data-chord]', (d) => d.chord === homeChord); press('button[data-song]', (d) => d.song === (entrySong[i] || 'twinkle')); press('[data-gt]', (d) => d.gt === S.guitarType); press('[data-g]', (d) => d.g === S.ukeG); press('[data-in]', (d) => d.in === prepIn);
    $$('.ranges button').forEach((b) => b.classList.toggle('lit', S.hands === 'both' || S.hands === b.dataset.hands));
    const bpm = Math.round(SONGS[songNow()].bpm * S.speed); $$('.tempo output').forEach((o) => { if (o._v !== bpm) { o._v = bpm; o.innerHTML = `<b>${bpm}</b><em> 拍/分</em>`; } });
    const run = S.playing || !!waiting; body.classList.toggle('playing', run); $$('.pp').forEach((b) => b.setAttribute('aria-label', run ? '暫停' : '播放'));
    text($('#status span'), AG.statusText()); $('#status').classList.toggle('on', ['midi', 'mic'].includes(S.input[i])); $('#status').setAttribute('aria-label', '輸入：' + AG.statusText() + '，點一下重新準備');
    if (S.screen === 'result') { const r = RESULT[i]; $$('.advice').forEach((e) => text(e, r.advice)); $$('.counts').forEach((e) => { e.innerHTML = [['ok', '準'], ['early', '早'], ['late', '晚']].map(([k, t], n) => `<div><b>${r[k]}</b><span style="fill:${VC[i][n]};display:flex">${ICON[k]}</span>${t}</div>`).join(''); }); }
    /* prepare */
    const open = S.prepareOpen && S.screen === 'play'; $('#ui').inert = open;
    $$('.overlay').forEach((o) => { const on = open && o.id === 'prep-' + i, was = o.classList.contains('open'); o.classList.toggle('open', on); o.inert = !on; if (on && !was) { prep = 'idle'; if (!first) setTimeout(() => $('.ok', o)?.focus({ preventScroll: true }), 420); } }); if (!open) { prep = 'idle'; clearTimeout(prepT); } prepText();
    /* move the instrument, never rebuild it */
    const T = target(); if (first || !sameInst || calm.matches || S.frozen) { V = T; tween = null; place(); } else if (Object.keys(T).some((k) => Math.abs((tween ? tween.to[k] : V[k]) - T[k]) > 0.01)) tween = { from: { ...V }, to: T, at: performance.now() };
    body.classList.toggle('still', first || S.frozen); if (changed) masteryLabels(); lastRoute = route;
    if (S.screen !== 'play') waiting = null;
    if (pending && S.screen === 'play') { const p = pending; pending = null; setTimeout(p, S.prepared[i] ? 1000 : 650); }
    cv.setAttribute('aria-label', { piano: '鋼琴鍵盤，可以直接點，也可以用電腦鍵盤 A 到 K 彈', guitar: '吉他指板，可以點弦或拖過去刷', ukulele: '烏克麗麗琴頸，可以點弦或橫向拖過去刷' }[i]); dirty = true; frame();
  }

  let lastBeat = -1;
  const posWord = (e, inst) => { const [i, f, g] = POS[inst][e.pitch], n = OPEN[inst].length - i; return f ? `第 ${n} 弦第 ${f} 格，${FN[g]}` : `第 ${n} 弦空弦`; };
  function frame() {
    if (S.beat < 0) S.beat = 0; // core.js: the first frame after play() can run on a timestamp older than its start time
    if (S.screen !== 'play' || !V) return; dirty = true; const song = SONGS[S.song], i = S.instrument, beat = S.beat;
    $$('.transport').forEach((t) => { if (!t.offsetParent) return; const r = $('input', t); r.max = song.total - 0.5; if (document.activeElement !== r || S.playing) r.value = beat; r.style.setProperty('--p', (beat / song.total) * 100 + '%'); text($('.pos span', t), `第 ${Math.min(song.total / 4, Math.floor(beat / 4) + 1)} 小節，共 ${song.total / 4} 小節`); });
    if (song.kind === 'chords') {
      const cur = AG.current(), nx = AG.nextChange(), left = nx ? Math.ceil(nx.beat - beat) : 0, bt = Math.floor(beat % 4);
      $$('.beats').forEach((b) => [...b.children].forEach((x, k) => x.classList.toggle('on', k === bt)));
      if (i === 'guitar') {
        text($('#g-cur'), cur.chord); text($('#g-next'), nx ? nx.chord : ''); text($('#g-in'), nx ? `再 ${left} 拍` : '最後一個');
        const ln = Math.max(0, cur.line); if (gLine !== ln) { gLine = ln; const L = song.lines; $('#g-ly').innerHTML = lineHTML(L[ln]) + (L[ln + 1] ? lineHTML(L[ln + 1], true) : ''); }
        const gi = cur.line < 0 ? -1 : Math.floor(((beat - 8) % 8) / 2); $$('#g-ly .lyr:first-child>span').forEach((x, k) => x.classList.toggle('on', k === gi));
      } else {
        text($('#u-cur'), cur.chord); text($('#u-in'), nx ? `再 ${left} 拍換 ${nx.chord}` : '最後一個和弦'); text($('#u-intro'), cur.line < 0 ? `前奏，再 ${Math.ceil(8 - beat)} 拍開始唱` : '');
        const ln = Math.max(0, cur.line); uLines.forEach((l, k) => { l.hidden = k < ln || k > ln + 4; l.classList.toggle('cur', k === ln); });
        uChars.forEach((x, k) => { const [b, d] = charBeats[k]; x.classList.toggle('done', beat >= b + d); x.classList.toggle('now', beat >= b && beat < b + d); }); uGroups.forEach((g, k) => g.classList.toggle('on', beat >= 8 + k * 2 && beat < 10 + k * 2));
      }
      if (S.playing && Math.floor(beat) !== Math.floor(lastBeat)) SHAPES[i][cur.chord].frets.forEach((f, k) => { if (f !== null) setTimeout(() => bump(k), k * 14); });
    } else if (i !== 'piano') {
      const e = AG.current(), nx = AG.next(), p = i === 'guitar' ? '#g-' : '#u-'; if (e) { const [si, f, g] = POS[i][e.pitch], n = OPEN[i].length - si; const key = [n, f, g].join(), el = $(p + 'read'); if (el._k !== key) { el._k = key; el.innerHTML = `<span>第 <b>${n}</b> 弦</span> <span>${f ? `第 <b>${f}</b> 格` : '空弦'}</span>`; } }
      text($(p + 'then'), nx ? `${POS[i][e.pitch][2] ? '用' + FN[POS[i][e.pitch][2]] + '按。' : '不用按。'}下一個是${posWord(nx, i)}` : '最後一個音');
      if (i === 'ukulele') { const k = Math.floor(beat / 4), n = SONGS.ode.melody.indexOf(e); sBars.forEach((b, q) => { b.hidden = q < k || q > k + 2; b.classList.toggle('cur', q === k); }); sNotes.forEach((x, q) => { x.classList.toggle('now', q === n); x.classList.toggle('done', q < n); }); }
      if (S.playing) SONGS.ode.melody.forEach((x) => { if (x.beat <= beat && x.beat > lastBeat) bump(POS[i][x.pitch][0]); });
    } else {
      if (S.playing && S.mode === 'learn' && S.input.piano === 'screen') { const nx = handNotes().filter((e) => e.beat > beat).reduce((m, e) => Math.min(m, e.beat), 99); if (nx - beat < 0.03) wait(nx); }
      const now = handNotes().filter((e) => (waiting ? e.beat === waiting.beat : beat >= e.beat && beat < e.beat + e.beats)), say = (h) => now.filter((e) => e.hand === h).map((e) => NOTE[e.pitch % 12]).join(' 和 ');
      const R = say('R'), L = say('L'); text($('#p-hint'), waiting ? `等你彈 ${[...waiting.need].map((p) => NOTE[p % 12]).join('、')}` : [L && `左手 ${L}`, R && `右手 ${R}`].filter(Boolean).join('，'));
    }
    lastBeat = beat;
  }
  /* learn mode with on-screen keys: hold the song until the right keys are down */
  function wait(beat) { S.playing = false; S.beat = beat === 0 ? 0 : beat - 0.001; waiting = { beat, need: new Set(handNotes().filter((e) => e.beat === beat).map((e) => e.pitch)) }; render(); }
  function start() {
    if (!S.prepared[S.instrument]) return AG.openPrepare();
    if (S.instrument === 'piano' && S.mode === 'learn' && S.input.piano === 'screen') { const nx = handNotes().filter((e) => e.beat >= S.beat).reduce((m, e) => Math.min(m, e.beat), 99); if (nx < 99) return wait(nx); }
    lastBeat = S.beat - 0.01; AG.play();
  }
  function toggle() { if (S.playing || waiting) { waiting = null; AG.pause(); } else start(); }

  /* prepare; the prototype only pretends to listen */
  let prepT; const MIC = '我們要聽得到你彈的聲音。聲音只在這台裝置上即時分析，不錄音、不上傳。';
  function prepText() {
    const i = S.instrument, o = $('#prep-' + i), say = $('.say', o), ok = $('.ok', o), usesMic = i !== 'piano' || prepIn === 'mic';
    ok.disabled = prep === 'listen'; ok.style.opacity = '';
    if (prep === 'listen') { text(say, { piano: prepIn === 'midi' ? '彈琴上任何一個鍵，確認有接上。' : '彈一個音，讓我們聽聽看。', guitar: S.guitarType === 'electric' ? '把音箱聲音打開，彈第 6 弦，就是亮著、最粗的那條。' : '彈第 6 弦，就是亮著、最粗的那條。', ukulele: '彈第 1 弦，就是最右邊那條。' }[i]); text(ok, '正在聽'); }
    else if (prep === 'heard') { text(say, { piano: prepIn === 'midi' ? '接上了，每個鍵都收得到。' : '聽到了，聲音很清楚。', guitar: '聽到 E，聲音很清楚。', ukulele: '聽到 A，聲音很清楚。' }[i] + '（原型模擬，沒有真的使用麥克風或 MIDI）'); text(ok, i === 'ukulele' && S.song === 'twinkle' ? '開始唱' : '開始彈'); }
    else if (usesMic) { text(say, MIC); text(ok, '開啟麥克風'); }
    else if (prepIn === 'midi') { text(say, '接好線、打開琴的電源，再按下面的按鈕。'); text(ok, '連接 MIDI 琴'); }
    else { text(say, '點螢幕上的琴鍵，或用電腦鍵盤 A 到 K 當白鍵、W E T Y U 當黑鍵。'); text(ok, '開始試彈'); }
  }
  const heard = () => { if (prep !== 'listen') return; clearTimeout(prepT); prep = 'heard'; if (S.instrument !== 'piano') { const k = S.instrument === 'guitar' ? 0 : 3; bump(k); } prepText(); dirty = true; };
  function finish(input) { AG.finishPrepare(input, false); start(); }
  function prepOk() { if (prep === 'heard') return finish(S.instrument === 'piano' ? prepIn : 'mic'); if (S.instrument === 'piano' && prepIn === 'screen') return finish('screen'); prep = 'listen'; dirty = true; prepText(); prepT = setTimeout(heard, 2200); }

  let toastT; const toast = (t) => { const e = $('#toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('show'), 1900); };
  const begin = (song) => { pending = start; AG.go(S.instrument, 'play', song); };
  addEventListener('click', (ev) => {
    const b = ev.target.closest('button,a'); if (!b) return; const d = b.dataset; if (ev.detail) b.blur();
    if (b.classList.contains('brand')) { ev.preventDefault(); return AG.go(S.instrument, 'home'); }
    if ('toast' in d) return toast('原型沒有做這一頁'); if ('home' in d) return AG.go(S.instrument, 'home');
    if (d.inst) return AG.go(d.inst, S.screen === 'entry' ? 'entry' : 'home');
    if (d.start) return begin(d.start); if ('startsel' in d) return begin(entrySong[S.instrument] || 'twinkle'); if ('entry' in d) return AG.go(S.instrument, 'entry');
    if (d.mode) return AG.set({ mode: d.mode }); if (d.hands) return AG.set({ hands: d.hands }); if (d.song && b.matches('button')) { entrySong[S.instrument] = d.song; return AG.set({}); }
    if (d.speed) return AG.set({ speed: Math.max(0.4, Math.min(1.3, +(S.speed + +d.speed).toFixed(2))) });
    if (d.chord) { homeChord = d.chord; AG.strum(d.chord); SHAPES[S.instrument][d.chord].frets.forEach((f, k) => f !== null && setTimeout(() => bump(k), k * 14)); return AG.set({}); }
    if (b.id === 'exit') { waiting = null; AG.pause(); return AG.go(S.instrument, 'home'); } if (b.id === 'status') { waiting = null; return AG.openPrepare(); }
    if (b.classList.contains('pp')) return toggle(); if (b.classList.contains('close')) return AG.set({ prepareOpen: false });
    if ('again' in d) return begin(S.song); if ('slow' in d) { AG.set({ speed: 0.7 }); return begin(S.song); }
    if (d.in) { prepIn = d.in; prep = 'idle'; clearTimeout(prepT); return AG.set({}); } if (d.gt) return AG.set({ guitarType: d.gt });
    if (d.g) { AG.set({ ukeG: d.g }); pluckAt(0, 0); return; } if (d.tune) return pluckAt(+d.tune, 0);
    if (b.classList.contains('ok')) return prepOk(); if (b.classList.contains('watch')) return finish('watch');
  });
  addEventListener('input', (e) => { if (e.target.type === 'range') { waiting = null; if (S.playing) lastBeat = +e.target.value; AG.seek(+e.target.value); render(); } });

  /* ---------- touching the instrument ---------- */
  function pluckAt(i, fret) { AG.pluck(OPEN[S.instrument][i] + fret - (S.instrument === 'ukulele' && i === 0 && S.ukeG === 'low' ? 12 : 0)); bump(i); if (prep === 'listen' && i === (S.instrument === 'guitar' ? 0 : 3)) heard(); }
  function pressKey(id, p) { if (held.get(id) === p) return; held.set(id, p); AG.note(p); if (prep === 'listen') heard(); if (waiting?.need.has(p)) { waiting.need.delete(p); if (!waiting.need.size) { S.beat = waiting.beat + 0.001; waiting = null; AG.play(); } else frame(); } dirty = true; }
  const release = (id) => { if (held.delete(id)) dirty = true; };
  function pianoAt(x, y) { if (y < V.top) return null; let hit = null; for (let p = 24; p < 100; p++) { const [a, w] = keyBox(p); if (x >= a && x < a + w) { if (isBlack(p)) { if (y < V.top + V.h * 0.63) return p; } else hit = p; } } return hit; }
  const drag = new Map();
  function neckAt(x, y) { const v = nk().v, u = v ? y : x, t = v ? x : y; if (Math.abs(t - V.center) > halfAt(u) + 6) return null; let best = 0; for (let i = 1; i < nk().n; i++) if (Math.abs(across(i, u) - t) < Math.abs(across(best, u) - t)) best = i; let f = 0; while (u > fretU(f) && f < 12) f++; return { i: best, u, f: u < V.nut ? 0 : f }; }
  const chordNow = () => (V.lane > 0.5 ? null : S.screen === 'play' ? AG.current()?.chord : S.screen === 'home' ? homeChord : 'C');
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); if (S.instrument === 'piano') { const p = pianoAt(e.clientX, e.clientY); if (p !== null) pressKey(e.pointerId, p); return; } const a = neckAt(e.clientX, e.clientY); drag.set(e.pointerId, a); if (!a) return; const sh = SHAPES[S.instrument][chordNow()], strumZone = sh && a.f > 4, f = strumZone ? sh.frets[a.i] : a.f; if (f !== null) pluckAt(a.i, f); });
  cv.addEventListener('pointermove', (e) => { if (S.instrument === 'piano') { if (held.has(e.pointerId)) { const p = pianoAt(e.clientX, e.clientY); p === null ? release(e.pointerId) : pressKey(e.pointerId, p); } return; } if (!drag.has(e.pointerId)) return; const a = neckAt(e.clientX, e.clientY), was = drag.get(e.pointerId); if (!a) return; if (was && was.i === a.i) return; const sh = SHAPES[S.instrument][chordNow()], step = was ? Math.sign(a.i - was.i) : 0; for (let i = was ? was.i + step : a.i; ; i += step) { const f = sh ? sh.frets[i] : 0; if (f !== null) pluckAt(i, f); if (i === a.i || !step) break; } drag.set(e.pointerId, a); });
  ['pointerup', 'pointercancel'].forEach((t) => cv.addEventListener(t, (e) => { release(e.pointerId); drag.delete(e.pointerId); }));
  const KEYS = 'awsedftgyhujk';
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape' && S.prepareOpen) return AG.set({ prepareOpen: false });
    if (e.key === ' ' && S.screen === 'play' && !S.prepareOpen) { if (document.activeElement?.matches('button:focus-visible')) return; e.preventDefault(); if (!e.repeat) toggle(); return; }
    const k = KEYS.indexOf(e.key.toLowerCase()); if (S.instrument === 'piano' && k >= 0 && !e.repeat) pressKey(e.code, 60 + k);
  });
  addEventListener('keyup', (e) => release(e.code)); addEventListener('blur', () => { held.clear(); dirty = true; });

  addEventListener('resize', resize);
  AG.on(() => { if (!W) resize(); const from = S.screen === 'entry' ? null : S.song; if (from && S.screen === 'play' && S.instrument !== 'piano') entrySong[S.instrument] = from; if (S.prepareOpen && S.playing) S.playing = false; render(); }); AG.onFrame(frame);
  AG.start(); requestAnimationFrame(loop); document.fonts?.ready.then(() => { fontsIn = 1; dirty = true; document.documentElement.dataset.ready = '1'; });
})();

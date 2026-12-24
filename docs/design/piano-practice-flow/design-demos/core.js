/* Shared by the three directions: songs, icons, staff, waterfall, key strip and a simulated practice run.
   Nothing here opens a microphone or MIDI; the run plays itself so the flow can be looked at. */
'use strict';

const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const STEP = { 0: [0, 0], 1: [0, 1], 2: [1, 0], 3: [1, 1], 4: [2, 0], 5: [3, 0], 6: [3, 1], 7: [4, 0], 8: [4, 1], 9: [5, 0], 10: [5, 1], 11: [6, 0] };
const LETTER = 'CDEFGAB';
const dia = (p) => (Math.floor(p / 12) - 1) * 7 + STEP[p % 12][0];
const sharp = (p) => STEP[p % 12][1] === 1;
const nameOf = (p) => LETTER[STEP[p % 12][0]] + (sharp(p) ? '♯' : '') + (Math.floor(p / 12) - 1);

function line(str, hand) {
  let t = 0;
  const out = [];
  for (const tok of str.trim().split(/\s+/)) {
    if (tok === '|') continue;
    const [names, len] = tok.split(':');
    const d = Number(len ?? 1);
    for (const n of names.split('+')) {
      const m = /^([A-G])(#?)(\d)$/.exec(n);
      out.push({ p: PC[m[1]] + (m[2] ? 1 : 0) + (Number(m[3]) + 1) * 12, t, d, hand });
    }
    t += d;
  }
  return out;
}

const odeA = 'E4 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | ';
const twA = 'C4 C4 G4 G4 | A4 A4 G4:2 | F4 F4 E4 E4 | D4 D4 C4:2 | ';
const twB = 'G4 G4 F4 F4 | E4 E4 D4:2 | ';
const twL = 'C3+G3:4 | F3+A3:2 C3+G3:2 | F3+A3:2 C3+G3:2 | G2+D3:2 C3+G3:2 | ';
const twM = 'C3+G3:2 F3+A3:2 | C3+G3:2 G2+D3:2 | ';
const SONGS = [
  { id: 'ode', title: '歡樂頌', by: '貝多芬', bpm: 96, bar: 4, tint: '#6a46f5', mastery: [92, 80, 88, 54, 95, 81, 62, 70], last: '今天',
    r: `${odeA} E4:1.5 D4:.5 D4:2 | ${odeA} D4:1.5 C4:.5 C4:2`, l: 'C3+G3:4 G2+D3:4 C3+G3:4 G2+D3:4 C3+G3:4 G2+D3:4 C3+G3:4 G2+D3:2 C3+G3:2' },
  { id: 'star', title: '小星星', by: '法國民謠', bpm: 88, bar: 4, tint: '#0f7fb0', mastery: [96, 90, 85, 78, 60, 58, 60, 55, 90, 88, 84, 80], last: '昨天', r: twA + twB + twB + twA, l: twL + twM + twM + twL },
  { id: 'minuet', title: 'G 大調小步舞曲', by: '佩措爾德', bpm: 104, bar: 3, tint: '#a8437c', mastery: [70, 66, 40, 52, 48, 35, 30, 58], last: '3 天前',
    r: 'D5 G4:.5 A4:.5 B4:.5 C5:.5 | D5 G4 G4 | E5 C5:.5 D5:.5 E5:.5 F#5:.5 | G5 G4 G4 | C5 D5:.5 C5:.5 B4:.5 A4:.5 | B4 C5:.5 B4:.5 A4:.5 G4:.5 | F#4 G4:.5 A4:.5 B4:.5 G4:.5 | A4:3',
    l: 'G3:2 A3 | B3:3 | C4:3 | B3:3 | A3:3 | G3:3 | D4 B3 G3 | D4 D3 C4' },
  { id: 'bells', title: '鈴兒響叮噹', by: '皮爾彭特', bpm: 112, bar: 4, tint: '#b45309', mastery: [], last: '',
    r: 'E4 E4 E4:2 | E4 E4 E4:2 | E4 G4 C4:1.5 D4:.5 | E4:4 | F4 F4 F4:1.5 F4:.5 | F4 E4 E4 E4:.5 E4:.5 | E4 D4 D4 E4 | D4:2 G4:2',
    l: 'C3+G3:4 C3+G3:4 C3+G3:4 C3+G3:4 F3+A3:4 C3+G3:4 G2+D3:4 G2+D3:4' },
  { id: 'canon', title: '卡農', by: '帕海貝爾', bpm: 72, bar: 4, tint: '#15803d', mastery: [], last: '',
    r: 'F#5:2 E5:2 | D5:2 C#5:2 | B4:2 A4:2 | B4:2 C#5:2 | D5:2 C#5:2 | B4:2 A4:2 | G4:2 F#4:2 | G4:2 E4:2', l: 'D3:2 A2:2 B2:2 F#2:2 G2:2 D2:2 G2:2 A2:2 D3:2 A2:2 B2:2 F#2:2 G2:2 D2:2 G2:2 A2:2' },
  { id: 'tigers', title: '兩隻老虎', by: '法國民謠', bpm: 100, bar: 4, tint: '#4748d1', mastery: [98, 97, 94, 92, 90, 88, 96, 95], last: '上週',
    r: 'C4 D4 E4 C4 | C4 D4 E4 C4 | E4 F4 G4:2 | E4 F4 G4:2 | G4:.5 A4:.5 G4:.5 F4:.5 E4 C4 | G4:.5 A4:.5 G4:.5 F4:.5 E4 C4 | C4 G3 C4:2 | C4 G3 C4:2',
    l: 'C3+G3:4 C3+G3:4 C3+G3:4 C3+G3:4 C3+G3:4 C3+G3:4 C3+G3:4 C3+G3:4' },
];
for (const s of SONGS) {
  s.notes = [...line(s.r, 'R'), ...line(s.l, 'L')].sort((a, b) => a.t - b.t || a.p - b.p);
  s.beats = Math.max(...s.notes.map((n) => n.t + n.d));
  s.bars = Math.ceil(s.beats / s.bar - 0.001);
  s.sec = Math.round((s.beats * 60) / s.bpm);
  // Engraved spacing: short notes get more room than their share of the beat
  const on = [...new Set([...s.notes.map((n) => n.t), ...Array.from({ length: s.bars + 1 }, (_, b) => b * s.bar)])].sort((a, b) => a - b);
  const at = [0];
  for (let i = 1; i < on.length; i++) at[i] = at[i - 1] + (on[i] - on[i - 1] < 1 ? 0.55 + (on[i] - on[i - 1]) * 0.45 : on[i] - on[i - 1]);
  s.x = (t) => { let i = on.findIndex((o) => o > t) - 1; if (i < 0) i = on.length - 2; return at[i] + ((t - on[i]) / (on[i + 1] - on[i])) * (at[i + 1] - at[i]); };
  s.score = s.mastery.length ? Math.round(s.mastery.reduce((a, b) => a + b) / s.mastery.length) : null;
}
const songOf = (id) => SONGS.find((s) => s.id === id) ?? SONGS[0];
const mmss = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;

/** Steps to play for one hand choice: notes that start together */
function stepsOf(song, hand) {
  const m = new Map();
  for (const n of song.notes) if (hand === 'both' || n.hand === (hand === 'right' ? 'R' : 'L')) m.set(n.t, [...(m.get(n.t) ?? []), n]);
  return [...m].sort((a, b) => a[0] - b[0]).map(([t, notes]) => ({ t, notes }));
}

// ---------- drawing ----------
const ICON = {
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none"/>', pause: '<path d="M8 5v14M16 5v14" stroke-width="3.4"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>', back: '<path d="M14.5 5l-7 7 7 7"/>', gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>',
  again: '<path d="M5 12a7 7 0 1 0 2.2-5.1"/><path d="M7.5 3v4.2h4.2"/>', loop: '<path d="M5 11V9.5A2.5 2.5 0 0 1 7.500 7H18M15 4l3 3-3 3M19 13v1.500a2.500 2.500 0 0 1-2.500 2.500H6M9 20l-3-3 3-3"/>',
  mic: '<rect x="9" y="3.500" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/>', keys: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M9 5v14M15 5v14M7.500 5v7h3V5M13.500 5v7h3V5"/>',
  file: '<path d="M6 3.500h8l4.500 4.500v12.500H6z"/><path d="M12.200 11v6M9.200 14h6"/>', search: '<circle cx="11" cy="11" r="6"/><path d="M15.500 15.500L20 20"/>', list: '<path d="M4 6.500h16M4 12h16M4 17.500h10"/>',
  check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>', lock: '<rect x="5.500" y="11" width="13" height="9" rx="2"/><path d="M8.500 11V8a3.500 3.500 0 0 1 7 0v3"/>', next: '<path d="M6 5l9 7-9 7zM18.500 5v14"/>',
  more: '<circle cx="5.500" cy="12" r="1.500" fill="currentColor"/><circle cx="12" cy="12" r="1.500" fill="currentColor"/><circle cx="18.500" cy="12" r="1.500" fill="currentColor"/>',
};
const icon = (n, s = 22) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`;

/** Which hand, drawn as the half of the keyboard that is lit */
const handPic = (h) => `<svg width="46" height="22" viewBox="0 0 46 22" aria-hidden="true"><rect x=".7" y=".7" width="44.600" height="20.600" rx="3" fill="var(--panel)" stroke="var(--border-strong)" stroke-width="1.400"/>${h !== 'right' ? '<rect x="1.500" y="1.500" width="21" height="19" rx="2" fill="var(--left)"/>' : ''}${h !== 'left' ? '<rect x="23.500" y="1.500" width="21" height="19" rx="2" fill="var(--right)"/>' : ''}${[7.5, 13, 18.5, 27, 32.5, 38].map((x) => `<rect x="${x - 1.5}" y="1" width="3.200" height="11" fill="#23262f"/>`).join('')}</svg>`;
const HAND = { both: '雙手', right: '右手', left: '左手' };

/** A song's cover: its own notes as a piano roll */
function cover(song, bars = 4) {
  const ns = song.notes.filter((n) => n.t < bars * song.bar);
  const lo = Math.min(...ns.map((n) => n.p)) - 2, hi = Math.max(...ns.map((n) => n.p)) + 3;
  const W = 200, H = 120, X = W / (bars * song.bar), Y = H / (hi - lo);
  return `<svg class="cover" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true" style="background:${song.tint}">${ns.map((n) => `<rect x="${(n.t * X + 1).toFixed(1)}" y="${((hi - n.p) * Y).toFixed(1)}" width="${Math.max(4, n.d * X - 2.4).toFixed(1)}" height="${Math.max(4.5, Y * 0.95).toFixed(1)}" rx="2" fill="#fff" opacity="${n.hand === 'R' ? 0.96 : 0.42}"/>`).join('')}</svg>`;
}

/** Mastery per bar, as in the app's section strip */
const strip = (song, vals = song.mastery) => `<span class="strip" role="img" aria-label="每小節熟練度">${Array.from({ length: song.bars }, (_, i) => `<i class="${vals[i] == null ? '' : vals[i] >= 80 ? 'ok' : vals[i] >= 55 ? 'mid' : 'low'}"></i>`).join('')}</span>`;

class Staff {
  /** opts.fit: draw all bars across the width (preview). Otherwise it scrolls under a fixed play line */
  constructor(el, song, opts = {}) {
    Object.assign(this, { el, song, opts, hand: 'both', beat: 0, done: -1, loop: null, marks: null, weak: null });
    el.classList.add('staff');
    this.ro = new ResizeObserver(() => this.layout());
    this.ro.observe(el);
  }
  setSong(song) { this.song = song; this.loop = null; this.weak = null; this.layout(); }
  layout() {
    const { clientWidth: W, clientHeight: H } = this.el;
    if (!W || !H) return;
    const { song, opts } = this;
    const hiR = Math.max(...song.notes.filter((n) => n.hand === 'R').map((n) => dia(n.p)));
    const loL = Math.min(...song.notes.filter((n) => n.hand === 'L').map((n) => dia(n.p)));
    const up = Math.max(3.2, (hiR - 38) / 2 + 3.4), down = Math.max(2.6, (18 - loL) / 2 + 2.4), mid = 5.4;
    const rows = opts.rows ?? 1;
    let g = H / rows / (up + 4 + mid + 4 + down);
    g = Math.min(g, W / (opts.fit ? 44 : 23));
    if (opts.maxG) g = Math.min(g, opts.maxG);
    this.g = g;
    const k = g / 10.0; // glyphs are drawn at 40pt, where one staff space is about 10
    const head = 7.6 * g;
    const tall = (up + 4 + mid + 4 + down) * g;
    const perRow = opts.fit ? Math.ceil(Math.min(song.bars, opts.bars ?? song.bars) / rows) : song.bars;
    const from = opts.from ?? 0;
    let px = Math.max(4.1 * g, W / 11);
    this.px = px; this.head = head;
    this.x0 = opts.fit ? head + g : Math.max(head + 2.6 * g, W * 0.3);
    const top0 = (H - tall * rows) / 2 + up * g;
    let fixed = '', moving = '';
    this.barBox = [];
    for (let r = 0; r < rows; r++) {
      const T = top0 + r * tall, B = T + (4 + mid) * g; // first line of each stave
      this.T = this.T && r ? this.T : T; this.B = r ? this.B : B;
      const yT = (d) => T + 4 * g - ((d - 30) * g) / 2, yB = (d) => B + 4 * g - ((d - 18) * g) / 2;
      const first = from + r * perRow, last = Math.min(song.bars, first + perRow);
      if (opts.fit) px = (W - head - g * 1.5) / (song.x(last * song.bar) - song.x(first * song.bar));
      const X = (t) => (opts.fit ? this.x0 : 0) + (song.x(t) - song.x(first * song.bar)) * px;
      for (const y0 of [T, B]) for (let i = 0; i < 5; i++) fixed += `<path d="M${g * 0.6} ${y0 + i * g}H${opts.fit ? X(last * song.bar) - g * 0.6 : W}" class="ln" stroke-width="${Math.max(1, g * 0.09)}"/>`;
      const clef = `<path d="M${g * 0.6} ${T}V${B + 4 * g}" class="ln" stroke-width="${g * 0.3}"/><g class="gl"><path d="${GLYPHS.gClef}" transform="translate(${g * 1.2} ${T + 3 * g}) scale(${k})"/><path d="${GLYPHS.fClef}" transform="translate(${g * 1.2} ${B + g}) scale(${k})"/>${r ? '' : [T, B].map((y) => `<path d="${GLYPHS['t' + song.bar]}" transform="translate(${g * 4.9} ${y + g}) scale(${k})"/><path d="${GLYPHS.t4}" transform="translate(${g * 4.9} ${y + 3 * g}) scale(${k})"/>`).join('')}</g>`;
      fixed += opts.fit ? clef : '';
      this.clef = clef;
      for (let b = first; b < last; b++) {
        this.barBox[b] = { x: X(b * song.bar) - g * 0.9, w: X((b + 1) * song.bar) - X(b * song.bar), y: T - 1.6 * g, h: (4 + mid + 4 + 3.2) * g };
        const x = X((b + 1) * song.bar) - g * 0.9;
        moving += `<path d="M${x} ${T}V${B + 4 * g}" class="ln" stroke-width="${Math.max(1, g * 0.12)}"/>`;
        if (!opts.fit || opts.numbers) moving += `<text x="${X(b * song.bar)}" y="${T - g * (up - 1.25)}" class="bn" font-size="${Math.max(12, g * 0.72)}">${b + 1}</text>`;
      }
      const ns = song.notes.filter((n) => n.t >= first * song.bar && n.t < last * song.bar);
      const beams = new Map();
      for (const h of ['R', 'L']) {
        const hs = ns.filter((n) => n.hand === h);
        hs.forEach((n, i) => { const m = hs[i + 1]; if (n.d === 0.5 && n.t % 1 === 0 && m && m.d === 0.5 && m.t === n.t + 0.5) { beams.set(n, m); beams.set(m, null); } });
      }
      for (const n of ns) {
        const y = (n.hand === 'R' ? yT : yB)(dia(n.p)), x = X(n.t), y0 = n.hand === 'R' ? T : B;
        const id = song.notes.indexOf(n);
        const shape = n.d >= 4 ? 'whole' : n.d >= 2 ? 'half' : 'black';
        const w = GLYPHS[shape + 'Box'][2] * k;
        let s = '';
        for (let ly = y0 + 5 * g; ly <= y + 1; ly += g) s += `<path d="M${x - g * 0.45} ${ly}h${w + g * 0.9}" class="ln" stroke-width="${g * 0.13}"/>`;
        for (let ly = y0 - g; ly >= y - 1; ly -= g) s += `<path d="M${x - g * 0.45} ${ly}h${w + g * 0.9}" class="ln" stroke-width="${g * 0.13}"/>`;
        if (sharp(n.p)) s += `<path d="${GLYPHS.sharp}" transform="translate(${x - g * 1.25} ${y}) scale(${k})"/>`;
        s += `<path d="${GLYPHS[shape]}" transform="translate(${x} ${y}) scale(${k})"/>`;
        if (n.d === 3 || n.d === 1.5) s += `<circle cx="${x + w + g * 0.55}" cy="${y - (((dia(n.p) - (n.hand === 'R' ? 30 : 18)) % 2 === 0) ? g / 2 : 0)}" r="${g * 0.2}"/>`;
        if (n.d < 4) {
          const chord = ns.filter((m) => m.t === n.t && m.hand === n.hand);
          const pair = beams.get(n);
          const lead = pair ?? (beams.has(n) ? hsPrev(ns, n) : null);
          const upS = (y + (lead ? (n.hand === 'R' ? yT : yB)(dia(lead.p)) : y)) / 2 > y0 + 2 * g;
          const sx = upS ? x + w - g * 0.06 : x + g * 0.06;
          let end = upS ? y - 3.5 * g : y + 3.5 * g;
          if (lead) { const ly = (n.hand === 'R' ? yT : yB)(dia(lead.p)); end = upS ? Math.min(y, ly) - 3.3 * g : Math.max(y, ly) + 3.3 * g; }
          if (chord.length === 1 || n === chord[upS ? 0 : chord.length - 1]) s += `<path d="M${sx} ${y}V${end}" class="st" stroke-width="${g * 0.13}"/>`;
          if (n.d === 0.5 && !beams.has(n)) s += `<path d="${GLYPHS[upS ? 'flagUp' : 'flagDown']}" transform="translate(${sx} ${end}) scale(${k})"/>`;
          if (pair) s += `<path d="M${sx} ${end}H${sx + X(pair.t) - x}" class="st" stroke-width="${g * 0.5}"/>`;
        }
        moving += `<g class="n" data-i="${id}" data-x="${x + w / 2}" data-y="${y}">${s}</g>`;
      }
    }
    const mx = this.x0, mask = opts.fit ? '' : `<rect x="0" y="0" width="${head}" height="${H}" class="paper"/>`;
    const lines = fixed;
    this.el.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="${song.title}的五線譜">${lines}<g class="mv"><g class="s-under"></g>${moving}<g class="s-over"></g></g>${mask}${opts.fit ? '' : lines.replace(/H[\d.]+/g, `H${head}`) + this.clef}${opts.fit ? '' : `<path d="M${mx + g * 0.6} ${this.T - 2.2 * g}V${this.B + 6 * g}" class="cur" stroke-width="${Math.max(3, g * 0.24)}"/>`}</svg>`;
    this.mv = this.el.querySelector('.mv');
    this.paint();
  }
  /** beat: where the play line is; cur: note indexes being waited for; done: beat before which notes are played */
  set(o) { Object.assign(this, o); this.paint(); }
  paint() {
    if (!this.mv) return;
    const { song, g } = this;
    if (!this.opts.fit) this.mv.style.transform = `translateX(${this.x0 - this.song.x(this.beat) * this.px}px)`;
    const cur = new Set((this.cur ?? []).map((n) => song.notes.indexOf(n)));
    let over = '';
    for (const e of this.mv.querySelectorAll('.n')) {
      const n = song.notes[e.dataset.i];
      const off = this.hand !== 'both' && n.hand !== (this.hand === 'right' ? 'R' : 'L');
      e.setAttribute('class', `n${off ? ' off' : cur.has(+e.dataset.i) ? ' cur-n' : n.t < this.done ? ' hit' : ''}`);
      if (cur.has(+e.dataset.i) && !this.opts.fit) over += `<circle cx="${e.dataset.x}" cy="${e.dataset.y}" r="${g * 1.15}" class="ring ${n.hand}"/><text x="${e.dataset.x - g * 1.6}" y="${+e.dataset.y + g * 0.32}" text-anchor="end" class="nm" font-size="${Math.max(14, g * 0.95)}">${nameOf(n.p)}</text>`;
    }
    this.mv.querySelector('.s-over').innerHTML = over;
    let under = '';
    const box = (b, c) => { const r = this.barBox[b]; if (r) under += `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" class="${c}"/>`; };
    if (this.loop) for (let b = this.loop[0]; b <= this.loop[1]; b++) box(b, 'lp');
    (this.weak ?? []).forEach((b) => box(b, 'wk'));
    this.mv.querySelector('.s-under').innerHTML = under;
  }
  barAt(clientX, clientY) {
    const r = this.el.getBoundingClientRect(), y = clientY - r.top;
    const x = clientX - r.left - (this.opts.fit ? 0 : this.x0 - this.song.x(this.beat) * this.px);
    const i = this.barBox.findIndex((b) => x >= b.x && x < b.x + b.w && (!this.opts.fit || (y >= b.y - this.g && y < b.y + b.h + this.g)));
    return i < 0 ? null : i;
  }
}
const hsPrev = (ns, n) => ns.find((m) => m.hand === n.hand && m.t === n.t - 0.5) ?? null;

// 88 keys. Position in white-key units
const WHITE = [], KEYPOS = {};
for (let p = 21; p <= 108; p++) { if (!sharp(p)) { KEYPOS[p] = WHITE.length; WHITE.push(p); } else KEYPOS[p] = WHITE.length - 0.32; }

class Keys {
  constructor(el) {
    this.el = el;
    el.classList.add('keys');
    el.innerHTML = `<svg viewBox="0 0 ${WHITE.length} 6" preserveAspectRatio="none" aria-hidden="true">${WHITE.map((p, i) => `<rect data-p="${p}" x="${i}" y="0" width="1" height="6" class="w"/>`).join('')}${Object.keys(KEYPOS).filter((p) => sharp(+p)).map((p) => `<rect data-p="${p}" x="${KEYPOS[p]}" y="0" width=".64" height="3.700" class="b"/>`).join('')}</svg>${[2, 3, 4, 5, 6].map((o) => `<span style="left:${((KEYPOS[(o + 1) * 12] + 0.5) / WHITE.length) * 100}%">C${o}</span>`).join('')}`;
  }
  light(notes) { for (const r of this.el.querySelectorAll('rect')) { const n = notes?.find((m) => m.p === +r.dataset.p); r.setAttribute('class', `${sharp(+r.dataset.p) ? 'b' : 'w'}${n ? ' on ' + n.hand : ''}`); } }
}

class Falls {
  constructor(el, song) { this.el = el; this.song = song; el.classList.add('falls'); this.hand = 'both'; this.beat = 0; this.build(); }
  setSong(s) { this.song = s; this.build(); }
  build() {
    const N = WHITE.length, V = 5; // beats visible
    this.el.innerHTML = `<div class="fl">${this.song.notes.map((n) => `<i class="${n.hand}" style="left:${((KEYPOS[n.p] + (sharp(n.p) ? 0 : 0.08)) / N) * 100}%;width:${((sharp(n.p) ? 0.64 : 0.84) / N) * 100}%;bottom:${(n.t / V) * 100}%;height:calc(${(n.d / V) * 100}% - 5px)"></i>`).join('')}</div>`;
  }
  set({ beat, hand }) {
    this.beat = beat; this.hand = hand ?? this.hand;
    const f = this.el.firstChild;
    f.style.transform = `translateY(${(beat / 5) * 100}%)`;
    [...f.children].forEach((e) => e.classList.toggle('off', this.hand !== 'both' && !e.classList.contains(this.hand === 'right' ? 'R' : 'L')));
  }
}

/** The stage every direction shares: score, falling notes when there is height to spare, thin key strip */
class Stage {
  constructor(el, song) {
    el.classList.add('stage');
    el.innerHTML = '<div class="s-staff"></div><div class="s-falls"></div><div class="s-keys"></div>';
    this.el = el;
    this.staff = new Staff(el.children[0], song);
    this.falls = new Falls(el.children[1], song);
    this.keys = new Keys(el.children[2]);
  }
  setSong(s) { this.staff.setSong(s); this.falls.setSong(s); }
  show(run) {
    const st = run.steps[Math.min(run.i, run.steps.length - 1)];
    const over = run.i >= run.steps.length;
    const beat = over ? run.song.beats : st.t;
    this.staff.set({ hand: run.hand, beat, done: beat, cur: over ? [] : st.notes, loop: run.loop });
    this.falls.set({ beat, hand: run.hand });
    this.keys.light(over ? [] : st.notes);
  }
}

/** A practice run that plays itself, one correct step at a time, so the whole flow can be watched */
class Run {
  constructor(on) { Object.assign(this, { on, song: SONGS[0], hand: 'both', mode: 'learn', rate: 1, i: 0, running: false, loop: null }); this.steps = stepsOf(this.song, this.hand); }
  reset(o = {}) { clearTimeout(this.tm); Object.assign(this, o); this.steps = stepsOf(this.song, this.hand); this.i = this.loop ? this.first() : 0; this.running = false; this.on(this); }
  first() { return Math.max(0, this.steps.findIndex((s) => s.t >= this.loop[0] * this.song.bar)); }
  go() { if (this.i >= this.steps.length) this.i = this.loop ? this.first() : 0; this.running = true; this.on(this); this.tick(); }
  stop() { this.running = false; clearTimeout(this.tm); this.on(this); }
  toggle() { this.running ? this.stop() : this.go(); }
  tick() {
    clearTimeout(this.tm);
    if (!this.running || window.STILL) return;
    const s = this.steps[this.i], n = this.steps[this.i + 1];
    const beats = (n ? n.t : this.song.beats) - s.t;
    this.tm = setTimeout(() => {
      this.i++;
      if (this.loop && (this.i >= this.steps.length || this.steps[this.i].t >= (this.loop[1] + 1) * this.song.bar)) this.i = this.first();
      if (this.i >= this.steps.length) { this.running = false; this.on(this); this.onEnd?.(this); return; }
      this.on(this); this.tick();
    }, Math.max(140, (beats * 60000) / this.song.bpm / this.rate / 1.4));
  }
  get frac() { return Math.min(1, this.i / this.steps.length); }
  get bar() { return Math.min(this.song.bars, Math.floor((this.steps[Math.min(this.i, this.steps.length - 1)].t) / this.song.bar) + 1); }
}

// ---------- device: what this tablet can do ----------
const DEVICES = {
  ipad: { label: 'iPad', input: 'mic', status: '用麥克風聽，開始彈才打開', test: false, why: 'iPad 的瀏覽器不能接 MIDI，用麥克風聽。麥克風抓不準早晚，所以這裡只有「學」。' },
  android: { label: 'Android 平板', input: 'keys', status: '已接上電子琴', test: true, why: '' },
};
const RATES = [0.5, 0.6, 0.75, 0.9, 1];
const pct = (r) => `${Math.round(r * 100)}%`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** Redraw only on change, so a button never disappears under a finger mid-tap */
const html = (el, s) => { if (el._h !== s) { el._h = s; el.innerHTML = s; } };
/** Playing, pausing, settings and the result count as one step for the back button */
const go = (s, push) => { if (location.hash === '#' + s) return false; if (push) location.hash = s; else location.replace('#' + s); return true; };
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/** Click delegation: data-do="name:arg" */
function actions(map) {
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-do]');
    if (!el || el.disabled) return;
    const [n, ...a] = el.dataset.do.split(':');
    map[n]?.(a.join(':'), el, e);
  });
}

/** Settings content shared by the directions; each decides where and how it appears */
const SETTINGS = {
  show: { label: '畫面', rows: [['seg', '譜的樣子', ['五線譜', '瀑布', '兩個都要'], 0], ['seg', '音名', ['不顯示', 'C D E', 'Do Re Mi'], 1], ['sw', '指法 1–5', '在音符旁邊標手指', false], ['sw', '簡潔特效', '平板跑起來會頓時打開', false]] },
  sound: { label: '聲音', rows: [['sw', '節拍器', '', true], ['sw', '開始前數四拍', '', true], ['range', '音量', '', 80], ['seg', '伴奏', ['不播', '另一隻手', '整首'], 0]] },
  how: { label: '練法', rows: [['sw', '自動加速', '循環時每對一輪快一點', false], ['seg', '判定（考的時候）', ['寬鬆', '標準', '嚴格'], 1], ['step', '移調', '', 0]] },
  input: { label: '琴與麥克風', rows: [['info'], ['btn', '延遲校準', '換了喇叭或耳機再做一次', '重新校準']] },
};
const PREFS = {};
function settingRows(group, dev) {
  return SETTINGS[group].rows.map((r, i) => {
    const key = `${group}.${i}`, v = PREFS[key] ?? r[3];
    const lab = `<span class="r-l"><b>${r[1] ?? ''}</b>${typeof r[2] === 'string' && r[2] ? `<small>${r[2]}</small>` : ''}</span>`;
    if (r[0] === 'seg') return `<div class="row">${lab}<span class="seg">${r[2].map((o, j) => `<button data-do="pref:${key}:${j}" aria-pressed="${v === j}">${o}</button>`).join('')}</span></div>`;
    if (r[0] === 'sw') return `<div class="row">${lab}<button class="sw" role="switch" aria-checked="${!!v}" aria-label="${r[1]}" data-do="pref:${key}:toggle"><i></i></button></div>`;
    if (r[0] === 'range') return `<div class="row">${lab}<input type="range" aria-label="${r[1]}" value="${v}" data-key="${key}"></div>`;
    if (r[0] === 'step') return `<div class="row">${lab}<span class="stepper"><button data-do="pref:${key}:-" aria-label="降半音">−</button><b>${v}</b><button data-do="pref:${key}:+" aria-label="升半音">+</button></span></div>`;
    if (r[0] === 'btn') return `<div class="row">${lab}<button class="btn">${r[3]}</button></div>`;
    return `<div class="row dev">${icon(DEVICES[dev].input === 'mic' ? 'mic' : 'keys', 26)}<span class="r-l"><b>${DEVICES[dev].status}</b><small>${DEVICES[dev].why || '學和考都能用。藍牙或 USB 都可以。'}</small></span></div>`;
  }).join('');
}
function setPref(arg) {
  const [key, v] = arg.split(':');
  const [g, i] = key.split('.');
  const cur = PREFS[key] ?? SETTINGS[g].rows[i][3];
  PREFS[key] = v === 'toggle' ? !cur : v === '-' ? cur - 1 : v === '+' ? cur + 1 : Number(v);
}
document.addEventListener('input', (e) => { if (e.target.dataset?.key) PREFS[e.target.dataset.key] = Number(e.target.value); });

const BRAND = '<svg width="34" height="34" viewBox="0 0 64 64" role="img" aria-label="Arpeglow"><defs><linearGradient id="bg1" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#241848"/><stop offset="1" stop-color="#0c1024"/></linearGradient></defs><rect width="64" height="64" rx="14" fill="url(#bg1)"/><path d="M6 54C20 46 36 36 58 16" fill="none" stroke="#e4d8ff" stroke-width="1.150" stroke-dasharray="2.200 2.500" opacity=".75"/>' + [[14, 50, '#2ee4ff'], [27, 39, '#6d92ff'], [40, 28, '#b06cff'], [53, 17.5, '#ff5d86']].map(([x, y, c]) => `<g transform="translate(${x} ${y})"><ellipse rx="4.500" ry="3.350" transform="rotate(-28)" fill="${c}"/><path d="M3.100 .6V-11.400M3.100-11.200C7.600-9.600 9.200-6.200 6.200-4.400" fill="none" stroke="${c}" stroke-width="1.500" stroke-linecap="round"/></g>`).join('') + '</svg>';

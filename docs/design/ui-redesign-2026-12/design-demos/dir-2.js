/* Direction 2, the score is the page. Engraving first, then the pencil, then one renderer per kind of document, then the screens. */
(() => {
  const { S, SONGS, SHAPES, OPEN, POS, NAV, LABEL, RESULT } = AG;
  const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)];
  const R = (n) => Math.round(n * 100) / 100;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const phone = () => innerWidth <= 760;

  /* Bravura outlines, 1 unit = 1 staff space, y down */
  const G = {
    gClef: 'M1.503 -1.661C1.497 -1.708 1.503 -1.711 1.528 -1.736C1.961 -2.139 2.289 -2.647 2.289 -3.261C2.289 -3.608 2.192 -3.953 2.028 -4.192C1.967 -4.281 1.864 -4.392 1.819 -4.392C1.764 -4.392 1.639 -4.289 1.561 -4.2C1.264 -3.872 1.167 -3.372 1.167 -2.956C1.167 -2.725 1.197 -2.464 1.225 -2.3C1.233 -2.253 1.236 -2.244 1.189 -2.203C0.611 -1.728 0 -1.156 0 -0.347C0 0.347 0.475 1.008 1.456 1.008C1.547 1.008 1.653 1 1.733 0.983C1.775 0.975 1.783 0.972 1.792 1.019C1.839 1.289 1.9 1.636 1.9 1.825C1.9 2.417 1.5 2.489 1.264 2.489C1.047 2.489 0.944 2.425 0.944 2.372C0.944 2.344 0.981 2.333 1.072 2.303C1.197 2.267 1.339 2.161 1.339 1.928C1.339 1.708 1.2 1.519 0.956 1.519C0.689 1.519 0.528 1.733 0.528 1.981C0.528 2.239 0.683 2.633 1.289 2.633C1.556 2.633 2.075 2.511 2.075 1.833C2.075 1.603 2.003 1.225 1.961 0.975C1.953 0.928 1.956 0.933 2.011 0.908C2.417 0.747 2.683 0.408 2.683 -0.044C2.683 -0.556 2.308 -1.008 1.719 -1.008C1.617 -1.008 1.617 -1.008 1.603 -1.081ZM1.881 -3.772C2.011 -3.772 2.119 -3.664 2.119 -3.444C2.119 -3 1.739 -2.639 1.425 -2.364C1.397 -2.339 1.381 -2.344 1.372 -2.397C1.356 -2.5 1.347 -2.636 1.347 -2.764C1.347 -3.389 1.636 -3.772 1.881 -3.772ZM1.444 -1.047C1.456 -0.972 1.456 -0.975 1.383 -0.953C1.033 -0.833 0.803 -0.517 0.803 -0.175C0.803 0.183 0.992 0.439 1.264 0.533C1.297 0.544 1.344 0.556 1.372 0.556C1.403 0.556 1.419 0.536 1.419 0.511C1.419 0.483 1.389 0.472 1.361 0.461C1.192 0.389 1.072 0.217 1.072 0.033C1.072 -0.197 1.228 -0.367 1.472 -0.436C1.536 -0.453 1.544 -0.447 1.553 -0.403L1.753 0.789C1.761 0.833 1.756 0.833 1.697 0.844C1.633 0.856 1.553 0.864 1.472 0.864C0.772 0.864 0.319 0.475 0.319 -0.081C0.319 -0.317 0.361 -0.633 0.692 -1.008C0.933 -1.275 1.117 -1.425 1.303 -1.575C1.344 -1.608 1.353 -1.603 1.361 -1.561ZM1.719 -0.411C1.711 -0.461 1.717 -0.472 1.764 -0.467C2.089 -0.439 2.356 -0.167 2.356 0.183C2.356 0.436 2.203 0.639 1.981 0.753C1.933 0.775 1.925 0.775 1.917 0.728Z',
    fClef: 'M1.008 -1.047C0.311 -1.047 0 -0.539 0 -0.156C0 0.164 0.167 0.439 0.492 0.439C0.744 0.439 0.917 0.264 0.917 0.017C0.917 -0.239 0.728 -0.4 0.533 -0.4C0.425 -0.4 0.383 -0.372 0.333 -0.372C0.281 -0.372 0.267 -0.403 0.267 -0.444C0.267 -0.603 0.508 -0.897 0.917 -0.897C1.339 -0.897 1.525 -0.481 1.525 0.147C1.525 1.264 0.972 1.889 0.039 2.419C0.003 2.439 -0.019 2.461 -0.019 2.492C-0.019 2.517 -0.003 2.539 0.033 2.539C0.053 2.539 0.075 2.533 0.1 2.519C1.083 2.039 2.125 1.328 2.125 0.111C2.125 -0.583 1.7 -1.047 1.008 -1.047ZM2.517 -0.719C2.392 -0.719 2.297 -0.625 2.297 -0.5C2.297 -0.375 2.392 -0.281 2.517 -0.281C2.639 -0.281 2.736 -0.375 2.736 -0.5C2.736 -0.625 2.639 -0.719 2.517 -0.719ZM2.519 0.283C2.397 0.283 2.303 0.375 2.303 0.5C2.303 0.625 2.397 0.717 2.519 0.717C2.644 0.717 2.736 0.625 2.736 0.5C2.736 0.375 2.644 0.283 2.519 0.283Z',
    timeSig4: 'M1.447 0.297L1.447 -0.561C1.447 -0.592 1.444 -0.628 1.4 -0.628C1.364 -0.628 1.344 -0.619 1.319 -0.592L0.939 -0.133C0.925 -0.111 0.903 -0.089 0.903 -0.039L0.903 0.297L0.364 0.297C0.683 0.025 1.325 -0.883 1.336 -0.933L1.339 -0.944C1.339 -0.981 1.311 -1.003 1.281 -1.003C1.244 -1.003 1.081 -0.997 1.008 -0.997C0.936 -0.997 0.756 -1.003 0.725 -1.003C0.689 -1.003 0.633 -0.992 0.633 -0.928C0.633 -0.433 0.239 0.125 0.119 0.292L0.097 0.325C0.097 0.325 0.097 0.328 0.097 0.328L0.092 0.333C0.083 0.353 0.081 0.367 0.081 0.381C0.081 0.419 0.111 0.447 0.161 0.447L0.903 0.447L0.903 0.7C0.903 0.808 0.817 0.839 0.744 0.839C0.681 0.839 0.653 0.875 0.653 0.917C0.653 0.956 0.667 1 0.728 1L1.581 1C1.619 1 1.661 0.972 1.661 0.917C1.661 0.861 1.611 0.836 1.572 0.836C1.533 0.836 1.447 0.811 1.447 0.683L1.447 0.447L1.739 0.447C1.781 0.447 1.8 0.419 1.8 0.372C1.8 0.325 1.783 0.297 1.739 0.297Z',
    noteheadWhole: 'M0.864 -0.5C0.333 -0.5 0 -0.281 0 -0.008C0 0.261 0.228 0.5 0.825 0.5C1.481 0.5 1.689 0.272 1.689 -0.008C1.689 -0.292 1.236 -0.5 0.864 -0.5ZM0.444 -0.253C0.489 -0.392 0.636 -0.411 0.761 -0.411C1.036 -0.411 1.256 -0.117 1.256 0.125C1.256 0.247 1.203 0.361 1.072 0.392C1.033 0.403 0.989 0.408 0.947 0.408C0.803 0.408 0.656 0.311 0.572 0.2C0.492 0.108 0.433 -0.028 0.433 -0.156C0.433 -0.189 0.436 -0.219 0.444 -0.253Z',
    noteheadHalf: 'M0.389 0.5C1.047 0.5 1.181 -0.036 1.181 -0.167C1.181 -0.372 1.017 -0.5 0.783 -0.5C0.189 -0.5 0 -0.039 0 0.167C0 0.381 0.167 0.5 0.389 0.5ZM0.3 0.347C0.217 0.347 0.167 0.303 0.139 0.256C0.128 0.233 0.117 0.203 0.117 0.175C0.117 -0.019 0.697 -0.336 0.883 -0.336C0.961 -0.336 1.003 -0.3 1.033 -0.253C1.044 -0.228 1.056 -0.203 1.056 -0.175C1.056 -0.003 0.492 0.347 0.3 0.347Z',
    noteheadBlack: 'M0.389 0.5C0.744 0.5 1.181 0.172 1.181 -0.167C1.181 -0.372 1.019 -0.5 0.792 -0.5C0.353 -0.5 0 -0.175 0 0.167C0 0.375 0.172 0.5 0.389 0.5Z',
    flag8thUp: 'M0.953 3.161C0.953 3.161 1.056 2.781 1.056 2.467C1.056 1.967 0.847 1.497 0.597 1.097C0.392 0.781 0.225 0.436 0.161 0.053C0.147 -0.011 0.117 -0.036 0.075 -0.036C0.033 -0.036 0 -0.025 0 0.025L0 0.981C0.264 1.028 0.644 1.572 0.789 1.911C0.847 2.047 0.883 2.275 0.883 2.511C0.883 2.692 0.856 2.881 0.789 3.061C0.781 3.083 0.775 3.103 0.775 3.119C0.775 3.183 0.817 3.219 0.839 3.236C0.864 3.253 0.933 3.228 0.953 3.161Z',
    stringsDownBow: 'M0.103 -1.272C0.047 -1.272 0 -1.225 0 -1.167L0 -0.047C0 -0.019 0.025 -0 0.047 -0L0.103 -0C0.128 -0 0.153 -0.019 0.153 -0.047L0.153 -0.703C0.153 -0.747 0.389 -0.772 0.625 -0.772C0.861 -0.772 1.097 -0.747 1.097 -0.703L1.097 -0.047C1.097 -0.019 1.119 -0 1.147 -0L1.2 -0C1.225 -0 1.247 -0.019 1.247 -0.047L1.247 -1.167C1.247 -1.225 1.2 -1.272 1.144 -1.272Z',
    stringsUpBow: 'M0.503 -0.003C0.536 -0.003 0.564 -0.028 0.572 -0.061L0.997 -1.897L0.997 -1.911C0.997 -1.944 0.975 -1.972 0.939 -1.981L0.925 -1.981C0.892 -1.981 0.864 -1.961 0.856 -1.928L0.5 -0.389L0.147 -1.928C0.136 -1.961 0.108 -1.981 0.075 -1.981L0.061 -1.981C0.028 -1.972 0.003 -1.944 0.003 -1.917C0.003 -1.908 0.003 -1.903 0.008 -1.897L0.428 -0.061C0.436 -0.028 0.464 -0.003 0.503 -0.003Z',
    tab: 'M1.547 -2.844L1.547 -3.056L0.072 -3.056L0.072 -2.844L0.692 -2.844L0.692 -1.172L0.933 -1.172L0.933 -2.844ZM1.633 0.911L0.972 -0.967L0.661 -0.967L-0.011 0.911L0.244 0.911L0.444 0.347L1.167 0.347L1.364 0.911ZM1.103 0.144L0.503 0.144L0.811 -0.711ZM1.511 2.453C1.511 2.228 1.408 2.089 1.167 1.997C1.339 1.917 1.428 1.775 1.428 1.589C1.428 1.311 1.228 1.108 0.872 1.108L0.108 1.108L0.108 2.992L0.956 2.992C1.297 2.992 1.511 2.764 1.511 2.453ZM1.189 1.619C1.189 1.811 1.081 1.919 0.811 1.919L0.347 1.919L0.347 1.319L0.811 1.319C1.081 1.319 1.189 1.428 1.189 1.619ZM1.272 2.456C1.272 2.636 1.161 2.781 0.936 2.781L0.347 2.781L0.347 2.133L0.936 2.133C1.161 2.133 1.272 2.272 1.272 2.456Z',
  };
  const gl = (n, x, y, s, c = 'gl') => `<path class="${c}" transform="translate(${R(x)} ${R(y)}) scale(${R(s)})" d="${G[n]}"/>`;
  const line = (x1, y1, x2, y2, w, c = 'st') => `<line class="${c}" x1="${R(x1)}" y1="${R(y1)}" x2="${R(x2)}" y2="${R(y2)}" stroke-width="${R(w)}"/>`;
  const svg = (w, h, body, c = '', label = '') => `<svg class="${c}" width="${R(w)}" height="${R(h)}" viewBox="0 0 ${R(w)} ${R(h)}" ${label ? `role="img" aria-label="${label}"` : ''}>${body}</svg>`;
  const staff = (x, y, w, s, n = 5, gap = s) => Array.from({ length: n }, (_, i) => line(x, y + i * gap, x + w, y + i * gap, Math.max(1, s * 0.11))).join('');
  // two outer curves of the brace, x = right edge
  const brace = (x, y1, y2, s) => { const m = (y1 + y2) / 2, h = (y2 - y1) / 2, w = s * 1.15, half = (d) => `M${R(x)} ${R(m + d * h)}C${R(x - w * 1.5)} ${R(m + d * h * 0.72)} ${R(x + w * 0.35)} ${R(m + d * h * 0.3)} ${R(x - w)} ${R(m)}C${R(x + w * 0.02)} ${R(m + d * h * 0.36)} ${R(x - w * 0.85)} ${R(m + d * h * 0.7)} ${R(x)} ${R(m + d * h)}Z`; return `<path class="gl" d="${half(-1)}${half(1)}"/>`; };
  const finalBar = (x, y1, y2, s) => line(x - s * 0.95, y1, x - s * 0.95, y2, s * 0.16, 'bl') + `<rect class="blf" x="${R(x - s * 0.5)}" y="${R(y1)}" width="${R(s * 0.5)}" height="${R(y2 - y1)}"/>`;
  const DIA = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
  const dia = (p) => Math.floor(p / 12) * 7 + DIA[p % 12]; // these songs only use white keys
  const barOf = (b) => Math.floor(b / 4 + 1e-6);

  /* ---------- pencil: a line with pressure, never the same twice ---------- */
  const rng = (n) => () => ((n = (n * 16807 + 11) % 2147483647) / 2147483647);
  let uid = 0;
  function brush(pts, w, seed, draw = true) {
    const r = rng(seed * 7919 + 13), p1 = r() * 6, p2 = r() * 6, L = [], Q = [], n = pts.length;
    pts.forEach(([x, y], i) => {
      const [ax, ay] = pts[Math.max(0, i - 1)], [bx, by] = pts[Math.min(n - 1, i + 1)], d = Math.hypot(bx - ax, by - ay) || 1, t = i / (n - 1);
      const press = w * 1.35 * (0.62 + 0.3 * Math.sin(t * 7 + p1) + 0.12 * Math.sin(t * 23 + p2)) * Math.min(1, 0.3 + t * 9, 0.18 + (1 - t) * 7) / 2 + 0.35;
      const nx = (-(by - ay) / d) * press, ny = ((bx - ax) / d) * press; L.push([x + nx, y + ny]); Q.unshift([x - nx, y - ny]);
    });
    const d = 'M' + [...L, ...Q].map(([x, y]) => `${R(x)} ${R(y)}`).join('L') + 'Z', id = 'pm' + ++uid, c = 'M' + pts.map(([x, y]) => `${R(x)} ${R(y)}`).join('L');
    return draw ? `<mask id="${id}" maskUnits="userSpaceOnUse" x="-2000" y="-2000" width="6000" height="6000"><path class="rv" d="${c}" pathLength="1" fill="none" stroke="#fff" stroke-width="${w * 4 + 4}" stroke-dasharray="1.02 1"/></mask><g mask="url(#${id})"><path class="pc" d="${d}"/></g>` : `<path class="pc" d="${d}"/>`;
  }
  // a loop around something: starts top left, overshoots its own start
  function loop(cx, cy, rx, ry, seed, w = 3.4) {
    const r = rng(seed * 104729 + 5), a = r() * 6, b = r() * 6, k = 0.045 + r() * 0.03, from = -2.5 - r() * 0.5, turn = 6.283 * (1.07 + r() * 0.07), tilt = (r() - 0.5) * 0.1, P = [];
    for (let i = 0; i <= 64; i++) { const t = i / 64, th = from + t * turn, f = 0.95 + 0.11 * t + k * Math.sin(th * 2 + a) + k * 0.6 * Math.sin(th * 3 + b), x = Math.cos(th) * rx * f, y = Math.sin(th) * ry * f; P.push([cx + x * Math.cos(tilt) - y * Math.sin(tilt), cy + x * Math.sin(tilt) + y * Math.cos(tilt)]); }
    return brush(P, w, seed);
  }
  function stroke(x1, y1, x2, y2, seed, w = 3, bow = 4) {
    const r = rng(seed * 31 + 3), a = r() * 6, P = []; for (let i = 0; i <= 26; i++) { const t = i / 26; P.push([x1 + (x2 - x1) * t + Math.sin(t * 9 + a) * bow * 0.12, y1 + (y2 - y1) * t + Math.sin(t * 3.14) * bow + Math.sin(t * 11 + a) * bow * 0.2]); }
    return brush(P, w, seed);
  }
  const tick = (x, y, z, seed = 3) => { const P = []; for (let i = 0; i <= 8; i++) P.push([x + z * 0.3 * (i / 8), y + z * 0.55 * (i / 8)]); for (let i = 1; i <= 14; i++) P.push([x + z * 0.3 + z * 0.75 * (i / 14), y + z * 0.55 - z * 1.05 * (i / 14) ** 0.85]); return brush(P, 3.4, seed); };
  const write = (t, x, y, z, c, anchor = 'middle') => `<text class="pt ${c}" x="${R(x)}" y="${R(y)}" font-size="${z}" text-anchor="${anchor}">${t}</text>`;
  const redraw = (g) => { if (!still) $$('.rv', g).forEach((p) => p.animate([{ strokeDashoffset: 1.02 }, { strokeDashoffset: 0 }], { duration: 300, easing: 'ease-out' })); };

  /* ---------- simulated marks, they add up to AG.RESULT ---------- */
  const TABRES = { ok: 26, early: 1, late: 3, advice: '第 8 小節的附點還不穩，放慢彈這一小節。', focusBeat: 28 };
  const res = () => (S.song === 'ode' && S.instrument !== 'piano' ? TABRES : RESULT[S.instrument]);
  const MARKS = {
    piano: { late: [8, 24, 29.5, 30], early: [5, 10, 22] }, tab: { late: [8, 29.5, 30], early: [10] },
    guitar: { late: [20, 30, 38, 52], early: [12] }, ukulele: { late: [28, 36], early: [12, 44] },
  };

  /* ---------- horizontal layout shared by every notated page ---------- */
  // bars 4 and 8 hold a dotted quarter, an eighth and a half: widen the eighth the way an engraver does
  const warp = (bar, f) => (bar % 4 !== 3 ? f : f < 0.375 ? f * (0.36 / 0.375) : f < 0.5 ? 0.36 + (f - 0.375) * (0.22 / 0.125) : 0.58 + (f - 0.5) * (0.42 / 0.5));
  function systems(total, per, x0, w, head, headFirst, pad) {
    const out = [];
    for (let b = 0; b < total; b += per) {
      const n = Math.min(per, total - b), l = x0 + (b ? head : headFirst), bw = (x0 + w - l) / per;
      out.push({ i: out.length, b0: b, n, l, bw, r: l + bw * n, X: (beat) => { const q = beat / 4 - b, k = Math.min(n - 1, Math.floor(q + 1e-9)); return l + k * bw + pad + warp(b + k, q - k) * (bw - pad); } });
    }
    return out;
  }
  const bars = (sy, y, h, from) => (from ? Array.from({ length: sy.n }, (_, k) => `<g data-from="${(sy.b0 + k) * 4}" role="button" tabindex="0" aria-label="從第 ${sy.b0 + k + 1} 小節開始"><rect class="hit" x="${R(sy.l + k * sy.bw)}" y="${R(y)}" width="${R(sy.bw)}" height="${R(h)}"/></g>`).join('') : '');

  function noteSvg(e, x, y0, s, cls, fy, id, fdx = 0) { // y0 = bottom staff line, fy = finger baseline or null
    const pos = dia(e.pitch) - (cls === 'L' ? dia(43) : dia(64)) + (e.up8 ? 7 : 0), y = y0 - (pos * s) / 2, whole = e.beats === 4, hw = whole ? 1.69 : 1.18;
    let o = ''; for (let l = -2; l >= pos; l -= 2) o += line(x - s * 0.45, y0 - (l * s) / 2, x + s * (hw + 0.45), y0 - (l * s) / 2, s * 0.16);
    if (!whole) {
      const up = e.stem !== undefined ? e.stem : pos < 4, sx = up ? x + s * 1.12 : x + s * 0.06, tip = up ? y - s * 3.5 : y + s * 3.5;
      if (!e.noStem) o += line(sx, y + (up ? -0.17 : 0.17) * s, sx, tip, s * 0.13);
      if (e.beats === 0.5) o += `<path transform="translate(${R(sx - s * 0.06)} ${R(tip)}) scale(${R(s)} ${R(up ? s : -s)})" d="${G.flag8thUp}"/>`;
    }
    if (e.beats === 1.5) o += `<circle class="dot" cx="${R(x + s * 1.75)}" cy="${R(y - (pos % 2 === 0 ? s / 2 : 0))}" r="${R(s * 0.21)}"/>`;
    o += `<g class="pop">${gl(whole ? 'noteheadWhole' : e.beats >= 2 ? 'noteheadHalf' : 'noteheadBlack', x, y, s, '')}</g>`;
    if (fy) o += `<circle class="fc" cx="${R(x + (s * hw) / 2 + fdx)}" cy="${R(fy)}" r="${R(s * 1.02)}"/><text class="ft" x="${R(x + (s * hw) / 2 + fdx)}" y="${R(fy + s * 0.56)}" font-size="${R(s * 1.65)}">${e.finger}</text>`;
    return `<g class="nt" data-n="${id}">${o}</g>`;
  }

  /* ---------- document 1: piano grand staff ---------- */
  function pianoScore({ w, s, per, from = false, marks = false, gap = 2.2, hands = S.hands }) {
    const { melody, left } = SONGS.ode, H = 22.2 * s, step = H + gap * s, sys = systems(8, per, s * 1.5, w - s * 1.5, s * 3.6, s * 5.9, s * 1.7);
    const T = 3.9 * s, B = T + 4 * s + 5.6 * s; // top lines of the two staves
    let o = '<g class="under"></g>';
    sys.forEach((y) => {
      const x = s * 1.5; let g = `<rect class="wash" data-w="${y.i}" y="${R(s * 0.6)}" height="${R(H - s * 1.2)}" width="0"/>`;
      g += staff(x, T, y.r - x, s) + staff(x, B, y.r - x, s) + brace(x - s * 0.35, T, B + 4 * s, s) + line(x, T, x, B + 4 * s, s * 0.16, 'bl') + '<!--ph-->';
      g += gl('gClef', x + s * 0.55, T + 3 * s, s) + gl('fClef', x + s * 0.55, B + s, s);
      if (!y.b0) [T, B].forEach((t) => { g += gl('timeSig4', x + s * 3.7, t + s, s) + gl('timeSig4', x + s * 3.7, t + 3 * s, s); });
      for (let k = 0; k < y.n; k++) {
        const r = y.l + (k + 1) * y.bw; g += y.b0 + k === 7 ? finalBar(r, T, B + 4 * s, s) : line(r, T, r, B + 4 * s, s * 0.16, 'bl');
        g += `<text class="bn" x="${R(y.l + k * y.bw - (k ? s * 0.3 : 0))}" y="${R(T - s * 0.75)}">${y.b0 + k + 1}</text>`;
      }
      const inn = (e) => barOf(e.beat) >= y.b0 && barOf(e.beat) < y.b0 + y.n;
      melody.forEach((e, i) => { if (inn(e)) g += noteSvg(e, y.X(e.beat), T + 4 * s, s, 'R', T - 2.35 * s, 'R' + i); });
      left.forEach((e, i) => { if (inn(e)) { const low = i % 2 === 0; g += noteSvg({ ...e, stem: e.beat === 28 }, y.X(e.beat), B + 4 * s, s, 'L', B + (low ? 7.75 : 5.65) * s, 'L' + i, e.beat === 30 ? s * 1.15 : 0); } });
      if (marks) g += `<g class="marks">${pianoMarks(y, s, T, B, inn)}</g>`;
      g = g.replace('<!--ph-->', () => `<g class="ph" data-p="${y.i}" style="visibility:hidden">${line(0, T - s * 0.5, 0, B + 4.6 * s, Math.max(2, s * 0.17), 'ph')}<path class="phc" d="M${R(-s * 0.55)} ${R(T - s * 1.35)}H${R(s * 0.55)}L0 ${R(T - s * 0.35)}Z"/></g>`);
      g += `<g class="nx blue" data-x="${y.i}" style="visibility:hidden">${loop(0, 0, s * 1.75, s * 1.55, 4 + y.i, s * 0.26)}</g><g class="nx blue" data-xl="${y.i}" style="visibility:hidden">${loop(0, 0, s * 1.9, s * 2.5, 9 + y.i, s * 0.26)}</g>`;
      g += bars(y, 0, H, from);
      o += `<g transform="translate(0 ${R(y.i * step)})">${g}</g>`;
    });
    const h = sys.length * step - gap * s;
    return { html: svg(w, h, o), h, H, step, sys, s, T, B, yR: (p) => T + 4 * s - ((dia(p) - dia(64)) * s) / 2, yL: (p) => B + 4 * s - ((dia(p) - dia(43)) * s) / 2 };
  }
  function pianoMarks(y, s, T, B, inn) {
    const by = (b) => SONGS.ode.melody.find((e) => e.beat === b), ny = (e) => T + 4 * s - ((dia(e.pitch) - dia(64)) * s) / 2, z = Math.max(18, s * 1.75); let o = '';
    MARKS.piano.late.map(by).filter(inn).forEach((e) => { o += `<g data-m="${e.beat}">`; const x = y.X(e.beat) + s * 0.6; if (e.beat < 28) o += `<g class="red">${loop(x, ny(e), s * 1.7, s * 1.5, e.beat + 2, s * 0.28)}</g>`; o += write('晚', x + (e.beat === 30 ? s : 0), T + 7.6 * s, z, 'lead') + '</g>'; });
    MARKS.piano.early.map(by).filter(inn).forEach((e) => { o += `<g data-m="${e.beat}">` + write('早', y.X(e.beat) + s * 0.6, T + 7.6 * s, z, 'blue') + '</g>'; });
    if (y.b0 + y.n === 8) o += `<g class="red" data-m="30">${loop((y.X(28) + y.X(30)) / 2 + s * 1.1, T + 2.4 * s, (y.X(30) - y.X(28)) / 2 + s * (phone() ? 2.6 : 3.9), s * 6.9, 41, s * 0.36)}</g>`;
    if (S.screen === 'result') RESULT.piano.sections.forEach((v, i) => { if (i < y.b0 || i >= y.b0 + y.n) return; const x = y.l + (i - y.b0 + 1) * y.bw - s * 0.8; o += v === 1 ? `<g class="lead">${tick(x - s * 2, B + 6.4 * s, s * 1.5, i + 2)}</g>` : write(Math.round(v * 100), x, B + 7.7 * s, z, v < 0.8 ? 'red' : 'lead', 'end'); });
    return o;
  }

  /* ---------- slim keyboard, equal white keys, black keys off centre the way real ones are ---------- */
  function keyboard(w, h, lo, hi, tap) {
    const whites = []; for (let p = lo; p <= hi; p++) if (![1, 3, 6, 8, 10].includes(p % 12)) whites.push(p);
    const kw = w / whites.length, off = { 1: -0.1, 3: 0.1, 6: -0.13, 8: 0, 10: 0.13 }; let a = '', b = '';
    const at = (p) => (tap ? ` data-k="${p}"` : ''), fs = Math.min(20, kw * 0.7);
    whites.forEach((p, i) => { const x = i * kw; a += `<rect class="kw"${at(p)} data-key="${p}" x="${R(x + 0.5)}" y="0" width="${R(kw - 1)}" height="${h}"/>`; if (p % 12 === 0) a += `<text class="kl" data-l="${p}" x="${R(x + kw / 2)}" y="${h - 9}">${p === 60 && kw > 42 ? '中央 C' : 'C' + (p / 12 - 1)}</text>`; a += `<text class="kt" data-t="${p}" x="${R(x + kw / 2)}" y="${h - 11}" style="font-size:${R(fs)}px"></text>`;
      if ([0, 2, 5, 7, 9].includes(p % 12) && p + 1 < hi) b += `<rect class="kb"${at(p + 1)} data-key="${p + 1}" x="${R(x + kw + off[(p + 1) % 12] * kw - kw * 0.29)}" y="0" width="${R(kw * 0.58)}" height="${R(h * 0.62)}"/>`; });
    return svg(w, h, a + b, '', '鍵盤，深色是現在要按的鍵，藍框是下一個');
  }

  /* ---------- document 2: TAB, with notation tied above when there is room ---------- */
  function tabScore({ w, inst, s, t, per, both, from = false, marks = false, gap = 1.6 }) {
    const n = OPEN[inst].length, pos = POS[inst], sys = systems(8, per, s * 0.6, w - s * 0.6, both ? s * 3.6 : t * 1.9, both ? s * 5.9 : t * 3.3, s * 2), x0 = s * 0.6;
    const T = 3 * s, A = both ? T + 4 * s + s * 4.4 : t * 1.5, E = A + (n - 1) * t, F = both ? E + t * 1.5 : E + t * 3.4, H = F + t * 0.95, step = H + gap * t; let o = '';
    const clef = (x) => (n === 6 ? gl('tab', x, (A + E) / 2, (t * 5) / 6.5) : ['T', 'A', 'B'].map((c, i) => `<text x="${R(x + t * 0.5)}" y="${R((A + E) / 2 + (i - 1) * t * 0.95 + t * 0.34)}" font-size="${R(t)}" style="font:700 ${R(t)}px var(--ui);text-anchor:middle">${c}</text>`).join(''));
    sys.forEach((y) => {
      const top = both ? T : A; let g = `<rect class="wash" data-w="${y.i}" y="${R(top - t * 0.9)}" height="${R(F + t * 0.8 - top + t * 0.9)}" width="0"/>`;
      g += staff(x0, A, y.r - x0, s, n, t) + line(x0, top, x0, E, s * 0.16, 'bl') + '<!--ph-->';
      if (both) g += staff(x0, T, y.r - x0, s) + gl('gClef', x0 + s * 0.5, T + 3 * s, s);
      g += clef(x0 + s * 0.6);
      if (!y.b0) { if (both) g += gl('timeSig4', x0 + s * 3.6, T + s, s) + gl('timeSig4', x0 + s * 3.6, T + 3 * s, s); const q = t * (n === 6 ? 0.78 : 0.62); if (!both) g += gl('timeSig4', x0 + t * 1.95, (A + E) / 2 - q * 1.12, q) + gl('timeSig4', x0 + t * 1.95, (A + E) / 2 + q * 1.12, q); }
      for (let k = 0; k < y.n; k++) {
        const r = y.l + (k + 1) * y.bw; g += y.b0 + k === 7 ? finalBar(r, top, E, s) : line(r, top, r, E, s * 0.16, 'bl');
        g += `<text class="bn" x="${R(y.l + k * y.bw)}" y="${R(top - s * 0.7)}">${y.b0 + k + 1}</text>`;
      }
      SONGS.ode.melody.forEach((e, i) => {
        if (barOf(e.beat) < y.b0 || barOf(e.beat) >= y.b0 + y.n) return;
        const [si, fr, fi] = pos[e.pitch], x = y.X(e.beat), cx = x + s * 0.59, cy = A + (n - 1 - si) * t;
        if (both) g += noteSvg({ ...e, up8: inst === 'guitar', stem: inst === 'guitar' ? undefined : true }, x, T + 4 * s, s, 'R', null, 'S' + i).replace('class="nt"', 'class="nt sn"');
        let q = `<circle class="fc" cx="${R(cx)}" cy="${R(cy)}" r="${R(t * 0.5)}"/><text class="tt" x="${R(cx)}" y="${R(cy + t * 0.33)}" style="font:700 ${R(t * 0.94)}px var(--ui)">${fr}</text>`;
        if (!both) { const sx = cx, b0 = E + t * 0.8, b1 = b0 + t * 1.5; if (e.beats >= 2) q += line(sx, b0 + t * 0.8, sx, b1, 1.6); else q += line(sx, b0, sx, b1, 1.6); if (e.beats === 0.5) q += `<g transform="translate(${R(sx - 0.8)} ${R(b1)}) scale(1 -1)">${gl('flag8thUp', 0, 0, t * 0.42, '')}</g>`; if (e.beats === 1.5) q += `<circle class="dot" cx="${R(sx + t * 0.32)}" cy="${R(b1 - t * 0.12)}" r="${R(t * 0.12)}"/>`; }
        q += fi ? `<circle class="fc2" fill="none" cx="${R(cx)}" cy="${R(F)}" r="${R(t * 0.5)}"/><text class="ft" x="${R(cx)}" y="${R(F + t * 0.28)}" font-size="${R(t * 0.82)}">${fi}</text>` : `<circle class="hollow" cx="${R(cx)}" cy="${R(F)}" r="${R(t * 0.24)}" stroke-width="${R(Math.max(1.8, t * 0.1))}"/>`;
        g += `<g class="nt tn" data-n="T${i}">${q}</g>`;
      });
      if (marks) { const by = (b) => SONGS.ode.melody.find((e) => e.beat === b), z = Math.max(18, t * 0.95), W = (b) => barOf(b) >= y.b0 && barOf(b) < y.b0 + y.n, P = (b) => [y.X(b) + s * 0.59, A + (n - 1 - pos[by(b).pitch][0]) * t]; let q = '';
        MARKS.tab.late.filter(W).forEach((b) => { const [x, yy] = P(b); if (b < 28) q += `<g class="red">${loop(x, yy, t * 1.05, t * 0.95, b + 3, 3)}</g>`; q += write('晚', x + t * 1.1, A + t * 3 + z * 0.35, z, 'lead', 'start'); });
        MARKS.tab.early.filter(W).forEach((b) => { q += write('早', P(b)[0] + t * 1.05, A + t * 3 + z * 0.35, z, 'blue', 'start'); });
        if (W(28)) q += `<g class="red">${loop((P(28)[0] + P(30)[0]) / 2 + t * 0.7, (A + E) / 2 + t * 0.1, (P(30)[0] - P(28)[0]) / 2 + t * 2.1, (E - A) / 2 + t * 1.15, 41, 4)}</g>`; g += `<g class="marks">${q}</g>`; }
      g = g.replace('<!--ph-->', () => `<g class="ph" data-p="${y.i}" style="visibility:hidden">${line(0, top - s * 0.4, 0, E + t * 0.5, 2.4, 'ph')}<path class="phc" d="M${R(-t * 0.32)} ${R(top - s * 0.4 - t * 0.42)}H${R(t * 0.32)}L0 ${R(top - s * 0.4 + t * 0.1)}Z"/></g>`);
      g += `<g class="nx blue" data-x="${y.i}" style="visibility:hidden">${loop(0, 0, t * 0.92, t * 0.84, 6 + y.i, 3.2)}</g>` + bars(y, 0, H, from);
      o += `<g transform="translate(0 ${R(y.i * step)})">${g}</g>`;
    });
    return { html: svg(w, sys.length * step - gap * t, o), h: sys.length * step - gap * t, H, step, sys, s, yT: (p) => A + (n - 1 - pos[p][0]) * t };
  }

  /* moves the playhead, the wash, the past / on state and the blue loop. Touches only what changed. */
  function follower(root, sc, { kind, hands = 'both', loopOn = true }) {
    const M = SONGS.ode.melody, L = SONGS.ode.left, nt = new Map($$('[data-n]', root).map((n) => [n.dataset.n, n])), one = (q) => sc.sys.map((_, i) => $(`[data-${q}="${i}"]`, root));
    const W = one('w'), P = one('p'), X = one('x'), XL = kind === 'piano' ? one('xl') : []; let key = '';
    const lead = hands === 'left' ? L : M;
    const mark = (id, e, b) => { const n = nt.get(id); if (!n) return; n.classList.toggle('on', b >= e.beat && b < e.beat + e.beats); n.classList.toggle('past', b >= e.beat + e.beats); };
    if (kind === 'piano') { if (hands === 'right') L.forEach((_, i) => nt.get('L' + i).classList.add('mute')); if (hands === 'left') M.forEach((_, i) => nt.get('R' + i).classList.add('mute')); }
    return (b) => {
      b = Math.max(0, Math.min(31.999, b)); const yi = sc.sys.findIndex((y) => b < (y.b0 + y.n) * 4), y = sc.sys[yi], x = y.X(b);
      P[yi].setAttribute('transform', `translate(${R(x + sc.s * 0.59)} 0)`);
      const cur = lead.find((e) => b >= e.beat && b < e.beat + e.beats), k = yi + ':' + cur?.beat; if (k === key) return null; key = k;
      if (kind === 'piano') { if (hands !== 'left') M.forEach((e, i) => mark('R' + i, e, b)); if (hands !== 'right') L.forEach((e, i) => mark('L' + i, e, b)); } else M.forEach((e, i) => { mark('T' + i, e, b); mark('S' + i, e, b); });
      const hi = lead.find((e) => e.beat > b), nyi = hi ? sc.sys.findIndex((q) => hi.beat < (q.b0 + q.n) * 4) : -1, end = hi && nyi === yi ? y.X(hi.beat) : y.r;
      sc.sys.forEach((q, i) => {
        P[i].style.visibility = i === yi ? '' : 'hidden'; W[i].setAttribute('width', i === yi ? R(end - y.X(cur.beat) - sc.s * 0.3) : 0); if (i === yi) W[i].setAttribute('x', R(y.X(cur.beat) - sc.s * 0.5));
        const show = loopOn && i === nyi, put = (g, cy, cx = hi && q.X(hi.beat) + sc.s * 0.59) => { g.setAttribute('transform', `translate(${R(cx)} ${R(cy)})`); g.style.visibility = ''; redraw(g); };
        X[i].style.visibility = 'hidden'; if (XL[i]) XL[i].style.visibility = 'hidden';
        if (show && kind === 'piano') { if (hands !== 'left') put(X[i], sc.yR(hi.pitch)); const l = hands === 'right' ? [] : L.filter((e) => e.beat === hi.beat); if (l.length) put(XL[i], (sc.yL(l[0].pitch) + sc.yL(l[1].pitch)) / 2, q.X(hi.beat) + sc.s * (l[0].beats === 4 ? 0.85 : 0.59)); }
        else if (show) put(X[i], sc.yT(hi.pitch));
      });
      return { yi, cur, next: hi };
    };
  }

  /* ---------- chord grid ---------- */
  function grid(chord, w, { inst = S.instrument, name = true, dim = false, fingers = true } = {}) {
    const sh = SHAPES[inst][chord], n = sh.frets.length, gw = w * (n === 6 ? 0.8 : 0.72), dx = gw / (n - 1), dy = (n === 6 ? 1.28 : 1.12) * dx * (n === 6 ? 1 : 0.86), x0 = (w - gw) / 2, y0 = (name ? w * 0.36 : 0) + dx * 0.95, r = dx * (n === 6 ? 0.42 : 0.33), fz = Math.max(12, r * 1.5); let o = '';
    if (name) o += `<text x="${R(w / 2)}" y="${R(w * 0.27)}" style="font-size:${R(w * 0.34)}px">${chord}</text>`;
    for (let i = 0; i < n; i++) o += line(x0 + i * dx, y0, x0 + i * dx, y0 + 4 * dy, n === 6 ? 2.4 - i * 0.25 : 1.5, '');
    for (let f = 1; f <= 4; f++) o += line(x0, y0 + f * dy, x0 + gw, y0 + f * dy, 1.2, '');
    o += line(x0 - 1.2, y0, x0 + gw + 1.2, y0, Math.max(4, w * 0.035), '');
    const f1 = sh.fingers.map((f, i) => (f === 1 ? i : -1)).filter((i) => i >= 0);
    if (f1.length > 1) o += `<rect class="d" x="${R(x0 + f1[0] * dx - r)}" y="${R(y0 + (sh.frets[f1[0]] - 0.5) * dy - r)}" width="${R((f1.at(-1) - f1[0]) * dx + 2 * r)}" height="${R(2 * r)}" rx="${R(r)}"/>`;
    sh.frets.forEach((f, i) => {
      const x = x0 + i * dx, yo = y0 - dx * 0.42, q = dx * 0.2;
      if (f === null) o += line(x - q, yo - q, x + q, yo + q, 2, '') + line(x - q, yo + q, x + q, yo - q, 2, '');
      else if (!f) o += `<circle class="o" cx="${R(x)}" cy="${R(yo)}" r="${R(q)}" stroke-width="2"/>`;
      else { const y = y0 + (f - 0.5) * dy; if (!(sh.fingers[i] === 1 && f1.length > 1)) o += `<circle class="d" cx="${R(x)}" cy="${R(y)}" r="${R(r)}"/>`; if (fingers && r > 6.5 && !(f1.length > 1 && i === f1[0])) o += `<text class="fn" x="${R(f1.length > 1 && sh.fingers[i] === 1 ? x0 + ((f1[0] + f1.at(-1)) / 2) * dx : x)}" y="${R(y + fz * 0.36)}" style="font-size:${R(fz)}px">${sh.fingers[i]}</text>`; }
    });
    const h = y0 + 4 * dy + 3; return { w, h, body: `<g class="gr${dim ? ' dim' : ''}">${o}</g>`, html: svg(w, h, `<g class="gr${dim ? ' dim' : ''}">${o}</g>`, '', `${chord} 和弦指法`) };
  }

  /* ---------- document 3: guitar worksheet, rhythm slashes ---------- */
  const EV = SONGS.twinkle.events, chordAt = (at, b = Math.max(0, Math.min(55.99, at))) => EV.find((e) => b >= e.beat && b < e.beat + e.beats), DU = () => S.strum !== 'D D D D';
  function slashes(x, y, bw, s, bar, { stems = true, bows = false } = {}) { // y = top staff line
    const m = y + 2 * s, pad = s * 1.6, X = (q) => x + pad + (q / 4) * (bw - pad), sl = (px) => `<path d="M${R(px - s * 0.95)} ${R(m + s)}H${R(px - s * 0.25)}L${R(px + s * 0.95)} ${R(m - s)}H${R(px + s * 0.25)}Z"/>`, hits = DU() ? [0, 1, 1.5, 2, 3, 3.5] : [0, 1, 2, 3]; let o = '';
    hits.forEach((q) => {
      const px = X(q), sx = px - s * 0.82, bot = m + s * 4.4; let g = sl(px); if (stems) g += line(sx, m + s * 0.9, sx, bot, s * 0.14);
      if (stems && DU() && q % 1) g += `<rect x="${R(X(q - 0.5) - s * 0.89)}" y="${R(bot - s * 0.5)}" width="${R(X(q) - X(q - 0.5) + s * 0.14)}" height="${R(s * 0.5)}"/>`;
      if (bows) g += gl(q % 1 ? 'stringsUpBow' : 'stringsDownBow', px - s * 0.6, y - s * 0.9, s * 0.95, '') ;
      o += `<g class="nt" data-s="${bar * 4 + q}">${g}</g>`;
    });
    return { html: o, X };
  }
  function chart({ w, s, rows, bw, gapY, from = true, marks = false, stop = -1 }) {
    const at = [], H = 8.4 * s + 8, fs = Math.max(18, s * 2.7); let o = '';
    rows.forEach((r, ri) => r.forEach((bar, k) => {
      const x = k * bw, y0 = ri * (H + gapY), y = y0 + H - 4 * s - 4; at[bar] = { x, y, y0 };
      let g = `<rect class="wash" data-w="${bar}" x="${R(x)}" y="${R(y0 - 2)}" width="0" height="${R(H + 6)}"/>` + staff(x, y, bw, s) + line(x + bw, y, x + bw, y + 4 * s, 1.6, 'bl') + (k ? '' : line(x, y, x, y + 4 * s, 1.6, 'bl'));
      if (bar === 13) g += finalBar(x + bw, y, y + 4 * s, s);
      const sl = slashes(x, y, bw, s, bar, { stems: false }), a = chordAt(bar * 4), b = chordAt(bar * 4 + 2);
      g += sl.html + `<text class="cn" x="${R(sl.X(0) - s * 0.9)}" y="${R(y - s * 0.9)}" style="font-size:${R(fs)}px">${a.chord}</text>` + (b.chord !== a.chord ? `<text class="cn" x="${R(sl.X(2) - s * 0.9)}" y="${R(y - s * 0.9)}" style="font-size:${R(fs)}px">${b.chord}</text>` : '') + `<text class="bn" x="${R(x + bw - 5)}" y="${R(y - s * 0.6)}" text-anchor="end">${bar + 1}</text>`;
      if (from) g += `<g data-from="${bar * 4}" role="button" tabindex="0" aria-label="從第 ${bar + 1} 小節開始"><rect class="hit" x="${R(x)}" y="${R(y0 - 2)}" width="${R(bw)}" height="${R(H + 6)}"/></g>`;
      o += g;
    }));
    if (marks) o += `<g class="marks">${MARKS.guitar.late.map((b, i) => { const c = at[barOf(b)], pad = s * 1.6, px = c.x + pad + ((b % 4) / 4) * (bw - pad); return `<g data-m="${b}"><g class="red">${loop(px - bw * 0.19 + s * 0.4, c.y - s * 0.1, bw * 0.33, s * 4.2, i + 21, 3.6)}</g>` + write('晚', px + s * 0.3 + bw * 0.19, c.y - s * 1.1, Math.max(18, s * 2), 'lead', 'start') + '</g>'; }).join('')}${MARKS.guitar.early.map((b) => { const c = at[barOf(b)]; return `<g data-m="${b}">` + write('早', c.x + s * 5, c.y - s * 0.8, Math.max(18, s * 2), 'blue', 'start') + '</g>'; }).join('')}</g>`;
    if (stop >= 0) { const c = at[stop]; o += `<g class="blue">${stroke(c.x + 1, c.y - s * 4, c.x, c.y + s * 5.2, 5, 4, 2)}</g>`; }
    const last = at[rows.at(-1).at(-1)]; return { html: svg(w, last.y + 4 * s + 8, o), at, H, h: last.y + 4 * s + 8 };
  }

  /* ---------- document 4: ukulele lyric sheet, one syllable a beat on an eight-beat measure ---------- */
  const arrow = (up, z) => `<svg width="${R(z * 0.6)}" height="${R(z)}" viewBox="0 0 12 20" aria-hidden="true"><path d="${up ? 'M6 19V3M1.5 8 6 2l4.500 6' : 'M6 1v16M1.500 12 6 18l4.500-6'}" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  function songLine(i, c, tag = 'button', label = true) {
    const evs = EV.filter((e) => e.line === i), at = i < 0 ? 0 : 8 + i * 8; let ch = '', sy = '', ar = '', prev = '', text = '';
    evs.forEach((e) => {
      const col = e.beat - at; ch += `<span class="ch${e.chord === prev ? ' same' : ''}" data-c="${e.beat}" style="grid-area:1/${col + 1}/2/span 2">${e.chord}</span>`; prev = e.chord; text += e.lyric;
      if (i < 0) { if (!col) sy += `<span class="sy" style="grid-area:2/1/3/span 2">前奏</span>`; sy += `<i class="hold" style="grid-area:2/${col + (col ? 1 : 3)}/3/span 2"></i>`; }
      else { [...e.lyric].forEach((z, k) => { sy += `<span class="sy" style="grid-area:2/${col + k + 1}">${z}</span>`; }); if (e.lyric.length < e.beats) sy += `<i class="hold" style="grid-area:2/${col + 2}"></i>`; }
    });
    for (let k = 0; k < 8; k++) ar += `<span class="ar" style="grid-area:3/${k + 1}"><i data-a="${at + k}">${arrow(false, c * 0.3)}</i>${DU() && k % 2 ? ` <i data-a="${at + k + 0.5}">${arrow(true, c * 0.3)}</i>` : ''}</span>`;
    return `<${tag} class="ln" data-l="${i}" ${tag === 'button' ? `data-from="${at}" aria-label="從「${text || '前奏'}」開始"` : ''}><span class="cells">${ch}${sy}${ar}</span></${tag}>`;
  }

  /* ---------- the screens. each returns { html, ready(root), frame(beat) } ---------- */
  const LAST = { piano: { song: 'ode', beat: 16 }, guitar: { song: 'twinkle', beat: 20 }, ukulele: { song: 'twinkle', beat: 24 } };
  const stopAt = () => (LAST[S.instrument].song === S.song ? LAST[S.instrument].beat : 0);
  const nBars = () => SONGS[S.song].total / 4;
  const VIEW = {};
  const area = () => { const d = $('#desk'); return { W: d.clientWidth, H: d.clientHeight }; };
  const edge = (cls, st, act, t, sub = '') => `<button class="edge ${cls}" style="${st}" data-do="${act}"><span>${t}</span>${sub ? `<small>${sub}</small>` : ''}</button>`;
  const title = (t, sub) => `<div class="head"><h1>${t}</h1><p>${sub}</p></div>`;

  VIEW.pianoHome = () => {
    const { W, H } = area(), m = phone(), L = m ? 8 : 64, Rr = m ? 8 : 216, T = m ? 88 : 8, w = W - L - Rr, pw = w - (m ? 24 : 112), per = m ? 2 : 4, hd = m ? 58 : 104;
    const s = m ? pw / 33 : Math.min(pw / 88, (H - T - hd - 40) / 46.5), sc = pianoScore({ w: pw, s, per, from: true, hands: 'both', gap: m ? 2.2 : Math.min(4.5, Math.max(1.5, (H - T - hd - 30) / s - 43.2)) }), yi = sc.sys.findIndex((y) => barOf(stopAt()) < y.b0 + y.n), y = sc.sys[yi], off = m ? yi * sc.step : 0;
    const parts = [['right', '只彈右手'], ['left', '只彈左手'], ['exam', '考一次節奏']];
    const edges = m ? edge('h', `left:28px;right:28px;top:4px;height:60px`, 'part:left', '只彈左手') + edge('h', `left:18px;right:18px;top:46px;height:60px`, 'part:right', '只彈右手') : parts.map(([k, t], i) => edge('v', `left:${L + 60}px;width:${w - 60 + (3 - i) * 0 + (i + 1) * 56}px;top:${T + 12 + i * 12}px;bottom:${-20 - i * 8}px`, 'part:' + k, t)).reverse().join('');
    return { html: `${edges}<section class="sheet" style="left:${L}px;width:${w}px;top:${T}px;bottom:-12px"><div style="padding:${m ? '10px 12px 0' : '28px 56px 0'}">${title('歡樂頌', '貝多芬')}</div><div class="in ${m ? 'scrolls' : ''}" style="top:${hd}px" id="sc"><div style="padding:0 ${m ? 12 : 56}px 32px;position:relative">${sc.html}</div></div></section>`,
      ready(r) { const g = $$('svg > g', r)[yi + 1], x = y.X(stopAt()); g.insertAdjacentHTML('beforeend', `<g class="blue">${stroke(x - s * 0.8, sc.T - s * 1.2, x - s * 0.9, sc.B + 4.5 * s, 5, s * 0.36, 2)}${write('上次彈到這裡', x + s * 0.9, sc.T + 7.6 * s, Math.max(20, s * 2), 'blue', 'start')}</g>`); if (m) $('#sc').scrollTop = off; } };
  };

  VIEW.guitarHome = () => {
    if (S.song === 'ode') return tabHome();
    const { W, H } = area(), m = phone(), L = m ? 8 : 64, w = W - 2 * L, T = m ? 54 : 104, pd = m ? 16 : 56, pw = w - 2 * pd, bar = barOf(stopAt()), rows = m ? [[0, 1], [2, 3], [4, 5], [6, 7], [8, 9], [10, 11], [12, 13]] : [[0, 1], [2, 3, 4, 5], [6, 7, 8, 9], [10, 11, 12, 13]];
    const hd = m ? 176 : 190, s = m ? 8 : Math.min(11.5, (H - T - hd - 40) / 43), c = chart({ w: pw, s, rows, bw: pw / (m ? 2 : 4), gapY: m ? 24 : s * 1.8, stop: bar });
    const gs = ['C', 'F', 'G'].map((k) => grid(k, m ? 84 : 116, { inst: 'guitar' }).html).join('');
    return { html: `${m ? '' : edge('h', `left:${L + 90}px;right:${L + 90}px;top:6px;height:80px`, 'nav:找譜', '找下一份譜')}${edge('h', `left:${L + (m ? 14 : 44)}px;right:${L + (m ? 14 : 44)}px;top:${m ? 4 : 54}px;height:80px`, 'open:ode', '歡樂頌', '單音旋律，看 TAB 彈')}
      <section class="sheet" style="left:${L}px;width:${w}px;top:${T}px;bottom:-12px"><div style="padding:${m ? '12px 16px 0' : '28px 56px 0'};display:flex;justify-content:space-between;align-items:flex-start;height:${hd}px;${m ? 'flex-direction:column' : ''}">${title('小星星', '三個和弦，四拍一小節')}<div style="display:flex;gap:${m ? 26 : 36}px">${gs}</div></div>
      <div class="in ${m ? 'scrolls' : ''}" id="sc" style="top:${hd}px"><div style="padding:12px ${pd}px 32px">${c.html}</div></div></section>`,
      ready(r) { const p = c.at[bar]; $('#sc svg', r).insertAdjacentHTML('beforeend', m ? write('上次彈到這裡', p.x + 6, p.y + 4 * s + 21, 18, 'blue', 'start') : write('上次到這', p.x + pw / 4 - 28, p.y - s * 0.9, 22, 'blue', 'end')); if (m) $('#sc').scrollTop = Math.max(0, p.y0 - c.H - 20); } };
  };

  const tabHome = () => {
    const { W, H } = area(), m = phone(), L = m ? 8 : 64, w = W - 2 * L, T = m ? 54 : 58, pd = m ? 12 : 56, pw = w - 2 * pd, uke = S.instrument === 'ukulele', hd = m ? 64 : 100;
    const n = uke ? 4 : 6, per = m ? 2 : 4, s = m ? 9 : 11, t = m ? 21 : Math.min(22, ((H - T - hd - 50) / 2 - 11.4 * 11 - 10) / (n + 2.6)), sc = tabScore({ w: pw, inst: S.instrument, s, t, per, both: !m, from: true }), yi = sc.sys.findIndex((y) => barOf(stopAt()) < y.b0 + y.n);
    return { html: `${edge('h', `left:${L + (m ? 14 : 44)}px;right:${L + (m ? 14 : 44)}px;top:${m ? 4 : 8}px;height:80px`, 'open:twinkle', '小星星', uke ? '邊彈邊唱' : '和弦彈唱')}<section class="sheet" style="left:${L}px;width:${w}px;top:${T}px;bottom:-12px"><div style="padding:${m ? '12px 12px 0' : '24px 56px 0'}">${title('歡樂頌', '貝多芬，單音旋律')}</div><div class="in ${m ? 'scrolls' : ''}" id="sc" style="top:${hd}px"><div style="padding:4px ${pd}px 32px">${sc.html}</div></div></section>`,
      ready(r) { if (stopAt()) { const y = sc.sys[yi], x = y.X(stopAt()); $$('#sc svg > g', r)[yi].insertAdjacentHTML('beforeend', `<g class="blue">${stroke(x - s, 0, x - s, sc.H - t, 5, 3.6, 2)}</g>`); if (m) $('#sc').scrollTop = yi * sc.step; } } };
  };

  function songSheet(cur, { from = true } = {}) { let o = ''; for (let i = -1; i < 6; i++) o += songLine(i, phone() ? 43 : 78, from ? 'button' : 'div'); return o; }
  const lineOf = (b) => (b < 8 ? -1 : Math.min(5, Math.floor((b - 8) / 8 + 1e-6)));
  VIEW.ukuleleHome = () => {
    if (S.song === 'ode') return tabHome();
    const { W, H } = area(), m = phone(), w = m ? W - 16 : 960, L = m ? 8 : (W - w) / 2 - 60, li = lineOf(stopAt()), c = m ? 43 : 78, hd = m ? 62 : 108, lh = c * 2.16;
    const gs = ['C', 'F', 'G'].map((k) => `<div>${grid(k, m ? 74 : 116, { inst: 'ukulele' }).html}</div>`).join('');
    return { html: `${m ? '' : `<button class="edge" data-do="open:ode" style="left:${L + w - 120}px;top:90px;width:340px;height:430px;transform:rotate(3deg);padding:28px 0 0 146px" aria-label="打開歡樂頌 TAB"><span>歡樂頌</span><br><small class="hint">旋律 TAB</small>${`<div style="margin:24px 0 0 -8px">${svg(200, 200, staff(0, 10, 180, 10, 4, 18) + staff(0, 110, 180, 10, 4, 18) + line(180, 10, 180, 64, 1.6, 'bl') + line(180, 110, 180, 164, 1.6, 'bl'))}</div>`}</button>`}
      <section class="sheet" style="left:${L}px;width:${w}px;top:${m ? 0 : 8}px;bottom:-12px"><div style="padding:${m ? '12px 8px 0' : '28px 60px 0'}">${title('小星星', '唱得出來就彈得出來')}</div>${m ? `<div style="display:flex;justify-content:space-around;padding:6px 20px 0">${gs}</div>` : `<div class="margin" style="right:44px;top:${hd + 18}px;display:grid;gap:26px">${gs}</div>`}
      <div class="in scrolls" id="sc" style="top:${m ? hd + 128 : hd}px;right:${m ? 0 : 200}px"><div class="song" style="padding:0 ${m ? 7 : 60}px 60px;position:relative">${songSheet(li)}</div></div>${m ? '' : ''}</section>`,
      ready(r) { const box = $('.song', r); $$('.ln', r).forEach((n) => { n.classList.toggle('cur', +n.dataset.l === li); n.classList.add('quiet'); }); box.insertAdjacentHTML('beforeend', `<svg class="mk blue" width="10" height="10" style="left:0;top:0">${stroke(m ? 8 : 60, (li + 1) * lh + c * 1.68, (m ? 8 : 60) + c * 6.9, (li + 1) * lh + c * 1.66, 8, m ? 3 : 4, 3)}${write('上次唱到這裡', (m ? 8 : 60) + c * 6.9, (li + 1) * lh + c * 2.1, m ? 16 : 22, 'blue', 'end')}</svg>`); $('#sc').scrollTop = Math.max(0, li * lh); } };
  };

  /* entry */
  VIEW.guitarEntry = () => {
    const { W, H } = area(), m = phone(), L = m ? 8 : 64, w = W - 2 * L, hw = m ? w : w / 2, hh = m ? (H - 8) / 2 : 0, pw = hw - (m ? 40 : 96), s = m ? 7 : 11;
    const sl = m ? 7 : 12, a = chordAt(20), top = m ? 116 : 236; let one = `<g transform="translate(${sl} 0)">${grid('C', m ? 88 : 178, { inst: 'guitar' }).body}</g><g transform="translate(${pw / 2} 0)">${grid('G', m ? 88 : 178, { inst: 'guitar' }).body}</g>`;
    one += staff(0, top + sl * 2.8, pw, sl) + line(0, top + sl * 2.8, 0, top + sl * 6.8, 1.6, 'bl') + line(pw, top + sl * 2.8, pw, top + sl * 6.8, 1.6, 'bl') + slashes(0, top + sl * 2.8, pw, sl, 0, { bows: !m }).html;
    const tb = tabScore({ w: pw, inst: 'guitar', s: m ? 8 : 12, t: m ? 15 : 24, per: m ? 2 : 1, both: !m }), clip = m ? tb.H : tb.H;
    const half = (st, t, p, art, act, b) => `<div class="half" style="${st}"><h1>${t}</h1><p>${p}</p><div class="art"><div style="width:100%;height:${art[1]}px;overflow:hidden">${art[0]}</div></div><div class="row"><button class="act solid" data-do="${act}">${b}</button></div></div>`;
    return { html: `<section class="sheet" style="left:${L}px;width:${w}px;top:${m ? 0 : 8}px;bottom:${m ? 8 : 24}px"><div class="in">${half(m ? `left:0;right:0;height:${hh}px;bottom:auto` : `left:0;width:${hw}px`, '和弦彈唱', '左手換和弦，右手照拍子刷。', [svg(pw, top + sl * 8 + 4, one), top + sl * 8 + 4], 'play:twinkle', '彈小星星')}${half(m ? `left:0;right:0;height:${hh}px;top:${hh}px;border-top:1px solid var(--rule)` : `left:${hw}px;width:${hw}px;background:linear-gradient(90deg,#dfe5ed,#fbfcfe 56px)`, 'TAB 指彈', '看第幾弦、第幾格，一個音一個音彈旋律。', [tb.html, clip], 'play:ode', '彈歡樂頌')}</div></section>` };
  };
  VIEW.ukuleleEntry = () => {
    const { W, H } = area(), m = phone(), w = m ? W - 16 : 900, L = m ? 8 : (W - w) / 2 - 70, c = m ? 43 : 96;
    const gs = ['C', 'F', 'G'].map((k) => grid(k, m ? 96 : 150, { inst: 'ukulele' }).html).join('');
    return { html: `<section class="sheet" style="left:${L}px;width:${w}px;top:${m ? 0 : 8}px;bottom:-12px"><div style="padding:${m ? '20px 8px' : '44px 60px'}">${title('小星星', '')}<p style="font-size:${m ? 16 : 20}px;margin-top:4px">按好三個和弦，就可以邊彈邊唱。</p><div class="song" style="--c:${c}px;margin-top:${m ? 14 : 20}px">${songLine(0, c, 'div').replace('class="ln"', 'class="ln cur"')}</div><div style="display:flex;gap:${m ? 24 : 64}px;margin-top:${m ? 18 : 4}px">${gs}</div><div class="row" style="margin-top:${m ? 28 : 30}px"><button class="act solid" data-do="play:twinkle">開始唱小星星</button></div></div></section>
      <div class="sheet" style="${m ? `left:24px;right:0;bottom:16px;padding:16px 20px` : `left:${L + w - 30}px;top:200px;width:230px;padding:24px 26px;transform:rotate(1.6deg)`}"><h2 style="font-size:20px">想彈旋律</h2><p class="hint" style="margin:4px 0 8px">歡樂頌，看四線 TAB 彈單音。</p><button class="txt" data-do="play:ode">打開 TAB</button></div>` };
  };
  VIEW.pianoEntry = () => {
    const { W, H } = area(), m = phone(), L = m ? 8 : 64, w = W - 2 * L, pd = m ? 16 : 56, pw = w - pd * 2, s = m ? 6.6 : 9.4;
    const hw = m ? pw : pw / 2 - 40, z = m ? 11.5 : 17, learn = S.mode === 'learn', M = SONGS.ode.melody.slice(0, 4), th = m ? 136 : 220;
    // the same bar twice: once it waits under a fermata, once the beat runs on and gets marked
    const demo = (wait) => { const T = m ? 46 : 84, x0 = z * 3.6, X = (b) => x0 + z + (b / 4) * (hw - x0 - z); let g = staff(0, T, hw, z) + gl('gClef', z * 0.5, T + 3 * z, z) + line(hw, T, hw, T + 4 * z, 1.8, 'bl'); M.forEach((e, i) => { g += noteSvg(e, X(e.beat), T + 4 * z, z, 'R', null, 'd').replace('class="nt"', `class="nt${wait && i > 2 ? ' past' : ''}${wait && i === 2 ? ' on' : ''}"`); });
      if (wait) { const x = X(2) + z * 0.6; g += `<path class="gl" d="M${R(x - z * 1.5)} ${R(T - z * 1.4)}A${R(z * 1.5)} ${R(z * 1.5)} 0 0 1 ${R(x + z * 1.5)} ${R(T - z * 1.4)}A${R(z * 1.5)} ${R(z * 1.22)} 0 0 0 ${R(x - z * 1.5)} ${R(T - z * 1.4)}Z"/><circle class="blf" cx="${R(x)}" cy="${R(T - z * 1.75)}" r="${R(z * 0.3)}"/>` + line(x, T - z * 0.9, x, T + 5 * z, 2.6, 'ph'); }
      else ['準', '早', '準', '晚'].forEach((t, i) => { const x = X(i) + z * 0.6; g += line(x, T - z * 0.9, x, T + 5 * z, 1.4, 'st') + (t === '準' ? `<g class="lead">${tick(x - z * 0.6, T - z * 2.4, z * 1.2, i + 1)}</g>` : write(t, x, T - z * 1.3, m ? 18 : 26, t === '早' ? 'blue' : 'lead')); });
      return svg(hw, th, g); };
    const opt = (k, on, t, p) => `<button class="mode" data-do="mode:${k}" aria-pressed="${on}"><h2>${t}${on ? `<svg class="mk blue" width="10" height="10" style="left:0;top:0">${loop(m ? 86 : 130, m ? 21 : 33, m ? 97 : 158, m ? 25 : 40, k === 'learn' ? 12 : 15, 4)}</svg>` : ''}</h2><p style="margin-top:${m ? 12 : 22}px">${p}</p>${demo(k === 'learn')}</button>`;
    const inc = pianoScore({ w: pw, s, per: m ? 2 : 4, hands: S.hands });
    return { html: `<section class="sheet" style="left:${L}px;width:${w}px;top:${m ? 0 : 8}px;bottom:${m ? 8 : 24}px"><div class="in ${m ? 'scrolls' : ''}"><div style="padding:${m ? '12px 16px 8px' : '26px 56px 0'}"><div class="head" style="justify-content:space-between">${title('歡樂頌', '貝多芬，8 小節')}<button class="txt" data-do="nav:找曲子">換一首</button></div>
      ${m ? '' : `<div style="height:${R(inc.H)}px;overflow:hidden" id="inc">${inc.html}</div>`}<div style="display:grid;grid-template-columns:${m ? '1fr' : '1fr 1fr'};column-gap:80px;row-gap:22px;margin-top:${m ? 18 : 30}px;padding-left:${m ? 0 : 0}px">${opt('learn', learn, '學（等待）', '停在下一組音，等你彈對才往下。')}${opt('test', !learn, '考（節奏）', '照拍子一直走，標出準、早、晚。')}</div></div></div></section>`,
      ready(r) { if (!m) { follower($('#inc', r), inc, { kind: 'piano', hands: S.hands, loopOn: false }); } } };
  };

  /* play */
  const live1 = (r, b) => $$('[data-m]', r).forEach((g) => { const on = b > +g.dataset.m + 0.4, was = g.style.visibility !== 'hidden'; if (on === was) return; g.style.visibility = on ? '' : 'hidden'; if (on) redraw(g); });
  VIEW.pianoPlay = () => {
    const { W, H } = area(), m = phone(), pd = m ? 12 : 56, w = W - pd * 2, tap = S.input.piano === 'screen', kh = m ? (tap ? 112 : 84) : 112, avail = H - kh - (m ? 40 : 52), live = S.mode === 'test' && ['mic', 'midi'].includes(S.input.piano);
    const s = m ? Math.min(w / 23.5, avail / 24) : Math.min(w / 84, avail / 46), sc = pianoScore({ w, s, per: m ? 1 : 4, marks: live, gap: m ? 1.6 : 1.8 }), pad = m ? 0 : Math.max(0, (avail - sc.h) / 2);
    const kb = m ? (tap ? (S.hands === 'left' ? [43, 55] : [60, 69]) : [41, 69]) : [36, 72];
    let fol, keys, last;
    return { html: `<section class="stage"><div style="padding:${m ? 8 : 14}px ${pd}px 0"><div class="crumb"><b>歡樂頌</b><span class="demo" id="hintline">${waiting() ? '停在這裡等你彈' + (S.hands === 'both' ? '右手' : '') + (m ? '' : S.hands === 'left' ? '。鍵盤 A S D F G 是低八度的 Do 到 Sol' : '。鍵盤 A S D F G 就是 Do 到 Sol') : live ? '紅筆圈記是原型示意資料' : { both: '雙手', right: '右手', left: '左手' }[S.hands]}</span></div></div><div style="position:absolute;top:${m ? 38 : 46}px;left:${pd}px;right:0;bottom:${kh}px;overflow:hidden"><div class="scroller" style="padding-top:${R(pad)}px">${sc.html}</div></div><div class="keys" style="height:${kh}px;padding:0 ${m ? 8 : pd}px">${keyboard(W - (m ? 16 : pd * 2), kh - 8, kb[0], kb[1], !m || tap)}</div></section>`,
      ready(r) { fol = follower(r, sc, { kind: 'piano', hands: S.hands }); keys = (a) => $$(`[data-${a}]`, r); last = null; },
      frame(b, r) {
        const f = fol(b); if (live && f) live1(r, b);
        if (!f) return; if (m) $('.scroller', r).style.transform = `translateY(${-R(Math.min(f.yi * sc.step, Math.max(0, sc.h + pad + 8 - avail)))}px)`;
        const pick = (t) => [...(S.hands !== 'left' ? SONGS.ode.melody : []), ...(S.hands !== 'right' ? SONGS.ode.left : [])].filter((e) => (t === undefined ? 0 : t >= e.beat && t < e.beat + e.beats)), on = pick(b), nx = f.next ? pick(f.next.beat).filter((e) => e.beat === f.next.beat) : [];
        keys('key').forEach((k) => { const p = +k.dataset.key; k.classList.toggle('on', on.some((e) => e.pitch === p)); k.classList.toggle('nx', nx.some((e) => e.pitch === p) && !on.some((e) => e.pitch === p)); });
        keys('t').forEach((k) => { const e = on.find((q) => q.pitch === +k.dataset.t); k.classList.toggle('show', !!e); if (e) k.textContent = e.finger; }); keys('l').forEach((k) => k.classList.toggle('hide', on.some((e) => e.pitch === +k.dataset.l)));
      } };
  };
  const tabPlay = () => {
    const { W, H } = area(), m = phone(), i = S.instrument, n = i === 'guitar' ? 6 : 4, pd = m ? 14 : 56, w = W - pd * 2, foot = m ? 74 : 92, avail = H - foot - (m ? 36 : 48);
    const t = m ? Math.min(32, avail / (n + 5.95) / 1.45) : 25, s = m ? 11 : 12.5, sc = tabScore({ w, inst: i, s, t, per: m ? 1 : 4, both: !m, gap: m ? 0.9 : 1.1 }), pad = m ? 6 : Math.max(0, (avail - sc.h) / 2);
    const say = (e) => { if (!e) return ''; const [si, f, fi] = POS[i][e.pitch]; return `${n - si} 弦${f ? ` ${f} 格，${['', '食指', '中指', '無名指', '小指'][fi]}` : '空弦'}`; }; let fol;
    return { html: `<section class="stage"><div style="padding:${m ? 8 : 14}px ${pd}px 0"><div class="crumb"><b>歡樂頌</b><span class="demo">最上面那條線是第 1 弦，最細</span></div></div><div style="position:absolute;top:${m ? 36 : 48}px;left:${pd}px;right:0;bottom:${foot}px;overflow:hidden"><div class="scroller" style="padding-top:${R(pad)}px">${sc.html}</div></div><div class="read" style="position:absolute;left:${pd}px;right:${pd}px;bottom:0;height:${foot}px;background:var(--paper);border-top:1px solid var(--rule);padding-top:${m ? 6 : 22}px"><b id="now"></b><span class="blue" id="nxt"></span></div></section>`,
      ready(r) { fol = follower(r, sc, { kind: 'tab' }); },
      frame(b, r) { const f = fol(b); if (!f) return; if (m) $('.scroller', r).style.transform = `translateY(${-R(Math.min(f.yi * sc.step, Math.max(0, sc.h + pad + 8 - avail)))}px)`; $('#now', r).textContent = '現在彈 ' + say(f.cur); $('#nxt', r).textContent = f.next ? '接著 ' + say(f.next) : '最後一個音，讓它響完'; } };
  };

  VIEW.guitarPlay = () => {
    if (S.song === 'ode') return tabPlay();
    const { W, H } = area(), m = phone(), pd = m ? 16 : 56, iw = W - pd * 2, cw = m ? iw : (iw - 56) * 2 / 3, nw = m ? iw : (iw - 56) / 3;
    const mapS = 6.6, rows = [[0, 1, 2, 3, 4, 5, 6], [7, 8, 9, 10, 11, 12, 13]], c = m ? null : chart({ w: iw, s: mapS, rows, bw: iw / 7, gapY: 12, marks: S.input.guitar === 'mic' }), room = m ? H : H - c.h - 18;
    const S1 = m ? { g: Math.min(158, (H - 350) / 2.2), s: 11 } : { g: Math.min(264, (room - 252) / 1.5), s: 17 }, S2 = m ? { g: 84, s: 7 } : { g: 150, s: 10 };
    const block = (bar, w, z, big) => { // chord grids sit exactly over the beat where the chord starts
      if (bar > 13) return ''; const a = chordAt(bar * 4), b = chordAt(bar * 4 + 2), pad = z.s * 1.6, X = (q) => pad + (q / 4) * (w - pad), gh = grid('C', z.g, { inst: 'guitar' }).h, y = gh + z.s * (big ? 3.7 : 1.9); let o = '';
      const g = (e, q) => `<g class="slot" data-b="${bar * 4 + q}" transform="translate(${R(X(q) - z.g * 0.1 - z.s)} 0)">${grid(e.chord, z.g, { inst: 'guitar' }).body}<g class="nx blue" style="visibility:hidden">${loop(z.g * 0.5, z.g * 0.15, z.g * 0.3, z.g * 0.23, bar + q, big ? 4 : 3)}</g></g>`;
      if (big) o += `<rect class="wash" id="bw" y="${R(y - z.s * 2.9)}" height="${R(z.s * 11.9)}" width="${R((w - pad) / 4)}" x="0"/>`;
      o += g(a, 0) + (b === a ? '' : g(b, 2)) + staff(0, y, w, z.s) + line(0, y, 0, y + 4 * z.s, 1.8, 'bl') + (bar === 13 ? finalBar(w, y, y + 4 * z.s, z.s) : line(w, y, w, y + 4 * z.s, 1.8, 'bl'));
      if (big) o += `<g id="bp">${line(0, y - z.s * 0.7, 0, y + 5 * z.s, 3, 'ph')}</g>`;
      o += slashes(0, y, w, z.s, bar, { bows: big }).html;
      if (big) for (let q = 0; q < 4; q++) o += `<text class="ct" data-q="${q}" x="${R(X(q) - z.s * 0.8)}" y="${R(y + z.s * 6.6 + z.s * 1.9)}" style="font-size:${R(Math.max(20, z.s * 1.9))}px">${q + 1}</text>`;
      o += `<text class="bn" x="${w}" y="${R(y - 8)}" text-anchor="end">${bar + 1}</text>`; return svg(w, y + z.s * (big ? 9.2 : 7), o, '', `第 ${bar + 1} 小節`); };
    // the next bar's staff sits on the same middle line as the big one
    const gh = (g) => grid('C', g, { inst: 'guitar' }).h, off = 41 + gh(S1.g) + S1.s * 5.7 - gh(S2.g) - S2.s * 3.9;
    let bar = -1, ck = '';
    return { html: `<section class="stage"><div class="work"><div><div class="crumb" style="margin-bottom:${m ? 4 : 14}px"><b>小星星</b>${m ? '' : `<span class="demo" style="display:flex;align-items:center;gap:8px">${S.input.guitar === 'mic' ? '<span style="margin-right:20px">紅筆圈記是原型示意資料</span>' : ''}${svg(16, 16, gl('stringsDownBow', 1, 15, 11))}往下刷${DU() ? svg(14, 20, gl('stringsUpBow', 2, 19, 9)) + '往上刷' : ''}</span>`}</div><div id="big"></div></div><div><div class="hand flag" id="flag"></div><div id="small" style="margin-top:${m ? 8 : R(off)}px"></div></div></div>${m ? '' : `<div class="map">${c.html}</div>`}</section>`,
      ready() {},
      frame(b, r) {
        const nb = barOf(b), pad = S1.s * 1.6, q = b - nb * 4, X = (k) => pad + (k / 4) * (cw - pad);
        if (nb !== bar) { const move = bar >= 0 && nb === bar + 1; bar = nb; ck = ''; $('#big', r).innerHTML = block(nb, cw, S1, true); $('#small', r).innerHTML = block(nb + 1, nw, S2, false) || '<p class="hand lead" style="font-size:24px;padding-top:40px">最後一小節，刷完讓它響著。</p>';
          if (move && !still) { $('#big svg', r).animate([{ transform: `translate(${m ? 0 : cw * 0.5}px,${m ? 120 : 0}px) scale(.62)`, transformOrigin: '0 40%', opacity: 0.3 }, { transform: 'none', transformOrigin: '0 40%', opacity: 1 }], { duration: 240, easing: 'cubic-bezier(.2,.8,.3,1)' }); $('#small svg', r)?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 }); }
          if (c) $$('.map .wash', r).forEach((n) => { const k = +n.dataset.w; n.setAttribute('width', k === nb ? R(iw / 7) : 0); }); if (c) $$('.map [data-s]', r).forEach((n) => n.classList.toggle('past', +n.dataset.s < nb * 4)); if (c) live1(r, b); }
        $('#bp', r).setAttribute('transform', `translate(${R(X(q))} 0)`);
        const beat = Math.floor(b * 2) / 2; if (ck === beat) return; ck = beat; if (c) live1(r, b); $$('.ct', r).forEach((n) => n.classList.toggle('on', +n.dataset.q === Math.floor(q))); $('#bw', r).setAttribute('x', R(X(Math.floor(q)) - S1.s * 1.3));
        const now = chordAt(b), ch = AG.nextChange(b), left = ch ? Math.ceil(ch.beat - Math.floor(b)) : 0;
        $$('.slot', r).forEach((g) => { const at = +g.dataset.b, me = chordAt(at); $('.gr', g).classList.toggle('dim', me !== now && !(me.chord === now.chord && at <= b && at + 4 > b)); const hot = ch && ch.beat === at, l = $('.nx', g); if (hot && l.style.visibility) { l.style.visibility = ''; redraw(l); } else if (!hot) l.style.visibility = 'hidden'; });
        $$('#big [data-s]', r).forEach((n) => { n.classList.toggle('past', +n.dataset.s < b - 0.5); }); $('#flag', r).textContent = ch ? `再 ${left} 拍換 ${ch.chord}` : `${now.chord} 彈到最後`;
      } };
  };

  VIEW.ukulelePlay = () => {
    if (S.song === 'ode') return tabPlay();
    const { W, H } = area(), m = phone(), w = m ? W : 1000, L = m ? 0 : (W - w) / 2, c = m ? 43 : 82, lh = c * 2.16, px = m ? 15 : 56, top = m ? 188 : 0, mg = m ? 0 : 236;
    const side = m ? `<div style="position:absolute;left:0;right:0;top:0;height:${top}px;padding:8px 16px 0;display:flex;gap:22px;border-bottom:1px solid var(--rule);background:var(--paper);z-index:2"><div id="gn"></div><div><div class="hand tip" id="cnt" style="font-size:24px"></div><div id="gx" style="margin-top:4px"></div></div></div>` : `<div class="margin" style="right:36px;top:${R(lh * 0.9)}px;width:${mg - 36}px"><div id="gn"></div><div class="hand tip" id="cnt" style="font-size:30px;margin:34px 0 8px;text-align:center"></div><div id="gx" style="padding-left:38px"></div></div>`;
    let li = -9, ck = '';
    return { html: `<section class="sheet" style="left:${L}px;width:${w}px;top:0;bottom:0"><div class="in" style="top:${top}px"><div class="song scroller" style="--c:${c}px;padding:${m ? 10 : 24}px ${px}px 0;position:relative">${songSheet(0)}<p class="hand lead" style="font-size:24px;padding:24px 0">唱完了。</p></div></div>${side}</section>`,
      ready(r) { $('.song', r).insertAdjacentHTML('beforeend', `<svg class="mk lead" id="ul" width="${c * 8}" height="20" style="left:${px}px;top:${(m ? 10 : 24) + c * 1.56}px">${stroke(0, 6, c * 7.7, 5, 14, m ? 4 : 6, 3)}</svg>`); },
      frame(b, r) {
        const k = lineOf(b), at = k < 0 ? 0 : 8 + k * 8; $('#ul', r).style.clipPath = `inset(-20px ${R(100 - ((b - at) / 7.7) * 96)}% -20px -10px)`;
        if (k !== li) { li = k; $$('.ln', r).forEach((n) => { const i = +n.dataset.l; n.classList.toggle('cur', i === k); n.classList.toggle('done', i < k); }); $('.scroller', r).style.transform = `translateY(${-R(Math.max(0, k) * lh)}px)`; $('#ul', r).style.top = (m ? 10 : 24) + (k + 1) * lh + c * 1.56 + 'px'; }
        const h = Math.floor(b * 2) / 2; if (h === ck) return; ck = h; $$('.ln.cur [data-a]', r).forEach((n) => { const a = +n.dataset.a; n.classList.toggle('hit1', a <= b && b < a + (DU() && ((a % 2 === 1) || a % 1) ? 0.5 : 1)); });
        const now = chordAt(b), nx = AG.nextChange(b), gn = $('#gn', r), gx = $('#gx', r);
        if (gn.dataset.c !== now.chord) { gn.dataset.c = now.chord; gn.innerHTML = grid(now.chord, m ? 108 : 200, { inst: 'ukulele' }).html; }
        const id = nx ? nx.chord + nx.beat : ''; if (gx.dataset.c !== id) { gx.dataset.c = id; const z = m ? 92 : 124; gx.innerHTML = nx ? grid(nx.chord, z, { inst: 'ukulele' }).html : ''; $$('.cue', r).forEach((n) => n.remove()); const el = nx && $(`[data-c="${nx.beat}"].ch`, r); if (el) { el.insertAdjacentHTML('beforeend', `<svg class="mk blue cue" width="10" height="10" style="left:0;top:0">${loop(c * 0.16, c * 0.18, c * 0.32, c * 0.27, nx.beat, m ? 2.6 : 3.6)}</svg>`); redraw(el); } }
        $('#cnt', r).textContent = nx ? `再 ${Math.ceil(nx.beat - Math.floor(b))} 拍換 ${nx.chord}` : `${now.chord} 唱到最後`;
      } };
  };

  /* result: the same score, marked */
  const tally = () => { const r = res(); return `<div class="tally"><span>準<b>${r.ok}</b></span><span>早<b>${r.early}</b></span><span>晚<b>${r.late}</b></span></div>`; };
  const noteBlock = (extra = '') => `<p class="hand note">${res().advice}</p>${extra}`;
  VIEW.pianoResult = () => {
    const { W, H } = area(), m = phone(), L = m ? 8 : 64, w = W - 2 * L, pd = m ? 12 : 56, pw = w - pd * 2, s = m ? pw / 33 : Math.min(pw / 88, (H - 200) / 47), sc = pianoScore({ w: pw, s, per: m ? 2 : 4, marks: true, hands: 'both' });
    return { html: `<section class="sheet" style="left:${L}px;width:${w}px;top:${m ? 0 : 8}px;bottom:-12px"><div class="in scrolls"><div style="padding:${m ? '14px 12px 40px' : '24px 56px 30px'}"><div style="display:flex;${m ? 'flex-direction:column;gap:6px' : 'justify-content:space-between;align-items:flex-start;gap:48px'};margin-bottom:${m ? 8 : 6}px"><div style="flex:none"><div class="head"><h1>歡樂頌</h1><span class="demo">原型示意資料</span></div>${tally()}</div><div style="max-width:21em">${noteBlock()}<p class="hint">每小節右下角是熟練度，打勾就是熟了。</p></div></div>${sc.html}</div></div></section>`, ready(r) { $$('.marks', r).forEach(redraw); } };
  };
  VIEW.guitarResult = () => {
    if (S.song === 'ode') return tabResult();
    const { W, H } = area(), m = phone(), L = m ? 8 : 64, w = W - 2 * L, pd = m ? 16 : 56, side = m ? 0 : 300, pw = w - pd * 2 - side, rows = m ? [[0, 1], [2, 3], [4, 5], [6, 7], [8, 9], [10, 11], [12, 13]] : [[0, 1], [2, 3, 4, 5], [6, 7, 8, 9], [10, 11, 12, 13]], s = m ? 7.6 : Math.min(12, (H - 150) / 48);
    const c = chart({ w: pw, s, rows, bw: pw / (m ? 2 : 4), gapY: m ? 20 : Math.max(s * 2, (H - 130) / 4 - 8.4 * s - 8), marks: true }), z = m ? 100 : 122;
    const swap = `<div style="display:flex;align-items:center;gap:6px;margin-top:${m ? 4 : 22}px">${grid('C', z, { inst: 'guitar' }).html}<svg class="red" width="44" height="30">${stroke(2, 14, 40, 12, 6, 4, -5)}${stroke(28, 3, 41, 12, 7, 4, 0)}${stroke(41, 12, 29, 23, 8, 4, 0)}</svg>${grid('G', z, { inst: 'guitar' }).html}</div>`;
    const aside = noteBlock(swap);
    return { html: `<section class="sheet" style="left:${L}px;width:${w}px;top:${m ? 0 : 8}px;bottom:-12px"><div class="in scrolls"><div style="padding:${m ? '14px 16px 40px' : '26px 56px 30px'}"><div class="head"><h1>小星星</h1><span class="demo">原型示意資料</span></div>${m ? tally() + aside + `<div style="margin-top:20px">${c.html}</div>` : `<div style="display:grid;grid-template-columns:${pw - 40}px 1fr;gap:40px;margin-top:18px"><div style="width:${pw}px">${c.html}</div><div style="padding-left:40px">${tally()}<div style="height:22px"></div>${aside}</div></div>`}</div></div></section>`, ready(r) { $$('.marks', r).forEach(redraw); } };
  };
  const tabResult = () => {
    const { W, H } = area(), m = phone(), L = m ? 8 : 64, w = W - 2 * L, pd = m ? 12 : 56, pw = w - pd * 2, n = S.instrument === 'guitar' ? 6 : 4, s = m ? 9 : 10.5, t = m ? 20 : Math.min(21, ((H - 180) / 2 - 11.4 * s) / (n + 2)), sc = tabScore({ w: pw, inst: S.instrument, s, t, per: m ? 2 : 4, both: !m, marks: true, gap: 1.2 });
    return { html: `<section class="sheet" style="left:${L}px;width:${w}px;top:${m ? 0 : 8}px;bottom:-12px"><div class="in scrolls"><div style="padding:${m ? '14px 12px 40px' : '24px 56px 30px'}"><div style="display:flex;${m ? 'flex-direction:column;gap:6px' : 'justify-content:space-between;align-items:flex-start;gap:48px'};margin-bottom:10px"><div style="flex:none"><div class="head"><h1>歡樂頌</h1><span class="demo">原型示意資料</span></div>${tally()}</div><div style="max-width:21em">${noteBlock()}</div></div>${sc.html}</div></div></section>`, ready(r) { $$('.marks', r).forEach(redraw); } };
  };
  VIEW.ukuleleResult = () => {
    if (S.song === 'ode') return tabResult();
    const { W, H } = area(), m = phone(), c = m ? 42 : Math.min(62, (H - 118) / 12.7), w = m ? W - 16 : 8 * c + 580, L = m ? 8 : (W - w) / 2, lh = c * 2.16, px = m ? 7 : 60;
    let mk = ''; const spot = (b) => [((b - 8) % 8) * c, Math.floor((b - 8) / 8) * lh];
    MARKS.ukulele.late.forEach((b, i) => { const [x, y] = spot(b); mk += `<g class="red">${loop(x - c * 0.04, y + c * 0.84, c * 2.16, c * 1.0, i + 33, m ? 3.4 : 4.4)}</g>` + write('晚', x + c * 0.45, y + c * 0.44, m ? 18 : 24, 'lead', 'start'); });
    MARKS.ukulele.early.forEach((b) => { const [x, y] = spot(b); mk += write('早', x + c * 0.5, y + c * 0.4, m ? 18 : 24, 'blue', 'start'); });
    let ls = ''; for (let i = 0; i < 6; i++) ls += songLine(i, c, 'div');
    return { html: `<section class="sheet" style="left:${L}px;width:${w}px;top:${m ? 0 : 8}px;bottom:-12px"><div class="in scrolls"><div style="padding:${m ? '14px 7px 40px' : '26px 60px 20px'}"><div class="head"><h1>小星星</h1><span class="demo">原型示意資料</span></div>${m ? tally() + noteBlock() : ''}<div style="display:flex;gap:56px;margin-top:${m ? 14 : 8}px"><div class="song" style="--c:${c}px;position:relative;color:var(--ink);flex:none">${ls}<svg class="mk marks" width="10" height="10" style="left:0;top:0">${mk}</svg></div>${m ? '' : `<div>${tally()}<div style="height:26px"></div>${noteBlock()}<div style="display:flex;gap:24px;margin-top:26px">${grid('F', 120, { inst: 'ukulele' }).html}${grid('C', 120, { inst: 'ukulele' }).html}</div></div>`}</div></div></div></section>`,
      ready(r) { $$('.ln', r).forEach((n) => { n.style.color = 'inherit'; }); $$('.marks', r).forEach(redraw); } };
  };

  /* ---------- chrome ---------- */
  const IC = { play: '<path d="M7 4.500v15l12-7.500z" fill="currentColor"/>', pause: '<path d="M8 5v14M16 5v14" stroke-width="4" stroke-linecap="butt"/>', out: '<path d="M6 6l12 12M18 6 6 18"/>', set: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.500"/><circle cx="8" cy="17" r="2.500"/>', menu: '<path d="M4 7h16M4 12h16M4 17h16"/>' };
  const ic = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`;
  const bpm = () => Math.round(SONGS[S.song].bpm * S.speed);
  const pick = (k, cur, opts) => `<div class="pick">${opts.map(([v, t]) => `<button data-do="${k}:${v}" aria-pressed="${v === cur}">${t}</button>`).join('')}</div>`;
  const HANDS = [['both', '雙手'], ['right', '右手'], ['left', '左手']];
  const tempo = () => `<div class="tempo" role="group" aria-label="速度"><button data-do="slow" aria-label="慢一點">−</button><output id="bpm">${bpm()} 拍</output><button data-do="fast" aria-label="快一點">＋</button></div>`;
  function bar() {
    const b = $('#bar'), k = S.screen, go = (t, d) => `<button class="go" data-do="${d}">${ic('play')}${t}</button>`, sett = `<button class="wi" data-do="more" aria-label="練習設定" aria-expanded="false">${ic('set')}<span class="wl">設定</span></button>`;
    if (k === 'home') { const at = stopAt(), n = barOf(at) + 1; b.innerHTML = go(at ? (S.instrument === 'ukulele' && S.song === 'twinkle' ? '從這句接著唱' : `從第 ${n} 小節接著彈`) : '開始彈', 'resume') + (at ? `<button data-do="top">從頭${phone() ? '' : '開始'}</button>` : '') + `<span class="sp"></span>${phone() ? '<span class="brk2"></span>' : ''}<button data-do="entry">換練法</button>${phone() ? '<span class="sp"></span>' : ''}${tempo()}`; }
    else if (k === 'entry') b.innerHTML = S.instrument === 'piano' ? go('開始', 'start') + `<span class="sp"></span>${phone() ? tempo() + '<span class="brk2"></span>' : ''}${pick('hands', S.hands, HANDS)}${phone() ? '' : tempo()}` : `<button data-do="home">回到上次的譜</button><span class="sp"></span>${tempo()}`;
    else if (k === 'result') b.innerHTML = go('再練一次', 'again') + `<button data-do="againslow">放慢再練</button><span class="sp"></span><button data-do="home">回到譜</button>`;
    else {
      const n = nBars(), ticks = Array.from({ length: n + 1 }, (_, i) => `<line x1="${(i / n) * 100}%" x2="${(i / n) * 100}%" y1="${i % 4 && i !== n ? 17 : 12}" y2="${i % 4 && i !== n ? 27 : 32}" stroke="#8c9ab3" stroke-width="1.500"/>`).join('');
      b.innerHTML = `<button data-do="exit" class="wi" aria-label="離開練習">${ic('out')}<span class="wl">離開</span></button><button class="go round" id="pp" data-do="toggle"></button><button class="stat" data-do="prep" title="重新設定聲音來源"><i></i><span id="st"></span></button><div class="pos"><output id="bn"></output><div class="scrub"><svg><line x1="0" x2="100%" y1="22" y2="22" stroke="#8c9ab3" stroke-width="1.500"/>${ticks}<line id="done" x1="0" x2="0" y1="22" y2="22" stroke="#fff" stroke-width="4"/><circle id="knob" cy="22" r="8" fill="#fff"/></svg><input type="range" id="rg" min="0" max="${SONGS[S.song].total - 1}" step="1" aria-label="樂曲位置，以拍計"></div></div><span class="brk"></span>${tempo()}${sett}`;
    }
  }
  function status() {
    const p = $('#pp'); if (p) { const on = S.playing; if (p.dataset.on !== String(on)) { p.dataset.on = on; p.innerHTML = ic(on ? 'pause' : 'play'); p.setAttribute('aria-label', on ? '暫停' : '播放'); } $('#st').textContent = AG.statusText(); $('.stat i').classList.toggle('live', ['mic', 'midi'].includes(S.input[S.instrument])); }
    const o = $('#bpm'); if (o) o.textContent = `${bpm()} 拍`;
  }
  function head() {
    $('#top').innerHTML = `<div class="logo"><img src="brandmark.svg" alt="" width="32" height="32"><span>Arpeglow</span></div><nav id="nav" aria-label="主要頁面">${NAV[S.instrument].map((t, i) => `<button data-do="nav:${t}" ${i ? '' : 'aria-current="page"'}>${t}</button>`).join('')}</nav><div id="parts" role="group" aria-label="樂器">${Object.keys(LABEL).map((i) => `<button data-do="inst:${i}" aria-pressed="${i === S.instrument}">${LABEL[i]}</button>`).join('')}</div><button id="menu" data-do="menu" aria-label="選單" aria-expanded="false">${ic('menu')}</button>`;
  }
  function more() {
    const p = S.instrument === 'piano', row = (t, h) => `<div><dt>${t}</dt><dd>${h}</dd></div>`;
    $('#more').innerHTML = `<h2>練習設定</h2><dl>${p ? row('練法', pick('mode', S.mode, [['learn', '學（等待）'], ['test', '考（節奏）']])) + row('手', pick('hands', S.hands, HANDS)) : S.song === 'twinkle' ? row('刷法', pick('strum', S.strum, [['D D D D', '每拍往下'], ['D DU D DU', '下、下上']])) : ''}${row('速度', pick('speed', String(S.speed), [['0.6', '六成'], ['0.8', '八成'], ['1', '原速']]))}${row('伴奏聲音', pick('sound', String(S.sound), [['true', '開'], ['false', '關']]))}</dl><div class="row"><button class="act" data-do="rewind">從頭開始</button><button class="act" data-do="more">關閉</button></div>`;
  }
  const openMore = (on) => { const m = $('#more'); if (on) more(); m.classList.toggle('open', on); m.inert = !on; $('#bar [data-do=more]')?.setAttribute('aria-expanded', on); };

  /* ---------- prepare: a slip laid on the score ---------- */
  let step = 0;
  const MIC = '我們要聽得到你彈的聲音。聲音只在這台裝置上即時分析，不錄音、不上傳。';
  function strings() { const X = [40, 104, 168, 232, 296, 360], nm = ['E', 'A', 'D', 'G', 'B', 'E']; return `<svg class="strs" viewBox="0 0 400 128" role="button" tabindex="0" data-do="hear" aria-label="彈第 6 弦"><rect width="150" height="128" x="-35" fill="transparent"/>${X.map((x, i) => `<g class="${i ? 'off' : ''}" ${i ? '' : 'id="s6"'}>${line(x, 22, x, 128, 5.500 - i * 0.75, '')}<text x="${x}" y="13" text-anchor="middle" style="font:700 15px var(--ui)">${nm[i]}</text></g>`).join('')}<g class="blue">${loop(40, 66, 27, 40, 5, 3.4)}</g><text x="84" y="76" class="pt blue" font-size="0"></text></svg>`; }
  function ukeStaff() { const s = 9, T = 26, w = 400, ps = [S.ukeG === 'low' ? 55 : 67, 60, 64, 69]; return svg(w, 108, staff(0, T, w, s) + gl('gClef', 6, T + 3 * s, s) + ps.map((p, i) => noteSvg({ pitch: p, beats: 1, stem: true }, 78 + i * 88, T + 4 * s, s, 'R', null, 'u').replace('class="nt"', `class="nt${i ? '' : ' blue'}"`)).join('') + `<g class="blue">${loop(84, T + 4 * s - ((dia(ps[0]) - dia(64)) * s) / 2, 20, 17, S.ukeG === 'low' ? 3 : 8, 3)}</g>`, 'strs', '四條空弦的音高'); }
  function prep() {
    const v = $('#veil'), on = S.prepareOpen, i = S.instrument; v.classList.toggle('open', on); v.inert = !on; $('#app').inert = on; if (!on) return;
    const x = `<button class="x" data-do="shut" aria-label="關閉">${ic('out')}</button>`, watch = `<button class="txt" data-do="fin:watch">只看不判定</button>`; let h;
    if (i === 'piano') h = step === 1 ? `<h1 id="prep-t">讓我們聽見琴聲</h1><p>${MIC}</p><div class="row"><button class="act solid" data-do="fin:mic">開啟麥克風</button><button class="txt" data-do="step:0">換別的方式</button></div>` : `<h1 id="prep-t">你要用什麼彈</h1><div class="src">${[['fin:midi', 'MIDI 琴', '用 USB 線接上，音最準'], ['step:1', '麥克風', '放在琴旁邊，聽你彈'], ['fin:screen', '螢幕與電腦鍵盤', '試彈，不計分']].map(([d, t, p], k) => `<button data-do="${d}">${[svg(84, 52, staff(2, 0, 0, 1) + Array.from({ length: 7 }, (_, q) => `<rect class="kw" x="${q * 12}" y="6" width="12" height="40"/>`).join('') + [0, 1, 3, 4, 5].map((q) => `<rect class="kb" x="${q * 12 + 8.500 + [-1, 1, 0, -1, 0, 1][q]}" y="6" width="7" height="25"/>`).join('')), svg(84, 52, `<rect class="kb" x="33" y="3" width="18" height="29" rx="9"/><path d="M26 21v4a16 16 0 0 0 32 0v-4M42 41v9M33 50h18" fill="none" stroke="#33405a" stroke-width="2.500"/>`), svg(84, 52, ['A', 'S', 'D'].map((c, q) => `<rect class="kw" x="${q * 28 + 1}" y="13" width="25" height="28" rx="3"/><text x="${q * 28 + 13.500}" y="32" text-anchor="middle" style="font:700 15px var(--ui)">${c}</text>`).join(''))][k]}<span><b>${t}</b><small>${p}</small></span></button>`).join('')}</div>`;
    else if (i === 'guitar') h = step === 1 ? `<h1 id="prep-t">彈一下最粗的第 6 弦</h1>${strings()}<p class="hint">原型不會真的收音，點一下圈起來的那條弦代替。</p><div class="row">${watch}</div>` : `<h1 id="prep-t">讓我們聽見你的吉他</h1>${pick('gt', S.guitarType, [['acoustic', '木吉他'], ['electric', '電吉他']])}<p>${S.guitarType === 'acoustic' ? '把裝置放在音孔前面，大約一個手臂的距離。' : '音箱開小聲，裝置放在音箱旁邊。'}${MIC}</p><div class="row"><button class="act solid" data-do="step:1">開啟麥克風</button>${watch}</div>`;
    else h = `<h1 id="prep-t">${step === 1 ? '彈一下第 4 弦' : '你的第 4 弦是哪一種'}</h1>${step === 1 ? '' : pick('ug', S.ukeG, [['high', '高音 G'], ['low', '低音 G']])}${ukeStaff()}<div class="tunes">${['G', 'C', 'E', 'A'].map((n, k) => `<button data-do="tune:${k}" aria-label="第 ${4 - k} 弦 ${n}，聽參考音"><b>${n}</b><small>${4 - k} 弦</small></button>`).join('')}</div>${step === 1 ? `<p class="hint">原型不會真的收音，點上面的 G 代替。</p><div class="row">${watch}</div>` : `<p>每次開始前都先調音，尼龍弦很容易跑掉。點弦名聽參考音。</p><p class="hint">${MIC}</p><div class="row"><button class="act solid" data-do="step:1">開啟麥克風</button>${watch}</div>`}`;
    const p = $('#prep'), had = p.contains(document.activeElement), act = document.activeElement?.dataset?.do; p.innerHTML = x + h; (had && $(`[data-do="${act}"]`, p) || $('.act.solid,.src button,.strs[tabindex],.tunes button', p))?.focus({ preventScroll: true, focusVisible: false });
  }

  /* ---------- wiring ---------- */
  const waiting = () => S.instrument === 'piano' && S.screen === 'play' && S.mode === 'learn' && S.input.piano === 'screen';
  let toastT; const toast = (t) => { const n = $('#toast'); n.textContent = t; n.classList.add('open'); clearTimeout(toastT); toastT = setTimeout(() => n.classList.remove('open'), 2200); };
  let view, key = '', pending = null, shown = '', prepKey = '';
  function build() {
    const root = $('#desk'), old = $('.sheet,.stage', root)?.getBoundingClientRect(), was = shown; document.body.dataset.screen = S.screen; document.body.dataset.inst = S.instrument; openMore(false); head(); bar();
    const cap = S.screen[0].toUpperCase() + S.screen.slice(1); view = VIEW[S.instrument + cap](); root.innerHTML = view.html; view.ready?.(root); shown = S.instrument + S.screen;
    // the sheet is pulled closer when practice starts, and laid back down after
    const now = $('.sheet,.stage', root), a = now.getBoundingClientRect(); if (!still && !S.frozen && old && was !== shown && was.startsWith(S.instrument)) now.animate([{ transform: `translate(${old.x - a.x}px,${old.y - a.y}px) scale(${old.width / a.width},${Math.min(1, old.height / a.height)})`, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }], { duration: 320, easing: 'cubic-bezier(.3,.8,.3,1)' });
  }
  const viewKey = () => [S.instrument, S.screen, S.song, S.mode, S.hands, S.strum, S.input[S.instrument], innerWidth, innerHeight].join();
  function frame() {
    if (S.screen !== 'play') return; const now = Math.max(0, S.beat); // the shared clock can dip a hair below 0 on its first frame
    view.frame?.(now, $('#desk')); const p = now / SONGS[S.song].total, k = $('#knob'); if (!k) return;
    k.setAttribute('cx', p * 100 + '%'); $('#done').setAttribute('x2', p * 100 + '%'); const n = barOf(now) + 1, o = $('#bn'); if (o.dataset.n !== String(n)) { o.dataset.n = n; o.textContent = `第 ${n} 小節，共 ${nBars()}`; }
    const rg = $('#rg'), v = String(Math.floor(now)); if (rg.value !== v) { rg.value = v; rg.setAttribute('aria-valuetext', `第 ${n} 小節第 ${(Math.floor(S.beat) % 4) + 1} 拍`); }
  }
  function doPlay() { if (S.playing) return; if (S.prepared[S.instrument] && S.beat > 0) S.beat = Math.max(0, S.beat - 1e-4); AG.play(); } // step back a hair so the note under the playhead sounds
  const startAt = (beat, song = S.song) => { pending = { beat }; AG.go(S.instrument, 'play', song); };
  const leave = () => { LAST[S.instrument] = { song: S.song, beat: barOf(S.beat) * 4 }; AG.go(S.instrument, 'home', S.song); };
  AG.on(() => {
    const k = viewKey(); if (k !== key) { key = k; build(); frame(); } status(); const pk = [S.prepareOpen, S.instrument, S.guitarType, S.ukeG, step].join(); if (!S.prepareOpen) step = 0; if (pk !== prepKey) { prepKey = pk; prep(); }
    if (S.screen === 'result') LAST[S.instrument] = { song: S.song, beat: barOf(res().focusBeat) * 4 };
    if (pending && S.screen === 'play') { const p = pending; pending = null; setTimeout(() => { AG.seek(p.beat); waiting() ? status() : doPlay(); }, still ? 0 : 340); }
  });
  AG.onFrame(frame);
  // up strokes: the shared clock only strums on the beat
  let lastB = 0; AG.onFrame((b) => { if (S.playing && S.song === 'twinkle' && DU() && b > lastB && b - lastB < 0.4) { const h = Math.floor(b - 0.5) + 0.5; if (h > lastB && h <= b && h % 2 === 1.5) AG.strum(chordAt(b).chord, true); } lastB = b; });

  const DO = {
    nav: (t) => { $('#nav').classList.remove('open'); if (t !== '練習') toast('原型沒有做這一頁'); else if (S.screen !== 'home') AG.go(S.instrument, 'home', LAST[S.instrument].song); },
    inst: (i) => AG.go(i, S.screen === 'entry' ? 'entry' : 'home', LAST[i].song), menu: () => { const o = $('#nav').classList.toggle('open'); $('#menu').setAttribute('aria-expanded', o); },
    resume: () => startAt(stopAt()), top: () => startAt(0), entry: () => AG.go(S.instrument, 'entry', S.song), home: () => AG.go(S.instrument, 'home', LAST[S.instrument].song), start: () => startAt(0),
    open: (s) => AG.go(S.instrument, 'home', s), play: (s) => startAt(0, s), part: (k) => { AG.S.mode = k === 'exam' ? 'test' : 'learn'; AG.S.hands = k === 'exam' ? 'both' : k; startAt(0); },
    exit: leave, toggle: () => (S.playing ? AG.pause() : doPlay()), prep: () => { step = 0; AG.openPrepare(); }, more: () => openMore(!$('#more').classList.contains('open')), rewind: () => { openMore(false); AG.seek(0); },
    slow: () => speed(S.speed - 0.1), fast: () => speed(S.speed + 0.1), speed: (v) => { speed(+v); }, sound: (v) => { AG.set({ sound: v === 'true' }); more(); },
    mode: (v) => keep(() => AG.set({ mode: v })), hands: (v) => keep(() => AG.set({ hands: v })), strum: (v) => keep(() => AG.set({ strum: v })),
    again: () => startAt(res().focusBeat - (res().focusBeat % 4)), againslow: () => { AG.S.speed = 0.7; startAt(res().focusBeat - (res().focusBeat % 4)); },
    shut: () => AG.set({ prepareOpen: false }), step: (n) => { step = +n; AG.set({}); }, gt: (v) => AG.set({ guitarType: v }), ug: (v) => AG.set({ ukeG: v }),
    tune: (k) => { AG.pluck(OPEN.ukulele[k] - (+k === 0 && S.ukeG === 'low' ? 12 : 0), { nylon: true }); if (step === 1 && +k === 0) setTimeout(() => DO.fin('mic'), 500); },
    hear: () => { AG.pluck(40); $('#s6').classList.add('ring'); setTimeout(() => DO.fin('mic'), 650); }, fin: (v) => { if (!S.prepareOpen) return; AG.finishPrepare(v, false); toast({ midi: '琴接好了', mic: '聽到了，開始', screen: '試彈，不計分', watch: '只看不判定' }[v]); if (!waiting()) doPlay(); },
  };
  const speed = (v) => { AG.set({ speed: Math.round(Math.max(0.4, Math.min(1.3, v)) * 10) / 10 }); if ($('#more').classList.contains('open')) more(); };
  const keep = (f) => { const open = $('#more').classList.contains('open'), act = document.activeElement?.dataset?.do, b = S.beat, p = S.playing; f(); if (open) openMore(true); if (act) $(`${open ? '#more ' : ''}[data-do="${act}"]`)?.focus({ preventScroll: true }); };
  document.addEventListener('click', (e) => {
    const f = e.target.closest('[data-from]'); if (f && !e.target.closest('[data-do]')) { const b = +f.dataset.from; return S.screen === 'play' ? (AG.seek(b), S.playing && (S.beat -= 1e-4)) : startAt(b); }
    const d = e.target.closest('[data-do]'); if (!d) { if (!e.target.closest('#more')) openMore(false); if (!e.target.closest('#nav')) $('#nav')?.classList.remove('open'); return; } const [k, v] = d.dataset.do.split(/:(.*)/); if (k !== 'more' && !e.target.closest('#more') && !['slow', 'fast'].includes(k)) openMore(false); DO[k](v); if (e.detail && d.closest('#bar')) document.activeElement?.blur(); // after a mouse or touch press, Space belongs to play again
  });
  $('#bar').addEventListener('input', (e) => { if (e.target.id === 'rg') AG.seek(+e.target.value); });
  const KEYS = { a: 60, w: 61, s: 62, e: 63, d: 64, f: 65, t: 66, g: 67, y: 68, h: 69 };
  function press(p) {
    AG.piano(p); if (!waiting() || S.playing) return; const want = S.hands === 'left' ? SONGS.ode.left.filter((e) => S.beat >= e.beat && S.beat < e.beat + e.beats) : [AG.current()]; if (!want.some((e) => e?.pitch === p)) { toast('再看一次，紙上圈黑的是哪個音'); return; }
    const nx = (S.hands === 'left' ? SONGS.ode.left : SONGS.ode.melody).find((e) => e.beat > S.beat); if (nx) AG.seek(nx.beat); else AG.go('piano', 'result', 'ode');
  }
  $('#desk').addEventListener('pointerdown', (e) => { const k = e.target.closest('[data-k]'); if (k) press(+k.dataset.k); });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (S.prepareOpen) DO.shut(); else if ($('#more').classList.contains('open')) openMore(false); else if (S.screen === 'play') leave(); return; }
    if (S.prepareOpen) { if ((e.key === ' ' || e.key === 'Enter') && e.target.dataset?.do === 'hear') { e.preventDefault(); DO.hear(); } return; }
    const g = e.target.closest?.('g[data-from]'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); g.dispatchEvent(new MouseEvent('click', { bubbles: true })); return; }
    if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); if (S.screen === 'play') DO.toggle(); else if (S.screen === 'home') DO.resume(); return; }
    const p = KEYS[e.key.toLowerCase()] - (S.hands === 'left' ? 12 : 0); if (p && !e.repeat && !e.ctrlKey && !e.metaKey && S.instrument === 'piano' && S.screen === 'play') press(p);
  });
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => AG.set({}), 120); });
  AG.start();
})();

/* Engraving: Bravura outlines, the pencil, and one renderer per kind of document (grand staff, TAB, chord chart, lyric sheet). */
(() => {
  const { S, SONGS, SHAPES, OPEN, POS, RESULT } = AG;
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

  /* ---------- verdicts: a word, a shape and a colour, the same everywhere. A red loop is never a verdict, it only means 練這裡 ---------- */
  const WORD = { ok: '準', early: '早', late: '晚', miss: '漏掉' };
  function verdictMark(kind, x, y, z) { // x = left edge, y = middle
    const k = z * 0.3, c = x + z * 0.4, sw = R(Math.max(2, z * 0.11));
    const shape = { ok: `<path class="vs" d="M${R(c - k)} ${R(y)}l${R(k * 0.7)} ${R(k * 0.8)}L${R(c + k)} ${R(y - k * 0.8)}" stroke-width="${sw}"/>`, miss: `<path class="vs" d="M${R(c - k * 0.8)} ${R(y - k * 0.8)}L${R(c + k * 0.8)} ${R(y + k * 0.8)}M${R(c + k * 0.8)} ${R(y - k * 0.8)}L${R(c - k * 0.8)} ${R(y + k * 0.8)}" stroke-width="${sw}"/>`,
      early: `<path class="vf" d="M${R(c - k)} ${R(y)}L${R(c + k * 0.7)} ${R(y - k)}V${R(y + k)}Z"/>`, late: `<path class="vf" d="M${R(c + k)} ${R(y)}L${R(c - k * 0.7)} ${R(y - k)}V${R(y + k)}Z"/>` }[kind];
    const plate = S.screen === 'play' ? `<rect class="plate" x="${R(x - 1)}" y="${R(y - z * 0.6)}" width="${R(markW(kind, z) + 2)}" height="${R(z * 1.2)}"/>` : ''; // never straight on the instrument tint
    return `<g class="v v-${kind}">${plate}${shape}<text x="${R(x + z * 0.86)}" y="${R(y + z * 0.37)}" font-size="${R(z)}">${WORD[kind]}</text></g>`;
  }
  const markW = (kind, z) => z * (0.9 + WORD[kind].length);
  // written marks along a system; one that would touch its neighbour drops to a second line
  function marksAt(list, X, y, z) { let end = -1e9; return list.map(([b, kind]) => { const x = X(+b) - z * 0.3, low = x < end + 4, h = low ? z * 1.12 : 0; if (!low) end = x + markW(kind, z); return `<g data-m="${b}">${verdictMark(kind, x, y + h, z)}</g>`; }).join(''); }
  const marksIn = (r, from, to) => Object.entries(r.marks).filter(([b]) => +b >= from && +b < to).sort((a, b) => a[0] - b[0]);
  const here = (x, y, z = 24, anchor = 'start') => write('練這裡', x, y, z, 'red', anchor);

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
  function pianoScore({ w, s, per, from = false, marks = false, gap = 2.2, hands = S.hands, fing = true }) {
    const { melody, left } = SONGS.ode, H = (fing ? 24.2 : 20.4) * s, step = H + gap * s, sys = systems(8, per, s * 1.5, w - s * 1.5, s * 3.6, s * 5.9, s * 1.7);
    const T = (fing ? 3.9 : 2.6) * s, B = T + 4 * s + 7.6 * s; // top lines of the two staves
    let o = '<g class="under"></g>';
    sys.forEach((y) => {
      const x = s * 1.5; let g = `<rect class="wash" data-w="${y.i}" y="${R(s * 0.6)}" height="${R(H - s * 1.2)}" width="0"/>`;
      g += staff(x, T, y.r - x, s) + staff(x, B, y.r - x, s) + brace(x - s * 0.35, T, B + 4 * s, s) + line(x, T, x, B + 4 * s, s * 0.16, 'bl') + '<!--ph-->';
      g += `<g class="clefs">${gl('gClef', x + s * 0.55, T + 3 * s, s) + gl('fClef', x + s * 0.55, B + s, s)}</g>`;
      if (!y.b0) [T, B].forEach((t) => { g += gl('timeSig4', x + s * 3.7, t + s, s) + gl('timeSig4', x + s * 3.7, t + 3 * s, s); });
      for (let k = 0; k < y.n; k++) {
        const r = y.l + (k + 1) * y.bw; g += y.b0 + k === 7 ? finalBar(r, T, B + 4 * s, s) : line(r, T, r, B + 4 * s, s * 0.16, 'bl');
        g += `<text class="bn" x="${R(y.l + k * y.bw - (k ? s * 0.3 : 0))}" y="${R(T - s * 0.75)}">${y.b0 + k + 1}</text>`;
      }
      const inn = (e) => barOf(e.beat) >= y.b0 && barOf(e.beat) < y.b0 + y.n;
      melody.forEach((e, i) => { if (inn(e)) g += noteSvg(e, y.X(e.beat), T + 4 * s, s, 'R', fing && T - 2.35 * s, 'R' + i); });
      left.forEach((e, i) => { if (inn(e)) { const low = i % 2 === 0; g += noteSvg({ ...e, stem: e.beat === 28 }, y.X(e.beat), B + 4 * s, s, 'L', fing && B + (low ? 7.75 : 5.65) * s, 'L' + i, e.beat === 30 ? s * 1.15 : 0); } });
      if (marks) g += `<g class="marks">${pianoMarks(y, s, T, B)}</g>`;
      g = g.replace('<!--ph-->', () => `<g class="ph" data-p="${y.i}" style="visibility:hidden">${line(0, T - s * 0.5, 0, B + 4.6 * s, Math.max(2, s * 0.17), 'ph')}<path class="phc" d="M${R(-s * 0.55)} ${R(T - s * 1.35)}H${R(s * 0.55)}L0 ${R(T - s * 0.35)}Z"/></g>`);
      g += `<g class="nx blue" data-x="${y.i}" style="visibility:hidden">${loop(0, 0, s * 1.75, s * 1.55, 4 + y.i, s * 0.26)}</g><g class="nx blue" data-xl="${y.i}" style="visibility:hidden">${loop(0, 0, s * 1.9, s * 2.5, 9 + y.i, s * 0.26)}</g>`;
      g += bars(y, 0, H, from);
      o += `<g transform="translate(0 ${R(y.i * step)})">${g}</g>`;
    });
    const h = sys.length * step - gap * s;
    return { html: svg(w, h, o), h, H, step, sys, s, T, B, yR: (p) => T + 4 * s - ((dia(p) - dia(64)) * s) / 2, yL: (p) => B + 4 * s - ((dia(p) - dia(43)) * s) / 2 };
  }
  function pianoMarks(y, s, T, B) {
    const z = Math.max(16, s * 1.7); let o = marksAt(marksIn(RESULT.piano, y.b0 * 4, (y.b0 + y.n) * 4), y.X, T + 6.7 * s, z);
    if (S.screen !== 'result') return o;
    if (y.b0 + y.n === 8) o += `<g class="red">${loop((y.X(28) + y.X(30)) / 2 + s * 1.1, T + 3.2 * s, (y.X(30) - y.X(28)) / 2 + s * (phone() ? 2.8 : 4.4), s * 7.7, 41, s * 0.36)}</g>` + here(y.X(28) - s * 3.4, T - s * 4, Math.max(20, s * 2), 'end');
    RESULT.piano.sections.forEach((v, i) => { if (i < y.b0 || i >= y.b0 + y.n) return; const x = y.l + (i - y.b0 + 1) * y.bw - s * 0.8; o += v === 1 ? `<g class="lead">${tick(x - s * 2, B + 6.4 * s, s * 1.5, i + 2)}</g>` : write(Math.round(v * 100), x, B + 7.7 * s, z, 'lead', 'end'); });
    return o;
  }

  /* ---------- slim keyboard, equal white keys, black keys off centre the way real ones are ---------- */
  function keyboard(w, h, lo, hi, tap) {
    const whites = []; for (let p = lo; p <= hi; p++) if (![1, 3, 6, 8, 10].includes(p % 12)) whites.push(p);
    const kw = w / whites.length, off = { 1: -0.1, 3: 0.1, 6: -0.13, 8: 0, 10: 0.13 }; let a = '', b = '';
    const at = (p) => (tap ? ` data-k="${p}"` : ''), fs = Math.min(20, kw * 0.7);
    whites.forEach((p, i) => { const x = i * kw; a += `<rect class="kw"${at(p)} data-key="${p}" x="${R(x + 0.5)}" y="0" width="${R(kw - 1)}" height="${h}"/>`; if (p % 12 === 0) a += `<text class="kl" data-l="${p}" x="${R(x + kw / 2)}" y="${h - 9}">${p === 60 && kw > 42 ? '中央 C' : 'C' + (p / 12 - 1)}</text>`; a += `<text class="kt" data-t="${p}" x="${R(x + kw / 2)}" y="${h - 11}" style="font-size:${R(fs)}px"></text>`;
      if ([0, 2, 5, 7, 9].includes(p % 12) && p + 1 < hi) b += `<rect class="kb" data-key="${p + 1}" x="${R(x + kw + off[(p + 1) % 12] * kw - kw * 0.29)}" y="0" width="${R(kw * 0.58)}" height="${R(h * 0.62)}"/>`; });
    return svg(w, h, a + b, '', '鍵盤，深色是現在要按的鍵，藍框是下一個');
  }

  /* ---------- document 2: TAB, with notation tied above when there is room ---------- */
  function tabScore({ w, inst, s, t, per, both, from = false, marks = false, gap = 1.6, fing = true }) {
    const n = OPEN[inst].length, pos = POS[inst], sys = systems(8, per, s * 0.6, w - s * 0.6, both ? s * 3.6 : t * 1.9, both ? s * 5.9 : t * 3.3, s * 2), x0 = s * 0.6;
    const T = 3 * s, A = both ? T + 4 * s + s * 4.4 : t * 1.5, E = A + (n - 1) * t, F = !fing ? E + t * (both ? 0 : 2.4) : both ? E + t * 1.5 : E + t * 3.4, H = F + t * (marks && fing && n === 4 ? 2.9 : 0.95), step = H + gap * t; let o = '';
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
        if (fing) q += fi ? `<circle class="fc2" fill="none" cx="${R(cx)}" cy="${R(F)}" r="${R(t * 0.5)}"/><text class="ft" x="${R(cx)}" y="${R(F + t * 0.28)}" font-size="${R(t * 0.82)}">${fi}</text>` : `<circle class="hollow" cx="${R(cx)}" cy="${R(F)}" r="${R(t * 0.24)}" stroke-width="${R(Math.max(1.8, t * 0.1))}"/>`;
        g += `<g class="nt tn" data-n="T${i}">${q}</g>`;
      });
      if (marks) {
        const z = Math.max(16, t * 0.9), W = (b) => barOf(b) >= y.b0 && barOf(b) < y.b0 + y.n, low = n === 6 ? A + t * 3.4 : fing ? F + t * 1.25 : E - t * 0.2; let q = marksAt(marksIn(RESULT.tab, y.b0 * 4, (y.b0 + y.n) * 4), y.X, low, z);
        if (S.screen === 'result' && W(28)) q += `<g class="red">${loop((y.X(28) + y.X(30)) / 2 + t * 0.9, (A + E) / 2 + t * 0.1, (y.X(30) - y.X(28)) / 2 + t * 2.4, (E - A) / 2 + t * (n === 6 ? 1.2 : 1.9), 41, 4)}</g>` + here(y.l + y.bw * y.n, top - s * 1.6, 24, 'end');
        g += `<g class="marks">${q}</g>`;
      }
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
  /** the neck itself, any proportion. returns the body, drawn from (0,0); the nut sits at top */
  function neck(chord, inst, gw, gh, { fingers = true, pen = 1 } = {}) {
    const sh = SHAPES[inst][chord], n = sh.frets.length, dx = gw / (n - 1), top = Math.min(dx * 0.95, gh * 0.2), dy = (gh - top) / 4, x0 = 0, y0 = top, r = Math.min(dx * (n === 6 ? 0.42 : 0.33), dy * 0.42), fz = Math.max(12, r * 1.5); let o = '';
    for (let i = 0; i < n; i++) o += line(x0 + i * dx, y0, x0 + i * dx, y0 + 4 * dy, (n === 6 ? 2.4 - i * 0.25 : 1.5) * pen, '');
    for (let f = 1; f <= 4; f++) o += line(x0, y0 + f * dy, x0 + gw, y0 + f * dy, 1.2 * pen, '');
    o += line(x0 - 1.2, y0, x0 + gw + 1.2, y0, Math.max(4, gw * 0.042), '');
    const f1 = sh.fingers.map((f, i) => (f === 1 ? i : -1)).filter((i) => i >= 0);
    if (f1.length > 1) o += `<rect class="d" x="${R(x0 + f1[0] * dx - r)}" y="${R(y0 + (sh.frets[f1[0]] - 0.5) * dy - r)}" width="${R((f1.at(-1) - f1[0]) * dx + 2 * r)}" height="${R(2 * r)}" rx="${R(r)}"/>`;
    sh.frets.forEach((f, i) => {
      const x = x0 + i * dx, q = Math.min(dx, top) * 0.21, yo = y0 - top * 0.45;
      if (f === null) o += line(x - q, yo - q, x + q, yo + q, 2 * pen, '') + line(x - q, yo + q, x + q, yo - q, 2 * pen, '');
      else if (!f) o += `<circle class="o" cx="${R(x)}" cy="${R(yo)}" r="${R(q)}" stroke-width="${2 * pen}"/>`;
      else { const y = y0 + (f - 0.5) * dy; if (!(sh.fingers[i] === 1 && f1.length > 1)) o += `<circle class="d" cx="${R(x)}" cy="${R(y)}" r="${R(r)}"/>`; if (fingers && r > 6.5 && !(f1.length > 1 && i === f1[0])) o += `<text class="fn" x="${R(f1.length > 1 && sh.fingers[i] === 1 ? x0 + ((f1[0] + f1.at(-1)) / 2) * dx : x)}" y="${R(y + fz * 0.36)}" style="font-size:${R(fz)}px">${sh.fingers[i]}</text>`; }
    });
    return o;
  }
  function grid(chord, w, { inst = S.instrument, name = true, dim = false, fingers = true } = {}) {
    const six = SHAPES[inst][chord].frets.length === 6, gw = w * (six ? 0.8 : 0.72), dx = gw / (six ? 5 : 3), gh = dx * (0.95 + 4 * (six ? 1.28 : 0.963)), y = name ? w * 0.36 : 0, h = y + gh + 3;
    const body = `<g class="gr${dim ? ' dim' : ''}">${name ? `<text x="${R(w / 2)}" y="${R(w * 0.27)}" style="font-size:${R(w * 0.34)}px">${chord}</text>` : ''}<g transform="translate(${R((w - gw) / 2)} ${R(y)})">${neck(chord, inst, gw, gh, { fingers })}</g></g>`;
    return { w, h, body, html: svg(w, h, body, '', `${chord} 和弦指法`) };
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
    if (marks) {
      const pad = s * 1.6, z = Math.max(16, s * 1.9), X = (b) => at[barOf(b)].x + pad + ((b % 4) / 4) * (bw - pad);
      o += `<g class="marks">${Object.entries(RESULT.guitar.marks).filter(([b]) => at[barOf(+b)]).map(([b, k]) => `<g data-m="${b}">${verdictMark(k, X(+b) - s * 0.9 + fs * 0.72 + 3, at[barOf(+b)].y - s * 1.9 - (k === 'miss' ? 14 : 0), Math.max(12, Math.min(z, ((bw - pad) / 2 - fs * 0.72 - 6) / markW(k, 1))))}</g>`).join('')}`;
      if (S.screen === 'result') o += [20, 30, 38, 52].map((b, i) => { const c = at[barOf(b)], px = X(b); return `<g class="red">${loop(px - bw * 0.19 + s * 0.4, c.y - s * 0.1, bw * 0.33, s * 4.2, i + 21, 3.6)}</g>`; }).join('') + here(X(20) - bw * 0.5, at[5].y - s * 5.2, Math.max(20, s * 2.2));
      o += '</g>';
    }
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

  window.SCORE = { $, $$, phone, R, still, G, gl, line, svg, staff, brace, finalBar, dia, barOf, brush, loop, stroke, tick, write, redraw, verdictMark, markW, marksAt, marksIn, here, WORD, systems, noteSvg, pianoScore, keyboard, tabScore, follower, neck, grid, EV, chordAt, DU, slashes, chart, arrow, songLine };
})();

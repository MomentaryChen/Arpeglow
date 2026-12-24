/* The big play stage: the page leans in to the bar you are on. One SVG per instrument, laid out from the space it gets.
   Blue wash = what comes next. It is only ever a background, so it can grow behind the current glyph without hiding it:
   the paper that is left is the time that is left. */
(() => {
  const { S, SONGS, OPEN, POS } = AG;
  const { $, $$, phone, R, still, gl, line, svg, brush, loop, write, redraw, verdictMark, markW, pianoScore, keyboard, tabScore, follower, neck, EV, chordAt, DU, chart, arrow, songLine, barOf } = SCORE;
  const clamp = (a, b, c) => Math.max(a, Math.min(c, b)), UI = '"Libre Franklin"', SERIF = '"Noto Serif TC"', ease = (t) => 1 - (1 - t) ** 3;

  /* optical placement: real ink boxes, not the font's em box */
  const cv = document.createElement('canvas').getContext('2d'); let inks = new Map();
  function ink(t, fam) { const k = fam + t; if (!inks.has(k)) { cv.font = `700 200px ${fam}`; const m = cv.measureText(t); inks.set(k, { l: -m.actualBoundingBoxLeft / 200, r: m.actualBoundingBoxRight / 200, a: m.actualBoundingBoxAscent / 200, d: m.actualBoundingBoxDescent / 200, w: m.width / 200 }); } return inks.get(k); }
  /** text whose ink starts at x and sits on base; size is the font size */
  const T = (t, x, base, size, { fam = UI, cls = '', anchor = 'l' } = {}) => { const m = ink(t, fam), dx = anchor === 'l' ? -m.l * size : anchor === 'r' ? -m.r * size : -((m.l + m.r) / 2) * size; return `<text class="${cls}" x="${R(x + dx)}" y="${R(base)}" style="font:700 ${R(size)}px ${fam === UI ? 'var(--ui)' : 'var(--score)'}">${t}</text>`; };
  const capOf = (t = 'H', fam = UI) => ink(t, fam).a, inkW = (t, size, fam = UI) => { const m = ink(t, fam); return (m.r - m.l) * size; };
  // blue pencil edge, drawn once and then only moved
  const edgeV = (h) => { const P = []; for (let i = 0; i <= 40; i++) P.push([Math.sin(i * 0.7) * 1.3 + Math.sin(i * 0.23) * 1.6, (h * i) / 40]); return `<g class="edge-p">${brush(P, 4, 5, false).replace('class="pc"', 'class="pe"')}</g>`; };
  const edgeH = (w) => { const P = []; for (let i = 0; i <= 60; i++) P.push([(w * i) / 60, Math.sin(i * 0.6) * 1.3 + Math.sin(i * 0.19) * 1.6]); return `<g class="edge-p">${brush(P, 4, 9, false).replace('class="pc"', 'class="pe"')}</g>`; };
  const judged = () => ['mic', 'midi'].includes(S.input[S.instrument]) && (S.instrument !== 'piano' || S.mode === 'test');
  const stepped = (b) => (still ? Math.floor(b + 1e-6) : b);
  const title = () => SONGS[S.song].title;
  const hint = () => (S.instrument === 'piano' && S.mode === 'learn' && S.input.piano === 'screen' ? '停在這裡等你彈' : AG.learning() && ['mic', 'midi'].includes(S.input.piano) ? '等你彈對才往下，這裡由原型代彈' : judged() ? '判定是原型示意資料' : S.input[S.instrument] === 'watch' ? '只看不判定' : '');

  const FADE = '<defs><linearGradient id="fd"><stop class="f0"/><stop class="f1" offset="1"/></linearGradient></defs>';
  /* the verdict of the event that just started, large, about 0.8 s, on its own paper plate */
  function verdictSlot(g, x, y, z, anchor = 'l') {
    let shown = null;
    return (b, onset) => {
      const on = judged() && onset !== null && b >= onset && ((b - onset) * 60) / (SONGS[S.song].bpm * S.speed) < 0.8 ? AG.verdict(onset) + onset : ''; if (on === shown) return; shown = on;
      if (!on) { g.style.visibility = 'hidden'; return; }
      const k = AG.verdict(onset), w = markW(k, z), l = anchor === 'r' ? x - w : anchor === 'm' ? x - w / 2 : x; g.style.visibility = '';
      g.innerHTML = `<rect class="plate" x="${R(l - z * 0.2)}" y="${R(y - z * 0.72)}" width="${R(w + z * 0.36)}" height="${R(z * 1.44)}"/>${verdictMark(k, l, y, z)}`;
      if (!still && S.playing) g.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 90 });
    };
  }
  const live = (r, b) => $$('[data-m]', r).forEach((g) => { const on = judged() && b >= +g.dataset.m; if ((g.style.visibility !== 'hidden') !== on) g.style.visibility = on ? '' : 'hidden'; });

  /* frame of every stage: big part, score line, and for the piano a keyboard */
  function shell(big, lineH, lineHtml, extra = '', extraH = 0) {
    const { W, H } = room(), cap = lineH ? 34 : 0;
    return `<section class="stage big" data-stage="${S.instrument}-${S.song}"><div class="bigbox" style="height:${R(H - lineH - cap - extraH)}px">${big}</div>${lineH ? `<div class="sline" style="height:${R(lineH + cap)}px"><p class="cap"><b>${title()}</b><span>${hint()}</span></p><div class="sl" style="height:${R(lineH)}px">${lineHtml}</div></div>` : ''}${extra}</section>`;
  }
  const room = () => { const d = $('#desk'); return { W: d.clientWidth, H: d.clientHeight }; };
  const dims = () => { const { W, H } = room(); return { W, H, tall: W < H * 1.02, low: H < 420, P: clamp(14, W * 0.039, 56) }; };

  /* ---------- guitar, chords: now | next, the edge travels left ---------- */
  function guitar() {
    const { W, H, tall, low, P } = dims(), per = tall && W < 600 ? 2 : 4, rows = []; for (let i = 0; i < 14; i += per) rows.push(Array.from({ length: Math.min(per, 14 - i) }, (_, k) => i + k));
    const s = low ? 0 : clamp(8, H * 0.0165, 13), lh = low ? 0 : 8.4 * s + 30, bh = H - lh - (low ? 0 : 34), bw = (W - 2 * P) / per;
    const strip = tall ? bh * 0.215 : 0, h = bh - strip, wide = Math.max(...['C', 'F', 'G'].map((c) => ink(c, UI).r - ink(c, UI).l)), cap = capOf();
    // letter height first, everything else takes what is left
    let ch = tall ? Math.min(bh * (W < 600 ? 0.42 : 0.5), ((W - 2 * P) * 0.62 * cap) / wide) : bh * 0.55; const size = ch / cap, lw = wide * size, gap = tall ? P * 0.9 : W * 0.035;
    const gw = tall ? W - 2 * P - lw - gap - 6 : Math.min(ch * 0.84, W * 0.21), top = tall ? Math.max(18, (h - ch) * 0.24) : bh * 0.09, base = top + ch, nx = P + lw + gap, nowR = nx + gw, rowY = base + (h - base) * 0.12, rowH = (h - base) * 0.76;
    const zx = tall ? 0 : Math.max(nowR + W * 0.045, W * 0.645), E0 = tall ? W : zx - W * 0.018;
    const z = clamp(30, rowH * 0.5, 74), rowW = nowR - P - z * 2.7, qx = (q) => P + (q / 4) * rowW, sym = clamp(18, rowH * 0.36, 48), num = clamp(20, rowH * 0.42, 60);
    const wash = `<rect id="wv" class="next" y="0" height="${R(h)}" x="${R(E0)}" width="${R(W)}"/><g id="ev">${edgeV(h)}</g>${tall ? `<rect class="next" y="${R(h)}" x="0" width="${W}" height="${R(strip + 1)}"/><g transform="translate(0 ${R(h)})">${edgeH(W)}</g>` : ''}`;
    const beats = AG.STRUMS[S.strum].map((o) => `<g class="bt" data-o="${o}"><g>${gl(o % 1 ? 'stringsUpBow' : 'stringsDownBow', qx(o), rowY + sym, sym / (o % 1 ? 2 : 1.3), '')}</g></g>`).join('') + [0, 1, 2, 3].map((q) => `<g class="bt" data-o="n${q}"><rect class="tone" x="${R(qx(q))}" y="${R(rowY + rowH + 2)}" width="${R(rowW / 4 - 14)}" height="5"/>${T(String(q + 1), qx(q), rowY + rowH - 6, num)}</g>`).join('');
    const html = shell(svg(W, bh, `${wash}<g id="now"></g><g id="nxt"></g>${beats}<g id="vd"></g>`), lh, '<div id="row"></div>');
    let run = null, rowI = -1, tick = '', turned = 0, vd, N = {};
    const nowG = (c) => T(c, P, base, size, { cls: 'big', anchor: 'l' }) + `<g class="gr" transform="translate(${R(nx)} ${R(top)})">${neck(c, 'guitar', gw, ch, { pen: clamp(1, ch / 170, 2) })}</g>`;
    const nextG = (e) => { if (!e) return ''; if (tall) { const c2 = strip * 0.5, s2 = c2 / cap, y = h + strip * 0.74, g2 = strip * 0.78, gx = W - P - g2 * 0.92; return `${T(e.chord, gx - P * 1.2, y, s2, { anchor: 'r' })}<g class="gr" transform="translate(${R(gx)} ${R(h + strip * 0.1)})">${neck(e.chord, 'guitar', g2 * 0.88, g2, {})}</g>`; }
      const c2 = ch * 0.5, s2 = c2 / cap, y2 = base; const gx = zx + wide * s2 + W * 0.02, g2w = Math.min(W - P - gx, c2 * 1.05); return `${T(e.chord, zx, y2, s2)}<g class="gr" transform="translate(${R(gx)} ${R(y2 - g2w * 1.16)})">${neck(e.chord, 'guitar', g2w, g2w * 1.16, {})}</g>`; };
    return { html, stageH: bh, glyph: () => ({ need: tall && W < 600 ? 0.4 : 0.5, ink: ch }),
      ready(r) { ['wv', 'ev', 'now', 'nxt', 'vd', 'row'].forEach((k) => { N[k] = $('#' + k, r); }); vd = verdictSlot(N.vd, nowR, rowY + rowH * 0.5, z, 'r'); },
      frame(b, r) {
        const now = chordAt(b), ch2 = AG.nextChange(b); let t0 = now.beat; for (let e; (e = EV.find((q) => q.beat + q.beats === t0)) && e.chord === now.chord;) t0 = e.beat; const t1 = ch2 ? ch2.beat : 56, id = now.chord + t0;
        if (id !== run) { const first = run === null; run = id; turned = first || still ? -1e9 : performance.now(); N.now.innerHTML = nowG(now.chord); N.nxt.innerHTML = nextG(ch2) + `<text id="cd" class="pt blue" x="${R(tall ? P : zx)}" y="${R(tall ? h + strip * 0.66 : top + ch * 0.22)}" font-size="${R(tall ? strip * 0.36 : clamp(30, ch * 0.2, 72))}"></text>`; tick = '';
          if (!first && !still && S.playing) { N.now.animate([{ transform: tall ? `translate(${R(W * 0.4)}px,${R(h * 0.55)}px) scale(.4)` : `translate(${R(zx * 0.8)}px,${R(base * 0.56)}px) scale(.44)`, opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 240, easing: 'cubic-bezier(.2,.8,.3,1)' }); N.nxt.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260 }); } }
        const p = ch2 ? (stepped(b) - t0) / (t1 - t0) : 0, back = ease(Math.min(1, (performance.now() - turned) / 260)), x = ch2 ? E0 * (1 - p) * back : W + 20;
        N.wv.setAttribute('x', R(x)); N.ev.setAttribute('transform', `translate(${R(x)} 0)`);
        const k = String(Math.floor(b * 2)); if (k !== tick) { tick = k; const q = b % 4; $$('.bt', r).forEach((g) => { const o = g.dataset.o; g.classList.toggle('on', o[0] === 'n' ? +o[1] === Math.floor(q) : +o <= q && q < +o + (DU() && (+o === 1 || +o === 3 || +o % 1) ? 0.5 : 1)); }); const n = $('#cd', r); if (n) n.textContent = ch2 ? `再 ${Math.ceil(ch2.beat - Math.floor(b))} 拍` : '彈到最後'; live(r, b); }
        vd(b, now.beat);
        if (!lh) return; const bar = barOf(b), ri = Math.floor(bar / per);
        if (ri !== rowI) { rowI = ri; const c = chart({ w: W - 2 * P, s, rows: [rows[ri]], bw, gapY: 0, marks: true }); N.row.innerHTML = c.html; $('svg', N.row).insertAdjacentHTML('beforeend', `<g id="rp">${line(0, c.at[rows[ri][0]].y - s * 0.8, 0, c.at[rows[ri][0]].y + 4 * s + s * 0.6, 3, 'ph')}</g>`); live(r, b); N.w = $$('.wash', N.row); }
        const k0 = bar - rows[ri][0], pd = s * 1.6; $('#rp', N.row).setAttribute('transform', `translate(${R(k0 * bw + pd + ((b % 4) / 4) * (bw - pd))} 0)`); N.w.forEach((w) => { const on = +w.dataset.w === bar; if ((w.getAttribute('width') !== '0') !== on) w.setAttribute('width', on ? R(bw) : 0); });
      } };
  }

  /* ---------- ukulele, for singing: syllables are the glyph, the wash rises with the next ones ---------- */
  function ukulele() {
    const { W, H, tall, low, P } = dims(), nar = W < 600, duo = tall && !nar, c = low ? 0 : nar ? 43 : clamp(40, Math.min((W - 2 * P - 60) / 16, H * 0.075), 64), two = !nar && W > 1000, cl = low ? 0 : two ? c : nar ? c : Math.min(74, (W - 2 * P) / 8), lh = low ? 0 : cl * 2.16 + 6, bh = H - lh - (low ? 0 : 34);
    const k = ink('滿', SERIF), kh = k.a + k.d, need = nar ? 0.41 : tall ? 0.53 : 0.56, small = 0.52; let em = (bh * need) / kh; const dock = nar ? 84 : tall ? W * 0.34 : clamp(130, W * 0.23, 320);
    em = Math.min(em, tall ? W - 2 * P - dock - 12 : (W - 2 * P - dock - W * 0.05) / 2);
    const pit = kh * 1.05, nh = tall ? bh - (duo ? 1 + small : 2) * em * pit - 16 : bh * 0.215, top = tall ? 8 - ((1 - kh) / 2) * em : bh * 0.055, dx = W - P - dock, y0 = bh - nh, em2 = Math.min(nh * 0.74, 150);
    const az = tall ? 0 : clamp(20, (y0 - top - em) * 0.55, 54), ay = top + em + (y0 - top - em) * 0.16, cs = (tall ? Math.min(dock * 0.62, bh * 0.13) : bh * 0.15) / capOf(), ny = Math.max(0, top) + (tall ? 14 : 8) + cs * capOf(), nw = Math.min(dock * 0.84, bh * 0.4), nk = Math.min(bh * 0.4, nw * 1.35);
    const pos = (i) => (tall ? [P, top + i * em * pit] : [P + i * em * 1.03, top]), sy = (t, i, id) => { const [x, y] = duo ? [0, 0] : pos(i); return `<g class="sg${duo ? ' duo' : ''}" data-i="${i}" id="${id}">${t === '—' ? line(x + em * 0.16, y + em * 0.5, x + em * 0.84, y + em * 0.5, Math.max(4, em * 0.035), 'hd') : `<text x="${R(x)}" y="${R(y + em * 0.5 + ((k.a - k.d) / 2) * em)}" style="font:700 ${R(em)}px var(--score)">${t}</text>`}</g>`; };
    // portrait tablet: the syllable being sung is the big one, its partner is smaller, and they trade sizes on the beat
    const trade = (r, q) => { const on = Math.floor(q); $$('.sg', r).forEach((g) => { const i = +g.dataset.i, k = i === on ? 1 : small, y = i ? (on ? small : 1) * em * pit : 0; g.style.transform = `translate(${R(P)}px,${R(8 - ((1 - kh) / 2) * em * k + y)}px) scale(${k})`; }); };
    const words = (e) => (e.line < 0 ? ['1', '2', '3', '4'].slice(e.beat % 4, (e.beat % 4) + 2) : [...e.lyric, ...(e.lyric.length < 2 ? ['—'] : [])]);
    const cells = []; EV.forEach((e) => { for (let t = 0; t < e.beats; t += 2) cells.push({ ...e, beat: e.beat + t, onset: t ? null : e.beat, w: e.line < 0 ? ['1', '2', '3', '4'].slice((e.beat + t) % 4, ((e.beat + t) % 4) + 2) : words(e) }); }); // one cell = two beats = two syllables
    const html = shell(svg(W, bh, `<rect id="wv" class="next" x="0" width="${W}" y="${R(y0)}" height="${R(bh + 2)}"/><g id="ev">${edgeH(W)}</g><g id="now"></g><g id="nxt"></g><g id="vd"></g>`), lh, `<div class="song lineup" style="--c:${R(cl)}px;gap:${two ? W * 0.05 : 0}px" id="row"></div>`);
    let ci = -1, li = -9, tk = '', turned = 0, vd, N = {};
    const hits = (b0) => [0, 1].flatMap((q) => { const a = b0 + q, [x] = tall ? [dx + q * dock * 0.45] : pos(q), up = DU() && (a % 2 === 1); const zz = tall ? 34 : az, y = tall ? ny + nk + 26 : ay; return [[a, false, x + (tall ? 0 : em * 0.5 - zz * 0.3), y, zz], ...(up ? [[a + 0.5, true, x + (tall ? zz * 0.62 : em * 0.5 + zz * 0.75), y, zz]] : [])]; }).map(([a, u, x, y, zz]) => `<g class="bt" data-o="${a}" transform="translate(${R(x)} ${R(y)})">${arrow(u, zz)}</g>`).join('');
    return { html, stageH: bh, glyph: () => ({ need: nar ? 0.4 : 0.5, ink: kh * em }),
      ready(r) { ['wv', 'ev', 'now', 'nxt', 'vd', 'row'].forEach((q) => { N[q] = $('#' + q, r); }); const z = clamp(30, bh * 0.085, 60); vd = tall ? verdictSlot(N.vd, W - P, y0 - z * 0.95, Math.min(z, dock / 2.95), 'r') : verdictSlot(N.vd, (P + em * 2.03 + dx) / 2, top + z * 0.9, Math.min(z, (dx - P - em * 2.03) / 3.2), 'm'); },
      frame(b, r) {
        const i = Math.min(cells.length - 1, Math.floor(b / 2 + 1e-6)), e = cells[i], nx = cells[i + 1];
        if (i !== ci) { const first = ci < 0; ci = i; tk = ''; turned = first || still ? -1e9 : performance.now();
          N.now.innerHTML = e.w.map((t, q) => sy(t, q, '')).join('') + T(e.chord, dx, ny, cs, { cls: 'big' }) + `<g class="gr" transform="translate(${R(dx + nw * 0.06)} ${R(ny + 12)})">${neck(e.chord, 'ukulele', nw, nk, { pen: clamp(1, nk / 170, 1.8) })}</g>` + hits(e.beat);
          const chg = nx && nx.chord !== e.chord, gh = nh * 0.8, bx = nar ? W - P - gh * 0.62 : dx + nh * 0.42 + 34, cz = (nh * (nar ? 0.4 : 0.42)) / capOf();
          N.nxt.innerHTML = !nx ? `<text class="pt" x="${P}" y="${R(y0 + nh * 0.62)}" font-size="${R(nh * 0.4)}">最後一個字，讓它響完</text>` : nx.w.map((t, q) => (t === '—' ? line(P + q * em2 * 1.05 + em2 * 0.15, y0 + nh * 0.52, P + q * em2 * 1.05 + em2 * 0.8, y0 + nh * 0.52, 4, 'hd') : `<text x="${R(P + q * em2 * 1.05)}" y="${R(y0 + nh * 0.52 + em2 * 0.36)}" style="font:700 ${R(em2)}px var(--score)">${t}</text>`)).join('') + (chg ? `${T(nx.chord, nar ? bx - 14 : dx, y0 + nh * 0.52 + (cz * capOf()) / 2, cz, { anchor: nar ? 'r' : 'l' })}<g class="gr" transform="translate(${R(bx)} ${R(y0 + nh * 0.1)})">${neck(nx.chord, 'ukulele', gh * 0.58, gh, { fingers: gh > 90 })}</g>${tall ? '' : `<text id="cd" class="pt blue" text-anchor="end" x="${R(dx - 36)}" y="${R(y0 + nh * 0.62)}" font-size="${R(clamp(22, nh * 0.27, 38))}"></text>`}` : `<text class="pt blue" x="${R(nar ? W - P : dx)}" y="${R(y0 + nh * 0.62)}" text-anchor="${nar ? 'end' : 'start'}" font-size="${R(clamp(20, nh * 0.27, 34))}">還是 ${nx.chord}</text>`);
          if (!first && !still && S.playing) { N.now.animate([{ transform: `translate(${R(P * 0.6)}px,${R(y0 * 0.62)}px) scale(.36)`, opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 230, easing: 'cubic-bezier(.2,.8,.3,1)' }); N.nxt.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260 }); } }
        const p = nx ? (stepped(b) - e.beat) / 2 : 0, y = nx ? y0 * (1 - Math.max(0, p)) * ease(Math.min(1, (performance.now() - turned) / 260)) : y0; N.wv.setAttribute('y', R(y)); N.ev.setAttribute('transform', `translate(0 ${R(y)})`);
        const t = String(Math.floor(b * 2)); if (t !== tk) { tk = t; if (duo) trade(r, b - e.beat); const n = $('#cd', r); if (n) n.textContent = `再 ${nx.beat - Math.floor(b)} 拍換`; $$('.sg', r).forEach((g) => g.classList.toggle('sung', e.beat + +g.dataset.i <= b)); $$('.bigbox .bt', r).forEach((g) => { const o = +g.dataset.o; g.classList.toggle('on', o <= b && b < o + (DU() && o % 2 >= 1 ? 0.5 : 1)); }); live(r, b); }
        vd(b, e.onset); if (!lh) return;
        const l = b < 8 ? -1 : Math.min(5, Math.floor((b - 8) / 8 + 1e-6)), at = l < 0 ? 0 : 8 + l * 8;
        if (l !== li) { li = l; N.row.innerHTML = `<div style="position:relative">${songLine(l, cl)}<svg class="ul" id="ul" width="${R(cl * 8)}" height="14">${brush(Array.from({ length: 30 }, (_, q) => [(q / 29) * cl * 7.9, 6 + Math.sin(q * 0.5)]), 6, 14, false).replace('class="pc"', 'class="phc"')}</svg><svg class="mk" width="10" height="10" style="left:0;top:0">${Object.entries(AG.result().marks).filter(([m]) => +m >= at && +m < at + 8 && l >= 0).map(([m, v]) => `<g data-m="${m}">${verdictMark(v, (+m - at) * cl + cl * 0.36, cl * 0.24, 16)}</g>`).join('')}</svg></div>${two && l < 5 ? songLine(l + 1, cl) : ''}`; $('.ln', N.row).classList.add('cur'); live(r, b); }
        $('#ul', N.row).style.clipPath = `inset(-10px ${R(100 - ((b - at) / 8) * 100)}% -10px -10px)`;
      } };
  }

  /* ---------- piano: the grand staff itself, enlarged, slides under a fixed playhead ---------- */
  function piano() {
    const { W, H, tall, low, P } = dims(), nar = W < 600, tap = S.input.piano === 'screen', kh = low ? 58 : tap ? 104 : nar ? 74 : clamp(70, H * 0.115, 96), per = nar ? 2 : 4;
    const ls = low ? 0 : nar ? (W - 2 * P) / 33 * 0.78 : Math.min((W - 2 * P) / 84, H * 0.0098), sc2 = low ? null : pianoScore({ w: W - 2 * P, s: ls, per, marks: true, fing: false, from: true, gap: 1 }), lh = low ? 0 : sc2.H + 8, bh = H - lh - (low ? 0 : 34) - kh;
    const nr = tall ? bh * 0.27 : 0, s = (bh - nr) / (tall ? 25 : 24.4), cw = tall ? 0 : clamp(150, W * 0.2, 300), beat = Math.max(s * (nar ? 3.3 : 4.1), (W - cw - s * 5) / 7.6), hx = cw + s * 4.4 + beat * (nar ? 0.8 : 0.95), big = pianoScore({ w: s * 5.9 + s * 3 + 8 * (beat * 4 + s * 1.7), s, per: 8, gap: 0 }), y = big.sys[0];
    // names: right hand beside the treble staff, left hand beside the bass staff; in portrait both go on top, left hand on the left
    const rh = tall ? nr * 0.66 : bh * 0.36, lhH = tall ? nr * 0.44 : Math.min(bh * 0.2, (cw - P) * 0.42 * capOf() / 0.7), cap = capOf(), rs = rh / cap, l2 = lhH / cap, kb = tap && nar ? (S.hands === 'left' ? [43, 55] : [60, 69]) : nar ? [41, 69] : tap ? [43, 69] : [36, 72];
    const plate = `${FADE}<rect class="paper" x="0" y="${R(nr)}" width="${R(cw + s * 3.6)}" height="${R(bh - nr)}"/><rect fill="url(#fd)" x="${R(cw + s * 3.6 - 1)}" y="${R(nr)}" width="${R(s * 1.6)}" height="${R(bh - nr)}"/>`, staffHead = `<g transform="translate(${R(cw + s * 0.2)} ${R(nr)})">${[big.T, big.B].map((t) => Array.from({ length: 5 }, (_, i) => line(s * 0.2, t + i * s, s * 4, t + i * s, Math.max(1, s * 0.11))).join('')).join('')}${line(s * 0.2, big.T, s * 0.2, big.B + 4 * s, s * 0.16, 'bl')}${gl('gClef', s * 0.6, big.T + 3 * s, s)}${gl('fClef', s * 0.6, big.B + s, s)}</g>`;
    const html = shell(svg(W, bh, `<rect id="wv" class="next" y="${R(nr)}" height="${R(bh - nr)}" width="${W * 3}"/><g id="ev" ><g transform="translate(0 ${R(nr)})">${edgeV(bh - nr)}</g></g><g transform="translate(0 ${R(nr)})"><g id="cam">${big.html}</g></g>${plate}${staffHead}${line(hx, nr + big.T - s * 1.15, hx, nr + big.B + 4.4 * s, Math.max(4, s * 0.22), 'ph')}<g id="nm"></g><g id="vd"></g>`), lh, sc2 ? `<div id="row">${sc2.html}</div>` : '', `<div class="keys" style="height:${R(kh)}px;padding:0 ${nar && tap ? 4 : P}px">${keyboard(W - 2 * (nar && tap ? 4 : P), kh - 6, kb[0], kb[1], tap)}</div>`, kh);
    const NAME = ['C', '', 'D', '', 'E', 'F', '', 'G', '', 'A', '', 'B'], SOL = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
    let fol, fol2, key = '', vd, N = {}, lastBar = -1;
    const disc = (x, yy, n, z) => `<circle class="dk" cx="${R(x)}" cy="${R(yy)}" r="${R(z)}"/><text class="dkn" x="${R(x)}" y="${R(yy + z * 0.5)}" text-anchor="middle" style="font:700 ${R(z * 1.45)}px var(--score)">${n}</text>`;
    function names(R1, L1) { let o = '';
      const rx = tall ? W * 0.56 : P, ry = tall ? nr * 0.88 : big.T + s * 2 + rh / 2 - s * 0.6, ly = tall ? nr * 0.88 : big.B + s * 2 + lhH / 2, z = clamp(12, (tall ? nr : bh * 0.3) * 0.105, 24);
      if (R1) { const n = NAME[R1.pitch % 12], w = inkW(n, rs), x2 = rx + w + z * 1.5; o += T(n, rx, ry, rs, { cls: 'big' }) + disc(x2, ry - rh + z, R1.finger, z) + `<text class="so" x="${R(x2 - z)}" y="${R(ry)}" style="font:700 ${R(clamp(16, rh * 0.2, 36))}px var(--ui)">${SOL[n]}</text>`; }
      let x = P; L1.forEach((e) => { const n = NAME[e.pitch % 12], w = inkW(n, l2); o += T(n, x, ly, l2, { cls: 'big' }) + disc(x + w / 2, ly - lhH - z * 1.25, e.finger, z * 0.9); x += w + (tall ? P * 1.2 : cw * 0.1) + 6; }); return o; }
    return { html, stageH: bh, glyph: null, sc2,
      ready(r) { r.querySelector('.bigbox').classList.add('grand'); ['wv', 'ev', 'cam', 'nm', 'vd', 'row'].forEach((q) => { N[q] = $('#' + q, r); }); fol = follower(N.cam, big, { kind: 'piano', hands: S.hands }); if (sc2) fol2 = follower(N.row, sc2, { kind: 'piano', hands: S.hands, loopOn: false }); $$('.ph,.wash,.bn', N.cam).forEach((n) => n.remove()); const z = clamp(26, bh * 0.1, 56); vd = verdictSlot(N.vd, hx + s * 1.2, nr + big.T + 7.3 * s, Math.min(z, s * 2.5), 'l'); },
      frame(b, r) {
        const t = stepped(b), cam = hx - y.X(Math.min(31.99, still ? Math.max(t, AG.current(b)?.beat ?? 0) : b)) - s * 0.59; N.cam.setAttribute('transform', `translate(${R(cam)} 0)`);
        const bar = barOf(b), x = bar < 7 ? cam + y.l + (bar + 1) * y.bw : W + 40; N.wv.setAttribute('x', R(x)); N.ev.setAttribute('transform', `translate(${R(x)} 0)`); lastBar = bar;
        const f = fol(b); if (fol2) { fol2(b); }
        const cur = SONGS.ode.melody.find((e) => b >= e.beat && b < e.beat + e.beats); vd(b, S.hands === 'left' ? null : cur?.beat ?? null); if (!f) return;
        const pick = (at, on) => [...(S.hands !== 'left' ? SONGS.ode.melody : []), ...(S.hands !== 'right' ? SONGS.ode.left : [])].filter((e) => (on ? at >= e.beat && at < e.beat + e.beats : e.beat === at)), now = pick(b, true), nx = f.next ? pick(f.next.beat) : [];
        N.nm.innerHTML = names(now.find((e) => e.hand === 'R'), now.filter((e) => e.hand === 'L').sort((a, c) => a.pitch - c.pitch)); keysOn(r, now, nx); live(r, b);
        if (sc2) N.row.style.transform = `translateY(${-R(f2i(b, sc2) * sc2.step)}px)`;
      } };
  }
  const f2i = (b, sc) => sc.sys.findIndex((q) => b < (q.b0 + q.n) * 4);
  function keysOn(r, now, nx) {
    $$('[data-key]', r).forEach((k) => { const p = +k.dataset.key; k.classList.toggle('on', now.some((e) => e.pitch === p)); k.classList.toggle('nx', nx.some((e) => e.pitch === p) && !now.some((e) => e.pitch === p)); });
    $$('[data-t]', r).forEach((k) => { const e = now.find((q) => q.pitch === +k.dataset.t); k.classList.toggle('show', !!e); if (e) k.textContent = e.finger; }); $$('[data-l].kl', r).forEach((k) => k.classList.toggle('hide', now.some((e) => e.pitch === +k.dataset.l)));
  }

  /* ---------- TAB: the strings run edge to edge, numbers slide to the hit line ---------- */
  function tab() {
    const { W, H, tall, low, P } = dims(), nar = W < 600, inst = S.instrument, n = OPEN[inst].length, both = !nar, per = nar ? 2 : 4;
    const ls = both ? Math.min(8.4, H * 0.0098) : 7, lt = both ? 14 : 14.5, sc2 = low ? null : tabScore({ w: W - 2 * P, inst, s: ls, t: lt, per, both, fing: false, marks: true, from: true, gap: 0.6 }), lh = low ? 0 : sc2.H + 4, bh = H - lh - (low ? 0 : 34);
    const foot = low ? 44 : clamp(56, bh * 0.14, 84), t = (bh - foot) / (n - 1 + 1.75), A = t * 0.95, hx = nar ? W * 0.27 : W * 0.235, beat = Math.max(clamp(86, W / 7.4, 190), t * 0.9), fz = Math.min(t * 0.92, beat * 0.62), M = SONGS.ode.melody, X = (b) => b * beat, yOf = (p) => A + (n - 1 - POS[inst][p][0]) * t, end = X(32) - beat * 0.35;
    const lw = (i) => (n === 6 ? 1.4 + i * 0.55 : 2); let o = '';
    for (let i = 0; i < n; i++) { const ys = A + i * t; let x = -W; const segs = []; M.filter((e) => Math.abs(yOf(e.pitch) - ys) < 1).forEach((e) => { segs.push([x, X(e.beat) - fz * 0.4]); x = X(e.beat) + fz * 0.4; }); segs.push([x, end + W * 1.5]); o += segs.map(([a, c]) => line(a, ys, c, ys, lw(i), 'st')).join(''); }
    for (let k = 0; k <= 8; k++) { const x = X(k * 4) - beat * 0.35; o += k === 8 ? `${line(x - 10, A, x - 10, A + (n - 1) * t, 2, 'bl')}${line(x, A, x, A + (n - 1) * t, 7, 'bl')}` : line(x, A, x, A + (n - 1) * t, 2, 'bl') + `<text class="bn" x="${R(x + 6)}" y="${R(Math.max(16, A - t * 0.55))}" style="font-size:18px">${k + 1}</text>`; }
    M.forEach((e, i) => { const [, fr, fi] = POS[inst][e.pitch], x = X(e.beat), ys = yOf(e.pitch), rr = Math.max(9, fz * 0.27); if (e.beats > 1) o += line(x + fz * 0.5, ys, x + e.beats * beat - fz * 0.55, ys, Math.max(4, t * 0.06), 'su'); o += `<g class="big-n" data-n="${i}" transform="translate(${R(x)} ${R(ys)})"><g class="zoom"><rect class="plate" x="${R(-fz * 0.4)}" y="${R(-fz * 0.46)}" width="${R(fz * 0.8)}" height="${R(fz * 0.92)}"/>${T(String(fr), 0, (fz * capOf('3')) / 2, fz, { anchor: 'm' })}${fi ? `<circle class="fr" cx="${R(fz * 0.52)}" cy="${R(-fz * 0.42)}" r="${R(rr)}"/><text class="fd" x="${R(fz * 0.52)}" y="${R(-fz * 0.42 + rr * 0.5)}" text-anchor="middle" style="font:700 ${R(Math.max(12.5, rr * 1.45))}px var(--score)">${fi}</text>` : ''}</g></g>`; });
    const names = OPEN[inst].map((_, i) => `<text class="sn-l" x="8" y="${R(A + i * t + 6)}" style="font:700 ${nar ? 13 : 16}px var(--ui)">${i + 1} ${AG.STRING_NAMES[inst][n - 1 - i]}</text>`).join('');
    const html = shell(svg(W, bh, `<g id="under"><rect id="wv" class="next" y="0" height="${R(bh - foot)}" width="${W * 8}"/><g id="ev">${edgeV(bh - foot)}</g></g>${line(hx, A - t * 0.72, hx, A + (n - 1 + 0.5) * t, Math.max(4, t * 0.06), 'ph')}<path class="phc" d="M${R(hx - 11)} ${R(A - t * 0.72 - 8)}h22l-11 15z"/><g id="cam">${o}</g>${FADE}<rect class="paper" width="${nar ? 30 : 40}" height="${R(bh - foot)}"/><rect fill="url(#fd)" x="${nar ? 29 : 39}" width="${nar ? 22 : 50}" height="${R(bh - foot)}"/>${names}<g id="vd"></g><text id="rn" x="${P}" y="${R(bh - foot * 0.3)}" style="font:700 ${R(clamp(20, foot * 0.46, 36))}px var(--score)"></text><text id="rx" class="blue" x="${W - P}" text-anchor="end" y="${R(bh - foot * 0.3)}" style="font:700 ${R(clamp(16, foot * 0.32, 24))}px var(--score)"></text>`), lh, sc2 ? `<div id="row">${sc2.html}</div>` : '');
    const say = (e) => { const [si, f, fi] = POS[inst][e.pitch]; return `${n - si} 弦${f ? ` ${f} 格，${['', '食指', '中指', '無名指', '小指'][fi]}` : '空弦'}`; }; let fol2, cur = null, bar = -1, turned = 0, vd, N = {}, nodes;
    return { html, stageH: bh, glyph: null, sc2,
      ready(r) { ['wv', 'ev', 'cam', 'vd', 'row', 'rn', 'rx', 'under'].forEach((q) => { N[q] = $('#' + q, r); }); nodes = $$('.big-n', N.cam); if (sc2) fol2 = follower(N.row, sc2, { kind: 'tab', loopOn: false }); const z = clamp(28, t * 0.62, 60); vd = verdictSlot(N.vd, hx - z * 0.5, A + (n === 6 ? 2.62 : 2.95) * t, z, 'l'); },
      frame(b, r) {
        const e = AG.current(b), cam = hx - X(still && e ? e.beat : b); N.cam.setAttribute('transform', `translate(${R(cam)} 0)`);
        const k = barOf(b); if (k !== bar) { turned = bar < 0 || still ? -1e9 : performance.now(); bar = k; } const back = ease(Math.min(1, (performance.now() - turned) / 260)), nb = X((bar + 1) * 4) - beat * 0.35 + cam, x = bar < 7 ? hx + (nb - hx) * back : W + 60; N.wv.setAttribute('x', R(x)); N.ev.setAttribute('transform', `translate(${R(x)} 0)`);
        if (fol2) fol2(b); vd(b, e?.beat ?? null); if (e === cur) return; cur = e; const i = M.indexOf(e); nodes.forEach((g, q) => { g.classList.toggle('on', q === i); g.classList.toggle('past', q < i); }); N.cam.append(nodes[i]);
        const nx = M[i + 1]; N.rn.textContent = say(e); N.rx.textContent = nx ? (nar ? '再來 ' + say(nx).split('，')[0] : '再來 ' + say(nx)) : '讓它響完'; live(r, b); if (sc2) N.row.style.transform = `translateY(${-R(f2i(b, sc2) * sc2.step)}px)`;
      } };
  }

  window.STAGE = { make: () => (S.instrument === 'piano' ? piano() : S.song === 'ode' ? tab() : S.instrument === 'guitar' ? guitar() : ukulele()), reset: () => { inks = new Map(); }, judged, live, keysOn, edgeV };
})();

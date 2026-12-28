/* The screens, the one control bar, prepare, and the wiring. Big play stages live in stage.js. */
(() => {
  const { S, SONGS, SHAPES, OPEN, POS, NAV, LABEL, RESULT } = AG;
  const { $, $$, phone, R, still, G, gl, line, svg, staff, brace, finalBar, dia, barOf, brush, loop, stroke, tick, write, redraw, verdictMark, markW, marksAt, marksIn, here, WORD, systems, noteSvg, pianoScore, keyboard, tabScore, follower, neck, grid, EV, chordAt, DU, slashes, chart, arrow, songLine } = SCORE;
  const res = AG.result;

  /* ---------- the screens. each returns { html, ready(root), frame(beat) } ---------- */
  const LAST = { piano: { song: 'ode', beat: 16 }, guitar: { song: 'twinkle', beat: 20 }, ukulele: { song: 'twinkle', beat: 24 } };
  const stopAt = () => (LAST[S.instrument].song === S.song ? LAST[S.instrument].beat : 0);
  const nBars = () => SONGS[S.song].total / 4;
  const VIEW = {};
  // three shapes besides the desktop one: phone, mid (portrait tablet, narrow), low (a phone lying down)
  const mid = () => !phone() && innerWidth < 1000, low = () => !phone() && innerHeight < 480, side = () => (phone() ? 8 : mid() ? 24 : 64), pad = () => (mid() ? 32 : 56);
  const scrollTo = (y) => { const n = $('#sc'), s = low() ? n.closest('.sheet') : n; s.scrollTop = low() ? y + n.offsetTop : y; };
  const area = () => { const d = $('#desk'); return { W: d.clientWidth, H: d.clientHeight }; };
  const edge = (cls, st, act, t, sub = '') => `<button class="edge ${cls}" style="${st}" data-do="${act}"><span>${t}</span>${sub ? `<small>${sub}</small>` : ''}</button>`;
  const title = (t, sub) => `<div class="head"><h1>${t}</h1><p>${sub}</p></div>`;

  VIEW.pianoHome = () => {
    const { W, H } = area(), m = phone(), L = side(), md = mid(), Rr = m || md ? L : 216, T = m ? 88 : md ? 54 : 8, w = W - L - Rr, pw = w - (m ? 24 : 2 * pad()), per = m || md ? 2 : 4, hd = m ? 58 : 104;
    const s = m ? pw / 33 : md ? Math.min(pw / 44, Math.max(8.4, (H - T - hd - 40) / 107)) : Math.min(pw / 88, (H - T - hd - 40) / 50.5), sc = pianoScore({ w: pw, s, per, from: true, hands: 'both', gap: m || md ? 2.2 : Math.min(4.5, Math.max(1.5, (H - T - hd - 30) / s - 47.2)) }), yi = sc.sys.findIndex((y) => barOf(stopAt()) < y.b0 + y.n), y = sc.sys[yi], off = m || md ? yi * sc.step : 0;
    const parts = [['right', '只彈右手'], ['left', '只彈左手'], ['exam', '考一次節奏']];
    const edges = m ? edge('h', `left:28px;right:28px;top:4px;height:60px`, 'part:left', '只彈左手') + edge('h', `left:18px;right:18px;top:46px;height:60px`, 'part:right', '只彈右手') : md ? parts.map(([k, t], i) => edge('h', `left:${L + 16 + (i * (w - 32)) / 3}px;width:${(w - 32) / 3 - 10}px;top:6px;height:80px`, 'part:' + k, t)).join('') : parts.map(([k, t], i) => edge('v', `left:${L + 60}px;width:${w - 60 + (3 - i) * 0 + (i + 1) * 56}px;top:${T + 12 + i * 12}px;bottom:${-20 - i * 8}px`, 'part:' + k, t)).reverse().join('');
    return { html: `${edges}<section class="sheet" style="left:${L}px;width:${w}px;top:${T}px;bottom:-12px"><div style="padding:${m ? '10px 12px 0' : '28px var(--pd) 0'}">${title('歡樂頌', '貝多芬')}</div><div class="in scrolls" style="top:${hd}px" id="sc"><div style="padding:0 ${m ? 12 : pad()}px 32px;position:relative">${sc.html}</div></div></section>`,
      ready(r) { const g = $$('svg > g', r)[yi + 1], x = y.X(stopAt()); g.insertAdjacentHTML('beforeend', `<g class="blue">${stroke(x - s * 0.8, sc.T - s * 1.2, x - s * 0.9, sc.B + 4.5 * s, 5, s * 0.36, 2)}${write('上次彈到這裡', x + s * 0.9, sc.T + 7.6 * s, Math.max(20, s * 2), 'blue', 'start')}</g>`); if (off) scrollTo(off); } };
  };

  VIEW.guitarHome = () => {
    if (S.song === 'ode') return tabHome();
    const { W, H } = area(), m = phone(), L = side(), w = W - 2 * L, sh = !m && H < 660, T = m || sh ? 54 : 104, pd = m ? 16 : pad(), pw = w - 2 * pd, bar = barOf(stopAt()), rows = m ? [[0, 1], [2, 3], [4, 5], [6, 7], [8, 9], [10, 11], [12, 13]] : [[0, 1], [2, 3, 4, 5], [6, 7, 8, 9], [10, 11, 12, 13]];
    const hd = m ? 176 : 190, s = m ? 8 : Math.max(7.4, Math.min(11.5, (H - T - hd - 40) / 43)), tight = pw < 1200, c = chart({ w: pw, s, rows, bw: pw / (m ? 2 : 4), gapY: tight ? 24 : s * 1.8, stop: bar });
    const gs = ['C', 'F', 'G'].map((k) => grid(k, m ? 84 : 116, { inst: 'guitar' }).html).join('');
    return { html: `${m || sh ? '' : edge('h', `left:${L + 90}px;right:${L + 90}px;top:6px;height:80px`, 'nav:找譜', '找下一份譜')}${edge('h', `left:${L + (m ? 14 : 44)}px;right:${L + (m ? 14 : 44)}px;top:${m || sh ? 6 : 54}px;height:80px`, 'open:ode', '歡樂頌', '單音旋律，看 TAB 彈')}
      <section class="sheet" style="left:${L}px;width:${w}px;top:${T}px;bottom:-12px"><div style="padding:${m ? '12px 16px 0' : '28px var(--pd) 0'};display:flex;justify-content:space-between;align-items:flex-start;height:${hd}px;${m ? 'flex-direction:column' : ''}">${title('小星星', '三個和弦，四拍一小節')}<div style="display:flex;gap:${m ? 26 : 36}px">${gs}</div></div>
      <div class="in scrolls" id="sc" style="top:${hd}px"><div style="padding:12px ${pd}px 32px">${c.html}</div></div></section>`,
      ready(r) { const p = c.at[bar]; $('#sc svg', r).insertAdjacentHTML('beforeend', tight ? write('上次彈到這裡', p.x + 6, p.y + 4 * s + 21, 18, 'blue', 'start') : write('上次到這', p.x + pw / 4 - 28, p.y - s * 0.9, 22, 'blue', 'end')); scrollTo(m || low() ? Math.max(0, p.y0 - c.H - 20) : 0); } };
  };

  // notation above the TAB only when both stay readable, otherwise the TAB alone at full size
  function tabFit(m, n, H) { if (m) return { s: 9, t: 21, both: false }; const t = Math.min(22, (H / 2 - 135) / (n + 2.6)); return t >= 16 ? { s: 11, t, both: true } : { s: 9, t: Math.max(17, Math.min(23, H / 2 / (n + 5.4))), both: false }; }
  const tabHome = () => {
    const { W, H } = area(), m = phone(), L = side(), w = W - 2 * L, T = m ? 54 : 58, pd = m ? 12 : pad(), pw = w - 2 * pd, uke = S.instrument === 'ukulele', hd = m ? 64 : 100;
    const n = uke ? 4 : 6, per = m ? 2 : 4, { s, t, both } = tabFit(m, n, H - T - hd - 50), sc = tabScore({ w: pw, inst: S.instrument, s, t, per, both, from: true }), yi = sc.sys.findIndex((y) => barOf(stopAt()) < y.b0 + y.n);
    return { html: `${edge('h', `left:${L + (m ? 14 : 44)}px;right:${L + (m ? 14 : 44)}px;top:${m ? 4 : 8}px;height:80px`, 'open:twinkle', '小星星', uke ? '邊彈邊唱' : '和弦彈唱')}<section class="sheet" style="left:${L}px;width:${w}px;top:${T}px;bottom:-12px"><div style="padding:${m ? '12px 12px 0' : '24px var(--pd) 0'}">${title('歡樂頌', '貝多芬，單音旋律')}</div><div class="in scrolls" id="sc" style="top:${hd}px"><div style="padding:4px ${pd}px 32px">${sc.html}</div></div></section>`,
      ready(r) { if (stopAt()) { const y = sc.sys[yi], x = y.X(stopAt()); $$('#sc svg > g', r)[yi].insertAdjacentHTML('beforeend', `<g class="blue">${stroke(x - s, 0, x - s, sc.H - t, 5, 3.6, 2)}</g>`); if (m || low()) scrollTo(yi * sc.step); } } };
  };

  function songSheet(c, { from = true } = {}) { let o = ''; for (let i = -1; i < 6; i++) o += songLine(i, c, from ? 'button' : 'div'); return o; }
  const lineOf = (b) => (b < 8 ? -1 : Math.min(5, Math.floor((b - 8) / 8 + 1e-6)));
  VIEW.ukuleleHome = () => {
    if (S.song === 'ode') return tabHome();
    const { W, H } = area(), m = phone(), md = mid(), w = m ? W - 16 : md ? W - 48 : 960, L = m ? 8 : md ? 24 : (W - w) / 2 - 60, li = lineOf(stopAt()), c = m ? 43 : md ? Math.floor((w - 270) / 8) : 78, px = m ? 7 : md ? 32 : 60, gz = md || H < 660 ? 92 : 116, hd = m ? 62 : 108, lh = c * 2.16;
    const gs = ['C', 'F', 'G'].map((k) => `<div>${grid(k, m ? 74 : gz, { inst: 'ukulele' }).html}</div>`).join('');
    return { html: `${m ? '' : md ? edge('h', `left:${L + 24}px;right:${L + 24}px;top:6px;height:80px`, 'open:ode', '歡樂頌', '旋律 TAB') : `<button class="edge" data-do="open:ode" style="left:${L + w - 120}px;top:90px;width:340px;height:430px;transform:rotate(3deg);padding:28px 0 0 146px" aria-label="打開歡樂頌 TAB"><span>歡樂頌</span><br><small class="hint">旋律 TAB</small>${`<div style="margin:24px 0 0 -8px">${svg(200, 200, staff(0, 10, 180, 10, 4, 18) + staff(0, 110, 180, 10, 4, 18) + line(180, 10, 180, 64, 1.6, 'bl') + line(180, 110, 180, 164, 1.6, 'bl'))}</div>`}</button>`}
      <section class="sheet" style="left:${L}px;width:${w}px;top:${m ? 0 : md ? 54 : 8}px;bottom:-12px"><div style="padding:${m ? '12px 8px 0' : `28px ${px}px 0`}">${title('小星星', '唱得出來就彈得出來')}</div>${m ? `<div style="display:flex;justify-content:space-around;padding:6px 20px 0">${gs}</div>` : `<div class="margin" style="right:${md ? 28 : 44}px;top:${hd + 8}px;display:grid;gap:${gz > 100 ? 26 : 14}px">${gs}</div>`}
      <div class="in scrolls" id="sc" style="top:${m ? hd + 128 : hd}px;right:${m ? 0 : md ? 140 : 200}px"><div class="song" style="--c:${c}px;padding:0 ${px}px 60px;position:relative">${songSheet(c)}</div></div>${m ? '' : ''}</section>`,
      ready(r) { const box = $('.song', r); $$('.ln', r).forEach((n) => { n.classList.toggle('cur', +n.dataset.l === li); n.classList.add('quiet'); }); box.insertAdjacentHTML('beforeend', `<svg class="mk blue" width="10" height="10" style="left:0;top:0">${stroke(px, (li + 1) * lh + c * 1.68, px + c * 6.9, (li + 1) * lh + c * 1.66, 8, m ? 3 : 4, 3)}${write('上次唱到這裡', px + c * 6.9, (li + 1) * lh + c * 2.1, m ? 16 : 22, 'blue', 'end')}</svg>`); scrollTo(Math.max(0, li * lh)); } };
  };

  /* entry */
  VIEW.guitarEntry = () => {
    const { W, H } = area(), m = phone(), L = side(), w = W - 2 * L, hw = m ? w : w / 2, hh = m ? (H - 8) / 2 : 0, pw = hw - (m ? 40 : mid() ? 56 : 96), s = m ? 7 : 11;
    const sl = m ? 7 : 12, a = chordAt(20), top = m ? 116 : 60 + Math.min(178, pw / 2 - 16); let gz = m ? 88 : Math.min(178, pw / 2 - 16), one = `<g transform="translate(${sl} 0)">${grid('C', gz, { inst: 'guitar' }).body}</g><g transform="translate(${pw / 2} 0)">${grid('G', gz, { inst: 'guitar' }).body}</g>`;
    one += staff(0, top + sl * 2.8, pw, sl) + line(0, top + sl * 2.8, 0, top + sl * 6.8, 1.6, 'bl') + line(pw, top + sl * 2.8, pw, top + sl * 6.8, 1.6, 'bl') + slashes(0, top + sl * 2.8, pw, sl, 0, { bows: !m }).html;
    const tb = tabScore({ w: pw, inst: 'guitar', s: m ? 8 : 12, t: m ? 15 : 24, per: m ? 2 : 1, both: !m }), clip = m ? tb.H : tb.H;
    const half = (st, t, p, art, act, b) => `<div class="half" style="${st}"><h1>${t}</h1><p>${p}</p><div class="art"><div style="width:100%;height:${art[1]}px;overflow:hidden">${art[0]}</div></div><div class="row"><button class="act solid" data-do="${act}">${b}</button></div></div>`;
    return { html: `<section class="sheet" style="left:${L}px;width:${w}px;top:${m ? 0 : 8}px;bottom:${m ? 8 : 24}px"><div class="in fix">${half(m ? `left:0;right:0;height:${hh}px;bottom:auto` : `left:0;width:${hw}px`, '和弦彈唱', '左手換和弦，右手照拍子刷。', [svg(pw, top + sl * 8 + 4, one), top + sl * 8 + 4], 'play:twinkle', '彈小星星')}${half(m ? `left:0;right:0;height:${hh}px;top:${hh}px;border-top:1px solid var(--rule)` : `left:${hw}px;width:${hw}px;background:linear-gradient(90deg,var(--fold),var(--paper) 56px)`, 'TAB 指彈', '看第幾弦、第幾格，一個音一個音彈旋律。', [tb.html, clip], 'play:ode', '彈歡樂頌')}</div></section>` };
  };
  VIEW.ukuleleEntry = () => {
    const { W, H } = area(), m = phone(), md = mid(), sh = H < 660, w = m ? W - 16 : md ? W - 48 : 900, L = m ? 8 : md ? 24 : (W - w) / 2 - 70, c = m ? 43 : md ? (w - 120) / 8 : sh ? 76 : 96;
    const gs = ['C', 'F', 'G'].map((k) => grid(k, m ? 96 : sh ? 112 : 150, { inst: 'ukulele' }).html).join(''), more = `<h2 style="font-size:20px">想彈旋律</h2><p class="hint" style="margin:4px 0 8px">歡樂頌，看四線 TAB 彈單音。</p><button class="txt" data-do="play:ode">打開 TAB</button>`;
    return { html: `<section class="sheet" style="left:${L}px;width:${w}px;top:${m ? 0 : 8}px;bottom:-12px"><div class="in scrolls"><div style="padding:${m ? '20px 8px' : sh ? '24px 60px' : '44px 60px'}">${title('小星星', '')}<p style="font-size:${m ? 16 : 20}px;margin-top:4px">按好三個和弦，就可以邊彈邊唱。</p><div class="song" style="--c:${c}px;margin-top:${m ? 14 : 20}px">${songLine(0, c, 'div').replace('class="ln"', 'class="ln cur"')}</div><div style="display:flex;gap:${m ? 24 : 64}px;margin-top:${m ? 18 : 4}px">${gs}</div><div class="row" style="margin-top:${m ? 28 : 30}px"><button class="act solid" data-do="play:twinkle">開始唱小星星</button></div>${md ? `<div style="margin-top:36px;border-top:1px solid var(--rule);padding-top:20px">${more}</div>` : ''}</div></div></section>
      ${md ? '' : `<div class="sheet" style="${m ? `left:24px;right:0;bottom:16px;padding:16px 20px` : `left:${L + w - 30}px;top:200px;width:230px;padding:24px 26px;transform:rotate(1.6deg)`}">${more}</div>`}` };
  };
  VIEW.pianoEntry = () => {
    const { W, H } = area(), m = phone(), L = side(), w = W - 2 * L, pd = m ? 16 : pad(), pw = w - pd * 2, s = m ? 6.6 : 9.4;
    const hw = m ? pw : pw / 2 - 40, z = m ? 11.5 : 17, learn = S.mode === 'learn', M = SONGS.ode.melody.slice(0, 4), th = m ? 136 : 220;
    // the same bar twice: once it waits under a fermata, once the beat runs on and gets marked
    const vz = hw < 420 ? 16 : 24, demo = (wait) => { const T = m ? 46 : 84, x0 = z * 3.6, X = (b) => x0 + z + (b / 4) * (hw - x0 - z); let g = staff(0, T, hw, z) + gl('gClef', z * 0.5, T + 3 * z, z) + line(hw, T, hw, T + 4 * z, 1.8, 'bl'); M.forEach((e, i) => { g += noteSvg(e, X(e.beat), T + 4 * z, z, 'R', null, 'd').replace('class="nt"', `class="nt${wait && i > 2 ? ' past' : ''}${wait && i === 2 ? ' on' : ''}"`); });
      if (wait) { const x = X(2) + z * 0.6; g += `<path class="gl" d="M${R(x - z * 1.5)} ${R(T - z * 1.4)}A${R(z * 1.5)} ${R(z * 1.5)} 0 0 1 ${R(x + z * 1.5)} ${R(T - z * 1.4)}A${R(z * 1.5)} ${R(z * 1.22)} 0 0 0 ${R(x - z * 1.5)} ${R(T - z * 1.4)}Z"/><circle class="blf" cx="${R(x)}" cy="${R(T - z * 1.75)}" r="${R(z * 0.3)}"/>` + line(x, T - z * 0.9, x, T + 5 * z, 2.6, 'ph'); }
      else ['ok', 'early', 'ok', 'late'].forEach((t, i) => { const x = X(i) + z * 0.6; g += line(x, T - z * 0.9, x, T + 5 * z, 1.4, 'st') + verdictMark(t, x - markW(t, vz) / 2, T - z * 2.1, vz); });
      return svg(hw, th, g); };
    const opt = (k, on, t, p) => `<button class="mode" data-do="mode:${k}" aria-pressed="${on}"><h2>${t}${on ? `<svg class="mk blue" width="10" height="10" style="left:0;top:0">${loop(m ? 86 : 130, m ? 21 : 33, m ? 97 : 158, m ? 25 : 40, k === 'learn' ? 12 : 15, 4)}</svg>` : ''}</h2><p style="margin-top:${m ? 12 : 22}px">${p}</p>${demo(k === 'learn')}</button>`;
    const inc = pianoScore({ w: pw, s, per: m ? 2 : 4, hands: S.hands });
    return { html: `<section class="sheet" style="left:${L}px;width:${w}px;top:${m ? 0 : 8}px;bottom:${m ? 8 : 24}px"><div class="in scrolls"><div style="padding:${m ? '12px 16px 8px' : '26px var(--pd) 0'}"><div class="head" style="justify-content:space-between">${title('歡樂頌', '貝多芬，8 小節')}<button class="txt" data-do="nav:找曲子">換一首</button></div>
      ${m || H < 660 ? '' : `<div style="height:${R(inc.H)}px;overflow:hidden" id="inc">${inc.html}</div>`}<div style="display:grid;grid-template-columns:${m ? '1fr' : '1fr 1fr'};column-gap:80px;row-gap:22px;margin-top:${m ? 18 : 30}px;padding-left:${m ? 0 : 0}px">${opt('learn', learn, '學（等待）', '停在下一組音，等你彈對才往下。')}${opt('test', !learn, '考（節奏）', '照拍子一直走，標出準、早、晚。')}</div></div></div></section>`,
      ready(r) { if ($('#inc', r)) { follower($('#inc', r), inc, { kind: 'piano', hands: S.hands, loopOn: false }); } } };
  };

  /* play */
  const live1 = STAGE.live;
  VIEW.pianoPlay = () => {
    const { W, H } = area(), m = phone(), pd = m ? 12 : 56, w = W - pd * 2, tap = S.input.piano === 'screen', lo = low(), one = m || lo, kh = lo ? 58 : m ? (tap ? 112 : 84) : 112, avail = H - kh - (m ? 40 : 52), live = S.mode === 'test' && ['mic', 'midi'].includes(S.input.piano);
    const s = m ? Math.min(w / 23.5, avail / 26) : lo ? Math.min(w / 44, avail / 25) : Math.min(w / 84, avail / 50), sc = pianoScore({ w, s, per: m ? 1 : lo ? 2 : 4, marks: live, gap: m ? 1.6 : 1.8 }), pad = one ? 0 : Math.max(0, (avail - sc.h) / 2);
    const kb = m ? (tap ? (S.hands === 'left' ? [43, 55] : [60, 69]) : [41, 69]) : tap ? [43, 69] : [36, 72];
    let fol, keys, last;
    return { html: `<section class="stage"><div style="padding:${m ? 8 : 14}px ${pd}px 0"><div class="crumb"><b>歡樂頌</b><span class="demo" id="hintline">${waiting() ? '停在這裡等你彈' + (S.hands === 'both' ? '右手' : '') + (m ? '' : S.hands === 'left' ? '。鍵盤 A S D F G 是低八度的 Do 到 Sol' : '。鍵盤 A S D F G 就是 Do 到 Sol') : live ? '判定是原型示意資料' : AG.learning() && S.input.piano !== 'watch' ? '等你彈對才往下，這裡由原型代彈' : { both: '雙手', right: '右手', left: '左手' }[S.hands]}</span></div></div><div style="position:absolute;top:${m ? 38 : 46}px;left:${pd}px;right:0;bottom:${kh}px;overflow:hidden"><div class="scroller" style="padding-top:${R(pad)}px">${sc.html}</div></div><div class="keys" style="height:${kh}px;padding:0 ${m ? 4 : pd}px">${keyboard(W - (m ? 8 : pd * 2), kh - 8, kb[0], kb[1], tap)}</div></section>`,
      ready(r) { fol = follower(r, sc, { kind: 'piano', hands: S.hands }); keys = (a) => $$(`[data-${a}]`, r); last = null; },
      frame(b, r) {
        const f = fol(b); if (live && f) live1(r, b);
        if (!f) return; if (one) $('.scroller', r).style.transform = `translateY(${-R(Math.min(f.yi * sc.step, Math.max(0, sc.h + pad + 8 - avail)))}px)`;
        const pick = (t) => [...(S.hands !== 'left' ? SONGS.ode.melody : []), ...(S.hands !== 'right' ? SONGS.ode.left : [])].filter((e) => (t === undefined ? 0 : t >= e.beat && t < e.beat + e.beats)), on = pick(b), nx = f.next ? pick(f.next.beat).filter((e) => e.beat === f.next.beat) : [];
        keys('key').forEach((k) => { const p = +k.dataset.key; k.classList.toggle('on', on.some((e) => e.pitch === p)); k.classList.toggle('nx', nx.some((e) => e.pitch === p) && !on.some((e) => e.pitch === p)); });
        keys('t').forEach((k) => { const e = on.find((q) => q.pitch === +k.dataset.t); k.classList.toggle('show', !!e); if (e) k.textContent = e.finger; }); keys('l').forEach((k) => k.classList.toggle('hide', on.some((e) => e.pitch === +k.dataset.l)));
      } };
  };
  const tabPlay = () => {
    const { W, H } = area(), m = phone(), i = S.instrument, n = i === 'guitar' ? 6 : 4, pd = m ? 14 : 56, w = W - pd * 2, lo = low(), one = m || lo, foot = m ? 74 : lo ? 52 : 92, avail = H - foot - (m ? 36 : 48);
    const t = m ? Math.min(32, avail / (n + 5.95) / 1.45) : lo ? avail / (n + 6) : 25, s = m ? 11 : lo ? 9 : Math.min(12.5, W / 90), sc = tabScore({ w, inst: i, s, t, per: m ? 1 : lo ? 2 : 4, both: !one, gap: one ? 0.9 : 1.1, marks: STAGE.judged() }), pad = one ? 6 : Math.max(0, (avail - sc.h) / 2);
    const say = (e) => { if (!e) return ''; const [si, f, fi] = POS[i][e.pitch]; return `${n - si} 弦${f ? ` ${f} 格，${['', '食指', '中指', '無名指', '小指'][fi]}` : '空弦'}`; }; let fol;
    return { html: `<section class="stage"><div style="padding:${m ? 8 : 14}px ${pd}px 0"><div class="crumb"><b>歡樂頌</b><span class="demo">${STAGE.judged() ? '判定是原型示意資料' : '最上面那條線是第 1 弦，最細'}</span></div></div><div style="position:absolute;top:${m ? 36 : 48}px;left:${pd}px;right:0;bottom:${foot}px;overflow:hidden"><div class="scroller" style="padding-top:${R(pad)}px">${sc.html}</div></div><div class="read" style="position:absolute;left:${pd}px;right:${pd}px;bottom:0;height:${foot}px;background:var(--paper);border-top:1px solid var(--rule);padding-top:${m ? 6 : lo ? 0 : 22}px"><b id="now"></b><span class="blue" id="nxt"></span></div></section>`,
      ready(r) { fol = follower(r, sc, { kind: 'tab' }); },
      frame(b, r) { const f = fol(b); live1(r, b); if (!f) return; if (one) $('.scroller', r).style.transform = `translateY(${-R(Math.min(f.yi * sc.step, Math.max(0, sc.h + pad + 8 - avail)))}px)`; $('#now', r).textContent = '現在彈 ' + say(f.cur); $('#nxt', r).textContent = f.next ? '接著 ' + say(f.next) : '最後一個音，讓它響完'; } };
  };

  VIEW.guitarPlay = () => {
    if (S.song === 'ode') return tabPlay();
    const { W, H } = area(), m = phone(), pd = m ? 16 : 56, iw = W - pd * 2, cw = m ? iw : (iw - 56) * 2 / 3, nw = m ? iw : (iw - 56) / 3;
    const lo = low(), mapS = 6.6, rows = [[0, 1, 2, 3, 4, 5, 6], [7, 8, 9, 10, 11, 12, 13]], c = m || lo ? null : chart({ w: iw, s: mapS, rows, bw: iw / 7, gapY: 12, marks: S.input.guitar === 'mic' }), room = c ? H - c.h - 18 : H;
    const S1 = lo ? { g: 92, s: 9 } : m ? { g: Math.min(158, (H - 350) / 2.2), s: 11 } : { g: Math.min(264, (room - 252) / 1.5, cw * 0.44), s: Math.min(17, cw / 28) }, S2 = m || lo ? { g: 84, s: 7 } : { g: Math.min(150, nw * 0.46), s: Math.min(10, nw / 26) };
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
    return { html: `<section class="stage"><div class="work"><div><div class="crumb" style="margin-bottom:${m ? 4 : 14}px"><b>小星星</b>${m ? '' : `<span class="demo" style="display:flex;align-items:center;gap:8px">${S.input.guitar === 'mic' ? '<span style="margin-right:20px">判定是原型示意資料</span>' : ''}${svg(16, 16, gl('stringsDownBow', 1, 15, 11))}往下刷${DU() ? svg(14, 20, gl('stringsUpBow', 2, 19, 9)) + '往上刷' : ''}</span>`}</div><div id="big"></div></div><div><div class="hand flag" id="flag"></div><div id="small" style="margin-top:${m ? 8 : R(off)}px"></div></div></div>${c ? `<div class="map">${c.html}</div>` : ''}</section>`,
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
    const { W, H } = area(), m = phone(), lo = low(), w = m ? W : Math.min(1000, W), L = m ? 0 : (W - w) / 2, c = m ? 43 : Math.min(82, (w - 348) / 8), lh = c * 2.16, px = m ? 15 : 56, top = m ? 188 : 0, mg = m ? 0 : 236;
    const side = m ? `<div style="position:absolute;left:0;right:0;top:0;height:${top}px;padding:8px 16px 0;display:flex;gap:22px;border-bottom:1px solid var(--rule);background:var(--paper);z-index:2"><div id="gn"></div><div><div class="hand tip" id="cnt" style="font-size:24px"></div><div id="gx" style="margin-top:4px"></div></div></div>` : `<div class="margin" style="right:36px;top:${lo ? 8 : R(lh * 0.9)}px;width:${mg - 36}px"><div id="gn"></div><div class="hand tip" id="cnt" style="font-size:30px;margin:${lo ? 6 : 34}px 0 8px;text-align:center"></div><div id="gx" style="padding-left:38px"></div></div>`;
    let li = -9, ck = '';
    return { html: `<section class="sheet" style="left:${L}px;width:${w}px;top:0;bottom:0"><div class="in" style="top:${top}px"><div class="song scroller" style="--c:${c}px;padding:${m ? 10 : 24}px ${px}px 0;position:relative">${songSheet(c)}<p class="hand lead" style="font-size:24px;padding:24px 0">唱完了。</p></div></div>${side}</section>`,
      ready(r) { $('.song', r).insertAdjacentHTML('beforeend', `<svg class="mk lead" id="ul" width="${c * 8}" height="20" style="left:${px}px;top:${(m ? 10 : 24) + c * 1.56}px">${stroke(0, 6, c * 7.7, 5, 14, m ? 4 : 6, 3)}</svg><svg class="mk" width="10" height="10" style="left:0;top:0">${Object.entries(RESULT.ukulele.marks).map(([a, k]) => `<g data-m="${a}">${verdictMark(k, px + (a % 8) * c + c * 0.42, (m ? 10 : 24) + (lineOf(+a) + 1) * lh + c * 0.2, m ? 16 : 22)}</g>`).join('')}</svg>`); },
      frame(b, r) {
        const k = lineOf(b), at = k < 0 ? 0 : 8 + k * 8; $('#ul', r).style.clipPath = `inset(-20px ${R(100 - ((b - at) / 7.7) * 96)}% -20px -10px)`;
        if (k !== li) { li = k; $$('.ln', r).forEach((n) => { const i = +n.dataset.l; n.classList.toggle('cur', i === k); n.classList.toggle('done', i < k); }); $('.scroller', r).style.transform = `translateY(${-R(Math.max(0, k) * lh)}px)`; $('#ul', r).style.top = (m ? 10 : 24) + (k + 1) * lh + c * 1.56 + 'px'; }
        const h = Math.floor(b * 2) / 2; if (h === ck) return; ck = h; live1(r, b); $$('.ln.cur [data-a]', r).forEach((n) => { const a = +n.dataset.a; n.classList.toggle('hit1', a <= b && b < a + (DU() && ((a % 2 === 1) || a % 1) ? 0.5 : 1)); });
        const now = chordAt(b), nx = AG.nextChange(b), gn = $('#gn', r), gx = $('#gx', r);
        if (gn.dataset.c !== now.chord) { gn.dataset.c = now.chord; gn.innerHTML = grid(now.chord, m ? 108 : lo ? 104 : 200, { inst: 'ukulele' }).html; }
        const id = nx ? nx.chord + nx.beat : ''; if (gx.dataset.c !== id) { gx.dataset.c = id; const z = m ? 92 : lo ? 64 : 124; gx.innerHTML = nx ? grid(nx.chord, z, { inst: 'ukulele' }).html : ''; $$('.cue', r).forEach((n) => n.remove()); const el = nx && $(`[data-c="${nx.beat}"].ch`, r); if (el) { el.insertAdjacentHTML('beforeend', `<svg class="mk blue cue" width="10" height="10" style="left:0;top:0">${loop(c * 0.16, c * 0.18, c * 0.32, c * 0.27, nx.beat, m ? 2.6 : 3.6)}</svg>`); redraw(el); } }
        $('#cnt', r).textContent = nx ? `再 ${Math.ceil(nx.beat - Math.floor(b))} 拍換 ${nx.chord}` : `${now.chord} 唱到最後`;
      } };
  };

  /* result: the same score, marked */
  const tally = () => { const r = res(), z = phone() ? 20 : 26; return `<div class="tally">${Object.entries(WORD).map(([k]) => `<span>${svg(markW(k, z), z * 1.3, verdictMark(k, 0, z * 0.65, z))}<b>${r[k]}</b></span>`).join('')}</div>`; };
  const noteBlock = (extra = '') => `<p class="hand note">${res().advice}</p>${extra}`;
  VIEW.pianoResult = () => {
    const { W, H } = area(), m = phone(), L = side(), w = W - 2 * L, pd = m ? 12 : pad(), pw = w - pd * 2, st = m || mid(), s = m ? pw / 33 : st ? Math.min(pw / 44, 9.4) : Math.max(8, Math.min(pw / 88, (H - 200) / 51)), sc = pianoScore({ w: pw, s, per: st ? 2 : 4, marks: true, hands: 'both' });
    return { html: `<section class="sheet" style="left:${L}px;width:${w}px;top:${m ? 0 : 8}px;bottom:-12px"><div class="in scrolls"><div style="padding:${m ? '14px 12px 40px' : '24px var(--pd) 30px'}"><div style="display:flex;${st ? 'flex-direction:column;gap:6px' : 'justify-content:space-between;align-items:flex-start;gap:48px'};margin-bottom:${m ? 8 : 6}px"><div style="flex:none"><div class="head"><h1>歡樂頌</h1><span class="demo">原型示意資料</span></div>${tally()}</div><div style="max-width:21em">${noteBlock()}<p class="hint">每小節右下角是熟練度，打勾就是熟了。</p></div></div>${sc.html}</div></div></section>`, ready(r) { $$('.marks', r).forEach(redraw); } };
  };
  VIEW.guitarResult = () => {
    if (S.song === 'ode') return tabResult();
    const { W, H } = area(), m = phone(), L = side(), w = W - 2 * L, st = m || mid(), pd = m ? 16 : pad(), sd = st ? 0 : 350, pw = w - pd * 2 - sd, rows = m ? [[0, 1], [2, 3], [4, 5], [6, 7], [8, 9], [10, 11], [12, 13]] : [[0, 1], [2, 3, 4, 5], [6, 7, 8, 9], [10, 11, 12, 13]], s = m ? 7.6 : Math.max(8, Math.min(12, (H - 150) / 48));
    const c = chart({ w: pw, s, rows, bw: pw / (m ? 2 : 4), gapY: st ? 26 : Math.max(s * 2.4, (H - 130) / 4 - 8.4 * s - 8), marks: true }), z = m ? 100 : 122;
    const swap = `<div style="display:flex;align-items:center;gap:6px;margin-top:${m ? 4 : 22}px">${grid('C', z, { inst: 'guitar' }).html}<svg class="red" width="44" height="30">${stroke(2, 14, 40, 12, 6, 4, -5)}${stroke(28, 3, 41, 12, 7, 4, 0)}${stroke(41, 12, 29, 23, 8, 4, 0)}</svg>${grid('G', z, { inst: 'guitar' }).html}</div>`;
    const aside = noteBlock(swap);
    return { html: `<section class="sheet" style="left:${L}px;width:${w}px;top:${m ? 0 : 8}px;bottom:-12px"><div class="in scrolls"><div style="padding:${m ? '14px 16px 40px' : '26px var(--pd) 30px'}"><div class="head"><h1>小星星</h1><span class="demo">原型示意資料</span></div>${st ? tally() + `<div class="asid">${aside}</div>` + `<div style="margin-top:20px">${c.html}</div>` : `<div style="display:grid;grid-template-columns:${pw}px 1fr;gap:44px;margin-top:18px"><div>${c.html}</div><div>${tally()}<div style="height:22px"></div>${aside}</div></div>`}</div></div></section>`, ready(r) { $$('.marks', r).forEach(redraw); } };
  };
  const tabResult = () => {
    const { W, H } = area(), m = phone(), L = side(), w = W - 2 * L, pd = m ? 12 : pad(), st = m || mid(), pw = w - pd * 2, n = S.instrument === 'guitar' ? 6 : 4, { s, t, both } = tabFit(m, n, H - 170), sc = tabScore({ w: pw, inst: S.instrument, s, t, per: m ? 2 : 4, both, marks: true, gap: 1.2 });
    return { html: `<section class="sheet" style="left:${L}px;width:${w}px;top:${m ? 0 : 8}px;bottom:-12px"><div class="in scrolls"><div style="padding:${m ? '14px 12px 40px' : '24px var(--pd) 30px'}"><div style="display:flex;${st ? 'flex-direction:column;gap:6px' : 'justify-content:space-between;align-items:flex-start;gap:48px'};margin-bottom:10px"><div style="flex:none"><div class="head"><h1>歡樂頌</h1><span class="demo">原型示意資料</span></div>${tally()}</div><div style="max-width:21em">${noteBlock()}</div></div>${sc.html}</div></div></section>`, ready(r) { $$('.marks', r).forEach(redraw); } };
  };
  VIEW.ukuleleResult = () => {
    if (S.song === 'ode') return tabResult();
    const { W, H } = area(), m = phone(), st = m || mid(), c = m ? 42 : st ? Math.min(74, (W - 48 - 64) / 8.4) : Math.max(47, Math.min(62, (H - 118) / 12.7)), w = m ? W - 16 : st ? W - 48 : 8 * c + 580, L = m ? 8 : (W - w) / 2, lh = c * 2.16, px = m ? 7 : 60;
    let mk = ''; const spot = (b) => [((b - 8) % 8) * c, Math.floor((b - 8) / 8) * lh];
    [28, 36].forEach((b, i) => { const [x, y] = spot(b); mk += `<g class="red">${loop(x - c * 0.04, y + c * 0.84, c * 2.16, c * 1.0, i + 33, m ? 3.4 : 4.4)}</g>`; }); { const [x, y] = spot(28); mk += here(x + c * 2.5, y - c * 0.1, m ? 20 : 26); }
    Object.entries(RESULT.ukulele.marks).forEach(([b, k]) => { const [x, y] = spot(+b); mk += verdictMark(k, x + c * 0.36, y + c * 0.24, m ? 16 : 22); });
    let ls = ''; for (let i = 0; i < 6; i++) ls += songLine(i, c, 'div');
    return { html: `<section class="sheet" style="left:${L}px;width:${w}px;top:${m ? 0 : 8}px;bottom:-12px"><div class="in scrolls"><div style="padding:${m ? '14px 7px 40px' : `26px ${st ? 32 : 60}px 20px`}"><div class="head"><h1>小星星</h1><span class="demo">原型示意資料</span></div>${st ? tally() + noteBlock() : ''}<div style="display:flex;gap:56px;margin-top:${m ? 14 : 8}px"><div class="song" style="--c:${c}px;position:relative;color:var(--ink);flex:none">${ls}<svg class="mk marks" width="10" height="10" style="left:0;top:0">${mk}</svg></div>${st ? '' : `<div>${tally()}<div style="height:26px"></div>${noteBlock()}<div style="display:flex;gap:24px;margin-top:26px">${grid('F', 120, { inst: 'ukulele' }).html}${grid('C', 120, { inst: 'ukulele' }).html}</div></div>`}</div></div></div></section>`,
      ready(r) { $$('.ln', r).forEach((n) => { n.style.color = 'inherit'; }); $$('.marks', r).forEach(redraw); } };
  };

  /* ---------- chrome ---------- */
  const IC = { play: '<path d="M7 4.500v15l12-7.500z" fill="currentColor"/>', pause: '<path d="M8 5v14M16 5v14" stroke-width="4" stroke-linecap="butt"/>', out: '<path d="M6 6l12 12M18 6 6 18"/>', set: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.500"/><circle cx="8" cy="17" r="2.500"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.500v2.500M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300l1.800 1.800M16.900 16.900l1.800 1.800M18.700 5.300l-1.800 1.800M7.100 16.900l-1.800 1.800"/>', moon: '<path d="M19.500 14.500A8 8 0 0 1 9.500 4.500a8 8 0 1 0 10 10z"/>', menu: '<path d="M4 7h16M4 12h16M4 17h16"/>' };
  const ic = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`;
  const bpm = () => Math.round(SONGS[S.song].bpm * S.speed);
  const pick = (k, cur, opts) => `<div class="pick">${opts.map(([v, t]) => `<button data-do="${k}:${v}" aria-pressed="${v === cur}">${t}</button>`).join('')}</div>`;
  const VW = {}; const Qy = new URLSearchParams(location.search); // ?view= and ?theme= win for this page only, used by colors.html
  Object.keys(LABEL).forEach((i) => { try { VW[i] = localStorage.getItem('arpeglow.view.' + i); } catch {} VW[i] = Qy.get('view') || VW[i] || 'big'; });
  const big = () => VW[S.instrument] === 'big';
  const HANDS = [['both', '雙手'], ['right', '右手'], ['left', '左手']];
  const tempo = () => `<div class="tempo" role="group" aria-label="速度"><button data-do="slow" aria-label="慢一點">−</button><output id="bpm">${bpm()} 拍</output><button data-do="fast" aria-label="快一點">＋</button></div>`;
  function bar() {
    const b = $('#bar'), k = S.screen, go = (t, d) => `<button class="go" data-do="${d}">${ic('play')}${t}</button>`, sett = `<button class="wi" data-do="more" aria-label="練習設定" aria-expanded="false">${ic('set')}<span class="wl">設定</span></button>`;
    if (k === 'home') { const at = stopAt(), n = barOf(at) + 1; b.innerHTML = go(at ? (S.instrument === 'ukulele' && S.song === 'twinkle' ? '從這句接著唱' : `從第 ${n} 小節接著彈`) : '開始彈', 'resume') + (at ? `<button data-do="top">從頭${phone() ? '' : '開始'}</button>` : '') + `<span class="sp"></span>${phone() ? '<span class="brk2"></span>' : ''}<button data-do="entry">換練法</button>${phone() ? '<span class="sp"></span>' : ''}${tempo()}`; }
    else if (k === 'entry') b.innerHTML = S.instrument === 'piano' ? go('開始', 'start') + `<span class="sp"></span>${phone() ? tempo() + '<span class="brk2"></span>' : ''}${pick('hands', S.hands, HANDS)}${phone() ? '' : tempo()}` : `<button data-do="home">回到上次的譜</button><span class="sp"></span>${tempo()}`;
    else if (k === 'result') b.innerHTML = go('再練一次', 'again') + `<button data-do="againslow">放慢再練</button><span class="sp"></span><button data-do="home">回到譜</button>`;
    else {
      const n = nBars(), ticks = Array.from({ length: n + 1 }, (_, i) => `<line x1="${(i / n) * 100}%" x2="${(i / n) * 100}%" y1="${i % 4 && i !== n ? 17 : 12}" y2="${i % 4 && i !== n ? 27 : 32}" class="tk" stroke-width="1.500"/>`).join('');
      b.innerHTML = `<button data-do="exit" class="wi" aria-label="離開練習">${ic('out')}<span class="wl">離開</span></button><button class="go round" id="pp" data-do="toggle"></button><button class="stat" data-do="prep" title="重新設定聲音來源"><i></i><span id="st" class="stx"></span></button><div class="pos"><output id="bn"></output><div class="scrub"><svg><line x1="0" x2="100%" y1="22" y2="22" class="tk" stroke-width="1.500"/>${ticks}<line id="done" x1="0" x2="0" y1="22" y2="22" class="dn" stroke-width="4"/><circle id="knob" cy="22" r="8" class="kn"/></svg><input type="range" id="rg" min="0" max="${SONGS[S.song].total - 1}" step="1" aria-label="樂曲位置，以拍計"></div></div><span class="brk"></span>${phone() ? `<button class="vw1" data-do="view:${big() ? 'full' : 'big'}">${big() ? '整頁譜' : '大字'}</button>` : `<div class="pick vw" role="group" aria-label="練習畫面">${[['big', '大字'], ['full', '整頁譜']].map(([v, t]) => `<button data-do="view:${v}" aria-pressed="${VW[S.instrument] === v}">${t}</button>`).join('')}</div>`}${tempo()}${sett}`;
    }
  }
  function status() {
    const p = $('#pp'); if (p) { const on = S.playing; if (p.dataset.on !== String(on)) { p.dataset.on = on; p.innerHTML = ic(on ? 'pause' : 'play'); p.setAttribute('aria-label', on ? '暫停' : '播放'); } $('#st').textContent = AG.statusText(); $('.stat i').classList.toggle('live', ['mic', 'midi'].includes(S.input[S.instrument])); }
    const o = $('#bpm'); if (o) o.textContent = `${bpm()} 拍`;
  }
  const dark = () => document.documentElement.dataset.theme === 'dark';
  function head() {
    $('#top').innerHTML = `<div class="logo"><img src="brandmark.svg" alt="" width="32" height="32"><span>Arpeglow</span></div><button id="menu" data-do="menu" aria-label="選單" aria-expanded="false">${ic('menu')}</button><nav id="nav" aria-label="主要頁面">${NAV[S.instrument].map((t, i) => `<button data-do="nav:${t}" ${i ? '' : 'aria-current="page"'}>${t}</button>`).join('')}</nav><button id="theme" data-do="theme" aria-label="${dark() ? '換成淺色' : '換成深色'}">${ic(dark() ? 'sun' : 'moon')}</button><div id="parts" role="group" aria-label="樂器">${Object.keys(LABEL).map((i) => `<button data-do="inst:${i}" style="--me:var(--c-${i})" aria-pressed="${i === S.instrument}"><span>${LABEL[i]}</span></button>`).join('')}</div>`;
  }
  function more() {
    const p = S.instrument === 'piano', row = (t, h) => `<div><dt>${t}</dt><dd>${h}</dd></div>`;
    $('#more').innerHTML = `<h2>練習設定</h2><dl>${p ? row('練法', pick('mode', S.mode, [['learn', '學（等待）'], ['test', '考（節奏）']])) + row('手', pick('hands', S.hands, HANDS)) : S.song === 'twinkle' ? row('刷法', pick('strum', S.strum, [['D D D D', '每拍往下'], ['D DU D DU', '下、下上']])) : ''}${row('速度', pick('speed', String(S.speed), [['0.6', '六成'], ['0.8', '八成'], ['1', '原速']]))}${row('伴奏聲音', pick('sound', String(S.sound), [['true', '開'], ['false', '關']]))}${p && S.input.piano === 'midi' ? row('電腦發聲', pick('monitor', String(S.monitor), [['true', '開'], ['false', '關']]) + '<p class="hint">琴自己會出聲時關掉，才不會每個音聽到兩次。</p>') : ''}${row('畫面', pick('themeto', dark() ? 'dark' : 'light', [['light', '淺色'], ['dark', '深色']]))}</dl><div class="row"><button class="act" data-do="rewind">從頭開始</button><button class="act" data-do="more">關閉</button></div>`;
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
    if (i === 'piano' && step === 2) h = `<h1 id="prep-t">按一下琴上的任何一個鍵</h1><div class="own" role="group" aria-labelledby="own-t"><h2 id="own-t">這台琴自己會出聲嗎？</h2>${[['false', '會（數位鋼琴），電腦不發聲'], ['true', '不會，用電腦的鋼琴音色發聲']].map(([k, t]) => `<button data-do="monitor:${k}" aria-pressed="${String(S.monitor) === k}">${t}</button>`).join('')}<p class="hint">不選也可以，之後在練習設定裡改。</p></div><div class="onekey" role="button" tabindex="0" data-do="heard" aria-label="按中央 C">${svg(400, 92, Array.from({ length: 10 }, (_, q) => `<rect class="kw" x="${q * 40}" y="2" width="40" height="88"/>`).join('') + [0, 1, 3, 4, 5, 7, 8].map((q) => `<rect class="kb" x="${q * 40 + 27}" y="2" width="25" height="54"/>`).join('') + `<g class="blue">${loop(140, 71, 25, 17, 6, 3.4)}</g>`)}</div><p class="hint">原型不會真的連線，點一下鍵盤代替。</p><div class="row"><button class="txt" data-do="step:0">換別的方式</button></div>`;
    else if (i === 'piano') h = step === 1 ? `<h1 id="prep-t">讓我們聽見琴聲</h1><p>${MIC}</p><div class="row"><button class="act solid" data-do="fin:mic">開啟麥克風</button><button class="txt" data-do="step:0">換別的方式</button></div>` : `<h1 id="prep-t">你要用什麼彈</h1><div class="src">${[['step:2', 'MIDI 琴', '用 USB 線接上，音最準'], ['step:1', '麥克風', '放在琴旁邊，聽你彈'], ['fin:screen', '螢幕與電腦鍵盤', '試彈，不計分']].map(([d, t, p], k) => `<button data-do="${d}">${[svg(84, 52, staff(2, 0, 0, 1) + Array.from({ length: 7 }, (_, q) => `<rect class="kw" x="${q * 12}" y="6" width="12" height="40"/>`).join('') + [0, 1, 3, 4, 5].map((q) => `<rect class="kb" x="${q * 12 + 8.500 + [-1, 1, 0, -1, 0, 1][q]}" y="6" width="7" height="25"/>`).join('')), svg(84, 52, `<rect class="kb" x="33" y="3" width="18" height="29" rx="9"/><path d="M26 21v4a16 16 0 0 0 32 0v-4M42 41v9M33 50h18" fill="none" stroke="currentColor" stroke-width="2.500"/>`), svg(84, 52, ['A', 'S', 'D'].map((c, q) => `<rect class="kw" x="${q * 28 + 1}" y="13" width="25" height="28" rx="3"/><text x="${q * 28 + 13.500}" y="32" text-anchor="middle" style="font:700 15px var(--ui);fill:var(--keyfg)">${c}</text>`).join(''))][k]}<span><b>${t}</b><small>${p}</small></span></button>`).join('')}</div>`;
    else if (i === 'guitar') h = step === 1 ? `<h1 id="prep-t">彈一下最粗的第 6 弦</h1>${strings()}<p class="hint">原型不會真的收音，點一下圈起來的那條弦代替。</p><div class="row">${watch}</div>` : `<h1 id="prep-t">讓我們聽見你的吉他</h1>${pick('gt', S.guitarType, [['acoustic', '木吉他'], ['electric', '電吉他']])}<p>${S.guitarType === 'acoustic' ? '把裝置放在音孔前面，大約一個手臂的距離。' : '音箱開小聲，裝置放在音箱旁邊。'}${MIC}</p><div class="row"><button class="act solid" data-do="step:1">開啟麥克風</button>${watch}</div>`;
    else h = `<h1 id="prep-t">${step === 1 ? '彈一下第 4 弦' : '你的第 4 弦是哪一種'}</h1>${step === 1 ? '' : pick('ug', S.ukeG, [['high', '高音 G'], ['low', '低音 G']])}${ukeStaff()}<div class="tunes">${['G', 'C', 'E', 'A'].map((n, k) => `<button data-do="tune:${k}" aria-label="第 ${4 - k} 弦 ${n}，聽參考音"><b>${n}</b><small>${4 - k} 弦</small></button>`).join('')}</div>${step === 1 ? `<p class="hint">原型不會真的收音，點上面的 G 代替。</p><div class="row">${watch}</div>` : `<p>每次開始前都先調音，尼龍弦很容易跑掉。點弦名聽參考音。</p><p class="hint">${MIC}</p><div class="row"><button class="act solid" data-do="step:1">開啟麥克風</button>${watch}</div>`}`;
    const p = $('#prep'), had = p.contains(document.activeElement), act = document.activeElement?.dataset?.do; p.innerHTML = x + h; (had && $(`[data-do="${act}"]`, p) || $('.act.solid,.src button,.onekey,.strs[tabindex],.tunes button', p))?.focus({ preventScroll: true, focusVisible: false });
  }

  /* ---------- wiring ---------- */
  const waiting = () => S.instrument === 'piano' && S.screen === 'play' && S.mode === 'learn' && S.input.piano === 'screen';
  let toastT; const toast = (t) => { const n = $('#toast'); n.textContent = t; n.classList.add('open'); clearTimeout(toastT); toastT = setTimeout(() => n.classList.remove('open'), 2200); };
  let view, key = '', pending = null, shown = '', prepKey = '';
  function build() {
    const root = $('#desk'), old = root.getBoundingClientRect(), was = shown, lean = !still && !S.frozen && S.screen === 'play' && was === S.instrument + 'home' && leanFrom(root); document.body.dataset.screen = S.screen; document.body.dataset.inst = document.documentElement.dataset.inst = S.instrument; openMore(false); head(); bar();
    const cap = S.screen[0].toUpperCase() + S.screen.slice(1); view = S.screen === 'play' && big() ? STAGE.make() : VIEW[S.instrument + cap](); root.innerHTML = view.html; view.ready?.(root); shown = S.instrument + S.screen;
    if (lean) leanIn(root, lean, old);
  }
  /* home to stage, once: the bookmarked bar of the open score grows until it is the stage */
  let goT = 0;
  function leanFrom(root) {
    const bars = $$('.sheet [data-from]', root).filter((n) => +n.dataset.from <= S.beat).sort((a, b) => b.dataset.from - a.dataset.from), r = bars[0]?.getBoundingClientRect(); if (!r) return null;
    const ghost = document.createElement('div'), tops = $$('.scrolls', root).map((n) => [n, n.scrollTop]); ghost.className = 'ghost'; ghost.inert = true; ghost.append(...root.childNodes); return { r, ghost, tops };
  }
  function leanIn(root, { r, ghost, tops }, old) {
    const st = $('.stage,.sheet', root), now = root.getBoundingClientRect(), b = ($('.bigbox', st) || st).getBoundingClientRect(), k = Math.min(b.width / r.width, b.height / r.height, 3.4), cx = r.x + r.width / 2, cy = r.y + r.height / 2, bx = b.x + b.width / 2, by = b.y + b.height / 2, o = { duration: 600, easing: 'cubic-bezier(.45,.05,.2,1)', fill: 'both' };
    ghost.style.cssText = `top:${old.top - now.top}px;height:${old.height}px;transform-origin:${cx - old.x}px ${cy - old.y}px`; root.append(ghost); tops.forEach(([n, t]) => { n.scrollTop = t; });
    st.animate([{ transformOrigin: `${bx - now.x}px ${by - now.y}px`, transform: `translate(${cx - bx}px,${cy - by}px) scale(${1 / k})` }, { transformOrigin: `${bx - now.x}px ${by - now.y}px`, transform: 'none' }], { ...o, fill: 'none' });
    ghost.animate([{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.42 }, { opacity: 0, offset: 0.66 }, { transform: `translate(${bx - cx}px,${by - cy}px) scale(${k})`, opacity: 0 }], o).onfinish = () => ghost.remove();
  }
  const viewKey = () => [S.instrument, S.screen, S.song, S.mode, S.hands, S.strum, S.input[S.instrument], VW[S.instrument], epoch, innerWidth, innerHeight].join();
  function frame() {
    if (S.screen !== 'play') return; const now = Math.max(0, S.beat); // the shared clock can dip a hair below 0 on its first frame
    view.frame?.(now, $('#desk')); const p = now / SONGS[S.song].total, k = $('#knob'); if (!k) return;
    k.setAttribute('cx', p * 100 + '%'); $('#done').setAttribute('x2', p * 100 + '%'); const n = barOf(now) + 1, o = $('#bn'); if (o.dataset.n !== String(n)) { o.dataset.n = n; o.textContent = `第 ${n} 小節，共 ${nBars()}`; }
    const rg = $('#rg'), v = String(Math.floor(now)); if (rg.value !== v) { rg.value = v; rg.setAttribute('aria-valuetext', `第 ${n} 小節第 ${(Math.floor(S.beat) % 4) + 1} 拍`); }
  }
  function doPlay() { if (S.playing) return; AG.play(); }
  const startAt = (beat, song = S.song) => { pending = { beat }; AG.go(S.instrument, 'play', song); };
  let epoch = 0;
  const leave = () => { LAST[S.instrument] = { song: S.song, beat: barOf(S.beat) * 4 }; AG.go(S.instrument, 'home', S.song); };
  AG.on(() => {
    if (pending && S.screen === 'play') S.beat = pending.beat;
    const k = viewKey(); if (k !== key) { key = k; build(); frame(); } status(); const pk = [S.prepareOpen, S.instrument, S.guitarType, S.ukeG, S.monitor, step].join(); if (!S.prepareOpen) step = 0; if (pk !== prepKey) { prepKey = pk; prep(); }
    if (S.screen === 'result') LAST[S.instrument] = { song: S.song, beat: barOf(res().focusBeat) * 4 };
    if (pending && S.screen === 'play') { const p = pending; pending = null; AG.seek(p.beat); clearTimeout(goT); goT = setTimeout(() => { if (S.screen !== 'play' || S.playing) return; waiting() && S.prepared.piano ? status() : doPlay(); }, still ? 0 : 640); }
  });
  AG.onFrame(frame);
  const setView = (v) => { VW[S.instrument] = v; try { localStorage.setItem('arpeglow.view.' + S.instrument, v); } catch {} keep(() => AG.set({})); };
  const setTheme = (t, save) => { document.documentElement.dataset.theme = t; if (save) try { localStorage.setItem('arpeglow.theme', t); } catch {} head(); if ($('#more').classList.contains('open')) more(); };
  matchMedia('(prefers-color-scheme:dark)').addEventListener('change', (e) => { let own = Qy.get('theme'); try { own ||= localStorage.getItem('arpeglow.theme'); } catch {} if (!own) setTheme(e.matches ? 'dark' : 'light'); });

  const DO = {
    monitor: (v) => { AG.set({ monitor: v === 'true' }); try { localStorage.setItem('arpeglow.monitor', v); } catch {} if (S.prepareOpen) { prepKey = ''; AG.set({}); } else more(); },
    heard: () => { if (S.monitor) AG.piano(60, { own: true }); DO.fin('midi'); },
    view: setView, theme: () => { setTheme(dark() ? 'light' : 'dark', true); $('#theme').focus({ preventScroll: true }); }, themeto: (t) => setTheme(t, true),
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
    const f = e.target.closest('[data-from]'); if (f && !e.target.closest('[data-do]')) { const b = +f.dataset.from; return S.screen === 'play' ? AG.seek(b) : startAt(b); }
    const d = e.target.closest('[data-do]'); if (!d) { if (!e.target.closest('#more')) openMore(false); if (!e.target.closest('#nav')) $('#nav')?.classList.remove('open'); return; } const [k, v] = d.dataset.do.split(/:(.*)/), inBar = e.detail && d.closest('#bar'); if (k !== 'more' && !e.target.closest('#more') && !['slow', 'fast'].includes(k)) openMore(false); DO[k](v); if (inBar) document.activeElement?.blur(); // after a mouse or touch press, Space belongs to play again
  });
  $('#bar').addEventListener('input', (e) => { if (e.target.id === 'rg') AG.seek(+e.target.value); });
  const KEYS = { a: 60, w: 61, s: 62, e: 63, d: 64, f: 65, t: 66, g: 67, y: 68, h: 69 };
  function press(p) {
    if (S.input.piano !== 'midi' || S.monitor) AG.piano(p, { own: true }); if (!waiting() || S.playing) return; const at = AG.goalBeat(), want = S.hands === 'left' ? SONGS.ode.left.filter((e) => at >= e.beat && at < e.beat + e.beats) : [AG.current(at)]; // judged at once, the picture eases after it
    if (!want.some((e) => e?.pitch === p)) { toast('再看一次，紙上圈黑的是哪個音'); return; }
    const nx = (S.hands === 'left' ? SONGS.ode.left : SONGS.ode.melody).find((e) => e.beat > at); if (nx) AG.glide(nx.beat); else AG.go('piano', 'result', 'ode');
  }
  $('#desk').addEventListener('pointerdown', (e) => { const k = e.target.closest('[data-k]'); if (k) press(+k.dataset.k); });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (S.prepareOpen) DO.shut(); else if ($('#more').classList.contains('open')) openMore(false); else if (S.screen === 'play') leave(); return; }
    if (S.prepareOpen) { if ((e.key === ' ' || e.key === 'Enter') && ['hear', 'heard'].includes(e.target.dataset?.do)) { e.preventDefault(); DO[e.target.dataset.do](); } return; }
    const g = e.target.closest?.('g[data-from]'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); g.dispatchEvent(new MouseEvent('click', { bubbles: true })); return; }
    if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); if (S.screen === 'play') DO.toggle(); else if (S.screen === 'home') DO.resume(); return; }
    const p = KEYS[e.key.toLowerCase()] - (S.hands === 'left' ? 12 : 0); if (p && !e.repeat && !e.ctrlKey && !e.metaKey && S.instrument === 'piano' && S.screen === 'play') press(p);
  });
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => AG.set({}), 120); });
  try { if (localStorage.getItem('arpeglow.monitor') === 'false') S.monitor = false; } catch {}
  window.APP = { view: () => view }; // for the layout checks
  AG.start();
  // the giant glyphs are placed by their real ink, so lay the stage out again once the fonts are in
  Promise.all([document.fonts.load('700 200px "Libre Franklin"', 'CDEFGAB0123456789'), document.fonts.load('700 200px "Noto Serif TC"', '滿' + EV.map((e) => e.lyric || '').join('')), document.fonts.load('700 40px "STIX Two Text"', '12345')]).then(() => { STAGE.reset(); epoch++; AG.set({}); }, () => {});
})();

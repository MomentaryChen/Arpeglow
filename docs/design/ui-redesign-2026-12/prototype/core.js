/* Shared by the three directions: song data, fingerings, clock, sound, simulated input, hash routing. No styling here. */
(() => {
  // strings left -> right as in a chord diagram (guitar 6th..1st, ukulele 4th..1st); null = not played
  const p = (f, g) => ({ frets: [...f].map((c) => (c === 'x' ? null : +c)), fingers: [...g].map((c) => +c || null) });
  const SHAPES = {
    guitar: { C: p('x32010', 'x32010'), F: p('xx3211', 'xx3211'), G: p('320003', '210003') },
    ukulele: { C: p('0003', '0003'), F: p('2010', '2010'), G: p('0232', '0132') },
  };
  const OPEN = { guitar: [40, 45, 50, 55, 59, 64], ukulele: [67, 60, 64, 69] };
  const STRING_NAMES = { guitar: ['E', 'A', 'D', 'G', 'B', 'E'], ukulele: ['G', 'C', 'E', 'A'] };

  // Twinkle: events {beat, beats, chord, lyric, line}; line -1 is the intro
  const LINES = [
    ['C一閃', 'C一閃', 'F亮晶', 'C晶'], ['F滿天', 'C都是', 'G小星', 'C星'], ['C掛在', 'F天上', 'C放光', 'G明'],
    ['C好像', 'F許多', 'C小眼', 'G睛'], ['C一閃', 'C一閃', 'F亮晶', 'C晶'], ['F滿天', 'C都是', 'G小星', 'C星'],
  ];
  const tw = [{ beat: 0, beats: 4, chord: 'C', lyric: '', line: -1 }, { beat: 4, beats: 2, chord: 'G', lyric: '', line: -1 }, { beat: 6, beats: 2, chord: 'C', lyric: '', line: -1 }];
  LINES.forEach((l, i) => l.forEach((t, j) => tw.push({ beat: 8 + i * 8 + j * 2, beats: 2, chord: t[0], lyric: t.slice(1), line: i })));

  // Ode to Joy: melody (right hand) and chords (left hand)
  const A = [[64, 1], [64, 1], [65, 1], [67, 1], [67, 1], [65, 1], [64, 1], [62, 1], [60, 1], [60, 1], [62, 1], [64, 1]];
  const mel = [...A, [64, 1.5], [62, 0.5], [62, 2], ...A, [62, 1.5], [60, 0.5], [60, 2]];
  // melody positions: [string index (left->right in SHAPES order), fret, finger]
  const POS = {
    guitar: { 60: [4, 1, 1], 62: [4, 3, 3], 64: [5, 0, null], 65: [5, 1, 1], 67: [5, 3, 3] },
    ukulele: { 60: [1, 0, null], 62: [1, 2, 2], 64: [2, 0, null], 65: [2, 1, 1], 67: [2, 3, 3] },
  };
  const FINGER_R = { 60: 1, 62: 2, 64: 3, 65: 4, 67: 5 };
  let b = 0;
  const melody = mel.map(([pitch, beats]) => { const e = { beat: b, beats, pitch, hand: 'R', finger: FINGER_R[pitch] }; b += beats; return e; });
  const LH = [[48, 55], [43, 50], [48, 55], [43, 50], [48, 55], [43, 50], [48, 55]];
  const left = LH.flatMap((c, i) => c.map((pitch, k) => ({ beat: i * 4, beats: 4, pitch, hand: 'L', finger: k ? 1 : 5 })));
  [[43, 50, 28], [48, 55, 30]].forEach(([x, y, t]) => left.push({ beat: t, beats: 2, pitch: x, hand: 'L', finger: 5 }, { beat: t, beats: 2, pitch: y, hand: 'L', finger: 1 }));

  const SONGS = {
    twinkle: { id: 'twinkle', title: '小星星', kind: 'chords', key: 'C', bpm: 80, beatsPerBar: 4, total: 56, chords: ['C', 'F', 'G'], events: tw, lines: LINES.map((l) => l.map((t) => ({ chord: t[0], lyric: t.slice(1) }))) },
    ode: { id: 'ode', title: '歡樂頌', kind: 'notes', key: 'C', bpm: 96, beatsPerBar: 4, total: 32, melody, left },
  };
  const NAV = {
    piano: ['練習', '找曲子', '練習紀錄', '音檔轉 MIDI', '介紹'],
    guitar: ['練習', '找譜', '調音器', '紀錄', '介紹'],
    ukulele: ['練習', '找譜', '調音器', '紀錄', '介紹'],
  };
  const LABEL = { piano: '鋼琴', guitar: '吉他', ukulele: '烏克麗麗' };
  const defaultSong = (i) => (i === 'piano' ? 'ode' : 'twinkle');

  const S = {
    instrument: 'guitar', screen: 'home', song: 'twinkle', beat: 0, playing: false, frozen: false, speed: 1, mode: 'learn', hands: 'both',
    prepareOpen: false, prepared: { piano: false, guitar: false, ukulele: false }, input: { piano: null, guitar: null, ukulele: null }, // null | 'midi' | 'mic' | 'screen' | 'watch'
    guitarType: 'acoustic', ukeG: 'high', strum: 'D D D D', sound: true,
    monitor: true, // 電腦發聲: play the computer's piano for keys pressed on a connected MIDI piano. off when the piano has its own sound
  };
  const subs = new Set(), frames = new Set();
  const emit = () => subs.forEach((f) => f(S));
  const tick = () => frames.forEach((f) => f(S.beat, S));

  /* hash: #guitar/play/ode@6.5 */
  function parse() {
    const m = decodeURIComponent(location.hash.slice(1)).match(/^(piano|guitar|ukulele)(?:\/(home|entry|play|prepare|result))?(?:\/(twinkle|ode))?(?:@([\d.]+))?$/);
    if (!m) return;
    halt();
    const wasPlay = S.screen === 'play' && m[1] === S.instrument && (m[3] || defaultSong(m[1])) === S.song;
    S.instrument = m[1]; S.screen = m[2] || 'home'; S.song = m[1] === 'piano' ? 'ode' : m[3] || defaultSong(m[1]);
    if (S.screen === 'prepare') { S.screen = 'play'; S.prepareOpen = true; } else S.prepareOpen = false;
    S.frozen = m[4] !== undefined;
    if (S.frozen) { S.beat = +m[4]; S.playing = false; S.prepared[S.instrument] = true; S.input[S.instrument] ??= S.instrument === 'piano' ? 'midi' : 'mic'; }
    else if (!wasPlay || S.screen !== 'play') { S.beat = 0; S.playing = false; }
    emit(); tick();
  }
  const go = (instrument, screen = 'home', song) => { const h = `#${instrument}/${screen}${song ? '/' + song : ''}`; if (location.hash === h) parse(); else location.hash = h; };

  /* sound */
  let ac; const bufs = new Map();
  const ctx = () => { ac ??= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); return ac; };
  function pluck(pitch, { gain = 0.35, delay = 0, nylon = S.instrument === 'ukulele' } = {}) {
    if (!S.sound) return; const c = ctx(), key = pitch + (nylon ? 'n' : 's');
    if (!bufs.has(key)) {
      const sr = c.sampleRate, n = Math.floor(sr * 1.8), buf = c.createBuffer(1, n, sr), d = buf.getChannelData(0), N = Math.round(sr / (440 * 2 ** ((pitch - 69) / 12)));
      const r = new Float32Array(N).map(() => Math.random() * 2 - 1); if (nylon) for (let k = 0; k < 3; k++) for (let i = 0; i < N; i++) r[i] = (r[i] + r[(i + 1) % N]) / 2;
      for (let i = 0, j = 0; i < n; i++, j = (j + 1) % N) { d[i] = r[j]; r[j] = (r[j] + r[(j + 1) % N]) * (nylon ? 0.4965 : 0.4985); }
      bufs.set(key, buf);
    }
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = bufs.get(key); g.gain.value = gain; s.connect(g).connect(c.destination); s.start(c.currentTime + delay);
  }
  function piano(pitch, { gain = 0.22, dur = 1.1, own = false } = {}) { // own: a key the player pressed, not the accompaniment
    if (!S.sound && !own) return; const c = ctx(), t = c.currentTime, f = 440 * 2 ** ((pitch - 69) / 12);
    [1, 2, 3, 4].forEach((h, i) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f * h; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain / (h * h), t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur / (1 + i * 0.35)); o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur); });
  }
  const note = (pitch) => (S.instrument === 'piano' ? piano(pitch) : pluck(pitch));
  function strum(chord, up = false, instrument = S.instrument) {
    const sh = SHAPES[instrument]?.[chord]; if (!sh) return;
    let ps = sh.frets.map((f, i) => (f === null ? null : OPEN[instrument][i] - (instrument === 'ukulele' && i === 0 && S.ukeG === 'low' ? 12 : 0) + f)).filter((x) => x !== null);
    if (up) ps = ps.reverse(); ps.forEach((x, i) => pluck(x, { gain: 0.22, delay: i * 0.014, nylon: instrument === 'ukulele' }));
  }

  /* clock */
  const STRUMS = { 'D D D D': [0, 1, 2, 3], 'D DU D DU': [0, 1, 1.5, 2, 3, 3.5] }; // offsets in a bar; a half is an up stroke
  /* wait mode: what is judged moves in steps, what is shown eases. smooth() brakes into a stop and accelerates out of it */
  const smooth = (f) => f * f * (3 - 2 * f), still = matchMedia('(prefers-reduced-motion:reduce)').matches, HOLD = 0.24;
  const learning = () => S.instrument === 'piano' && S.mode === 'learn';
  const onsets = () => { const s = SONGS.ode; return [...new Set([...(S.hands !== 'left' ? s.melody : []), ...(S.hands !== 'right' ? s.left : [])].map((e) => e.beat)), s.total].sort((a, b) => a - b); };
  // u is steady time in beats; the picture rests on each onset for HOLD of the gap, then eases on to the next
  const ease = (u, on = onsets()) => { const i = Math.max(0, on.findLastIndex((x) => x <= u)), a = on[i], b = on[i + 1]; return b === undefined ? u : a + (b - a) * smooth(Math.min(1, Math.max(0, (u - a) / (b - a) - HOLD) / (1 - HOLD))); };
  const unease = (beat) => { let lo = beat - 4, hi = beat + 4; for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (ease(m) < beat) lo = m; else hi = m; } return hi; };
  let glideId = 0, goal = null, steady = 0;
  const halt = () => { glideId++; goal = null; };
  /** move the picture to a beat, easing. goalBeat() is where the practice already is */
  function glide(to) {
    if (still) { seek(to); return; }
    const id = ++glideId, from = S.beat, t0 = performance.now(), dur = Math.min(900, Math.max(180, ((to - from) * 60000) / (SONGS[S.song].bpm * S.speed))); goal = to;
    const step = (now) => { if (id !== glideId) return; const f = Math.min(1, Math.max(0, now - t0) / dur); S.beat = from + (to - from) * smooth(f); if (f >= 1) goal = null; tick(); if (f < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  const goalBeat = () => goal ?? S.beat;
  let last = 0, fresh = false; // fresh: first frame after play or seek, the event exactly under the playhead still counts
  function loop(now) {
    if (!S.playing) return;
    const song = SONGS[S.song], prev = fresh ? S.beat - 1e-6 : S.beat, d = (Math.max(0, now - last) / 1000) * (song.bpm * S.speed) / 60; last = now;
    if (learning() && !still) { if (fresh) { const b = S.beat; steady = onsets().includes(b) ? b : unease(b); } steady += d; S.beat = Math.max(S.beat, ease(steady)); } else S.beat += d;
    fresh = false;
    if (song.kind === 'chords') for (let bar = Math.floor(Math.max(0, prev) / 4); bar * 4 <= S.beat; bar++) STRUMS[S.strum].forEach((o) => { const t = bar * 4 + o, e = t > prev && t <= S.beat && current(t); if (e) strum(e.chord, o % 1 !== 0); });
    if (song.kind === 'notes') {
      const hs = [...(S.instrument !== 'piano' || S.hands !== 'left' ? song.melody : []), ...(S.instrument === 'piano' && S.hands !== 'right' ? song.left : [])];
      hs.forEach((e) => { if (e.beat <= S.beat && e.beat > prev) note(e.pitch); });
    }
    if (S.beat >= song.total) { S.playing = false; S.beat = 0; tick(); go(S.instrument, 'result', S.song); return; }
    tick(); requestAnimationFrame(loop);
  }
  function play() {
    if (!S.prepared[S.instrument]) { S.prepareOpen = true; emit(); return; }
    halt(); ctx(); S.frozen = false; S.playing = true; fresh = true; last = performance.now(); emit(); requestAnimationFrame(loop);
  }
  const pause = () => { S.playing = false; emit(); tick(); };
  const seek = (x) => { halt(); S.beat = Math.max(0, Math.min(SONGS[S.song].total - 0.01, x)); fresh = true; tick(); };
  /** finish prepare; input: 'midi' | 'mic' | 'screen' | 'watch' */
  const finishPrepare = (input, start = true) => { S.prepared[S.instrument] = true; S.input[S.instrument] = input; S.prepareOpen = false; emit(); if (start) play(); };
  const openPrepare = () => { S.playing = false; S.prepareOpen = true; emit(); };
  const set = (patch) => { Object.assign(S, patch); emit(); tick(); };

  /* queries; events are chord events, or melody notes */
  const list = () => SONGS[S.song].events || SONGS[S.song].melody;
  const current = (beat = S.beat, evs = list()) => evs.find((e) => beat >= e.beat && beat < e.beat + e.beats);
  const next = (beat = S.beat, evs = list()) => evs.find((e) => e.beat > beat);
  /** next event that asks for a different shape: another chord, or in a melody another pitch */
  const nextChange = (beat = S.beat) => { const c = current(beat); return list().find((e) => e.beat > beat && (e.chord ? e.chord !== c?.chord : e.pitch !== c?.pitch)); };
  const statusText = () => {
    const i = S.input[S.instrument];
    if (!S.prepared[S.instrument]) return S.instrument === 'piano' ? '還沒選輸入' : '麥克風關著';
    return { midi: 'MIDI 琴已連線', mic: S.instrument === 'ukulele' ? '聽得到，記得先調音' : '聽得到', screen: '試彈，不計分', watch: '只看不判定' }[i];
  };
  // simulated, always shown with 「原型示意資料」
  const RESULT = {
    // marks: beat -> verdict, everything else is on time, so counts and marks always agree. loops: [from, to] beats worth practising
    piano: { ok: 41, early: 3, late: 3, miss: 1, marks: { 5: 'early', 8: 'late', 10: 'early', 22: 'early', 24: 'late', 29.5: 'miss', 30: 'late' }, sections: [1, 0.92, 0.75, 1, 1, 0.9, 0.83, 0.67], advice: '第 8 小節收尾的附點還不穩，放慢彈這一小節。', focusBeat: 28 },
    guitar: { ok: 22, early: 1, late: 3, miss: 1, marks: { 12: 'early', 20: 'late', 30: 'late', 38: 'miss', 52: 'late' }, weak: ['C', 'G'], advice: 'C 換到 G 常常晚一點，單獨練這個轉換。', focusBeat: 20 },
    ukulele: { ok: 22, early: 2, late: 2, miss: 1, marks: { 12: 'early', 28: 'late', 36: 'late', 44: 'early', 52: 'miss' }, weak: ['F', 'C'], advice: '「天上放光」的 F 換 C 慢了一點，再唱一次這句就會順。', focusBeat: 26 },
    tab: { ok: 26, early: 1, late: 2, miss: 1, marks: { 8: 'late', 10: 'early', 29.5: 'miss', 30: 'late' }, advice: '第 8 小節的附點還不穩，放慢彈這一小節。', focusBeat: 28 },
  };
  const result = () => RESULT[S.song === 'ode' && S.instrument !== 'piano' ? 'tab' : S.instrument];
  const verdict = (beat) => result().marks[beat] || 'ok';
  window.AG = { S, SONGS, SHAPES, OPEN, STRING_NAMES, POS, NAV, LABEL, RESULT, STRUMS, result, verdict, on: (f) => subs.add(f), onFrame: (f) => frames.add(f), go, set, play, pause, glide, goalBeat, learning, toggle: () => (S.playing ? pause() : play()), seek, finishPrepare, openPrepare, current, next, nextChange, note, strum, pluck, piano, statusText,
    start: () => { addEventListener('hashchange', parse); if (location.hash) parse(); else go('guitar', 'home'); } };
})();

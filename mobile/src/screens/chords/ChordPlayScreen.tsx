/**
 * 和弦跟彈：目前與下一個和弦（和弦圖）、換和弦倒數、拍子與刷法、自動捲動的譜、速度、預備拍、
 * 移調夾 / 移調 / 簡化、這一段每個和弦幾拍（我的和弦譜才有，改完存回去）、練習 / 試聽，播放中螢幕不關。對應網頁的 /chords/play（web/src/chords/ChordPlayPage.tsx），
 * 規則都在 @arpeglow/midi-core/playAlong（跟網頁共用的純邏輯）。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { blockBeats, parseChordSheet, type ChordSheet } from '@arpeglow/midi-core/chordSheet';
import { chordShape, type ShapeInstrument } from '@arpeglow/midi-core/chordShapes';
import { chordContext } from '../../audio/context';
import { ChordDiagram } from '../../chords/ChordDiagram';
import {
  blockBeatChoices,
  capoChoices,
  clampTempo,
  countInBeats,
  currentEventIndex,
  DEFAULT_TEMPO,
  fretsWithCapo,
  lineLoop,
  MAX_CAPO,
  MAX_TEMPO,
  MIN_TEMPO,
  nextEvent,
  parseSettings,
  prepareSheet,
  rebeatBlock,
  rebeatChord,
  type Rebeat,
  SETTINGS_KEY,
  sheetCapo,
  soundingKey,
  strumArrows,
  strumPattern,
  strumPatterns,
  strumStepAt,
  type Loop,
  type Phase,
  type PlaySettings,
} from '@arpeglow/midi-core/playAlong';
import { instrumentName } from '@arpeglow/midi-core/music/messages';
import { chordBeatsText, countdownText, strumName, transposeText } from '@arpeglow/midi-core/playAlong.messages';
import { sheetName } from '@arpeglow/midi-core/songTitles';
import { PlayEngine } from '../../chords/playEngine';
import type { PlaySource } from '../../chords/playSource';
import { SheetView } from '../../chords/SheetView';
import type { StrumSong } from '@arpeglow/midi-core/strummer';
import { chordInstrument, setInstrument, useInstrument } from '../../instrumentMode';
import { useMessages } from '../../i18n';
import { appSettings, sheetStore } from '../../storage/appStorage';
import { Button, Segmented } from '../../ui/controls';
import { accentFor, colors, ui } from '../../ui/theme';
import { getProfile } from '@arpeglow/midi-core/instrumentProfiles';
import { chordPlayMessages } from './chordPlay.messages';

const amber = accentFor(true);
const TEMPO_STEP = 5;
const INSTRUMENTS: ShapeInstrument[] = ['guitar', 'ukulele'];
const KEEP_AWAKE_TAG = 'arpeglow-chord-play';

function loadSettings(): PlaySettings {
  try {
    return parseSettings(appSettings().getItem(SETTINGS_KEY));
  } catch {
    return parseSettings(null);
  }
}

interface Display {
  /** 歌曲拍（預備拍時是開始的那一拍） */
  beat: number;
  /** 預備拍還剩幾拍；不是預備拍時是 null */
  countIn: number | null;
}

export function ChordPlayScreen({ source, initialListen, onBack }: { source: PlaySource; initialListen: boolean; onBack: () => void }) {
  const t = useMessages(chordPlayMessages);
  const { profile } = useInstrument();
  const { width, height } = useWindowDimensions();
  const wide = width >= 900;
  /** 控制區放左邊、譜放右邊：橫放（手機橫拿也是）或夠寬的螢幕 */
  const side = wide || width > height;
  // 譜的原文放在 state：「這一段每個和弦」改了拍數，時間軸馬上照新的原文排
  const [text, setText] = useState(source.text);
  const base: ChordSheet = useMemo(() => parseChordSheet(text), [text]);
  const modeInstrument = chordInstrument(profile);
  const [localInstrument, setLocalInstrument] = useState<ShapeInstrument>(source.instrument ?? 'guitar');
  const instrument = modeInstrument ?? localInstrument;
  const chooseInstrument = (i: ShapeInstrument) => (modeInstrument ? setInstrument(i) : setLocalInstrument(i));

  const [settings, setSettings] = useState<PlaySettings>(loadSettings);
  const updateSettings = (patch: Partial<PlaySettings>) =>
    setSettings((s) => {
      const next = { ...s, ...patch };
      try {
        appSettings().setItem(SETTINGS_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  const [showSettings, setShowSettings] = useState(false);

  // 試聽：只聽和弦伴奏，不練習。不數預備拍、和弦聲一定開著、節拍器預設關（只在這次有效，不存）
  const [listening, setListening] = useState(initialListen);
  const [listenMetronome, setListenMetronome] = useState(false);
  const metronomeOn = listening ? listenMetronome : settings.metronome;
  const chordSoundOn = listening || settings.chordSound;

  const [tempo, setTempo] = useState(() => clampTempo(base.meta.tempo ?? DEFAULT_TEMPO));
  const [transpose, setTranspose] = useState(0);
  const [capo, setCapo] = useState(() => sheetCapo(base));
  const view = useMemo(() => prepareSheet(base, { transpose, capo, simplify: settings.simplify }), [base, transpose, capo, settings.simplify]);
  const { events, totalBeats, beatsPerBar } = view.timeline;
  const den = base.meta.time?.den ?? 4;
  const sigKey = `${beatsPerBar}/${den}`;
  const patterns = useMemo(() => strumPatterns(beatsPerBar, den), [beatsPerBar, den]);
  const patternId = settings.patterns[sigKey];
  const pattern = useMemo(() => strumPattern(patternId, beatsPerBar, den), [patternId, beatsPerBar, den]);
  const choices = useMemo(() => capoChoices(base, transpose, settings.simplify, instrument), [base, transpose, settings.simplify, instrument]);
  const key = soundingKey(base, transpose);

  const [playing, setPlaying] = useState(false);
  const [finished, setFinished] = useState(false);
  const [display, setDisplay] = useState<Display>({ beat: 0, countIn: null });
  const [loop, setLoopState] = useState<Loop | null>(null);
  const [warming, setWarming] = useState(0);
  const perBeat = Math.max(4, pattern.perBeat);

  // 畫面只在拍子格（每拍 4 格）或預備拍變了才更新，不是每一畫面都重畫
  const onFrame = useCallback(
    (phase: Phase) => {
      const next: Display =
        phase.kind === 'countIn' ? { beat: 0, countIn: phase.left } : { beat: phase.kind === 'play' ? Math.floor(phase.beat * perBeat + 1e-6) / perBeat : 0, countIn: null };
      setDisplay((d) => {
        if (next.countIn !== null) return d.countIn === next.countIn ? d : { beat: d.beat, countIn: next.countIn };
        return d.beat === next.beat && d.countIn === null ? d : next;
      });
    },
    [perBeat],
  );
  const onEnd = useCallback(() => {
    setPlaying(false);
    setFinished(true);
    setDisplay({ beat: 0, countIn: null });
  }, []);
  const frameRef = useRef(onFrame);
  frameRef.current = onFrame;
  const endRef = useRef(onEnd);
  endRef.current = onEnd;

  const engineRef = useRef<PlayEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new PlayEngine(
      { bpm: tempo, totalBeats, beatsPerBar, metronome: metronomeOn, chordSound: chordSoundOn, loop: null },
      (p) => frameRef.current(p),
      () => endRef.current(),
      { ctx: chordContext },
    );
  }
  const engine = engineRef.current;

  useEffect(() => {
    engine.attach();
    engine.prime();
    return () => engine.dispose();
  }, [engine]);
  useEffect(() => engine.setBpm(tempo), [engine, tempo]);
  useEffect(() => engine.setMetronome(metronomeOn), [engine, metronomeOn]);
  useEffect(() => engine.setChordSound(chordSoundOn), [engine, chordSoundOn]);
  // 和弦聲刷的是畫面上的按法（移調、簡化之後），再加上移調夾：實際聽到的音高跟夾著移調夾彈出來的一樣
  const strumSong: StrumSong = useMemo(
    () => ({
      instrument,
      pattern,
      beatsPerBar,
      events,
      frets: events.map((e) => {
        const shape = chordShape(e.chord, instrument, { easy: settings.simplify });
        return shape ? fretsWithCapo(shape.frets, capo) : null;
      }),
    }),
    [instrument, pattern, beatsPerBar, events, settings.simplify, capo],
  );
  useEffect(() => engine.setStrumSong(strumSong), [engine, strumSong]);
  useEffect(() => engine.setSheet(totalBeats, beatsPerBar), [engine, totalBeats, beatsPerBar]);
  // 和弦聲在背景一個一個算：顯示「準備中」
  useEffect(() => {
    setWarming(engine.warming);
    const id = setInterval(() => setWarming(engine.warming), 250);
    return () => clearInterval(id);
  }, [engine, strumSong, chordSoundOn]);

  const setLoop = (l: Loop | null) => {
    engine.setLoop(l);
    setLoopState(l);
  };
  useEffect(() => {
    if (loop && !events.some((e) => e.line === loop.line)) setLoop(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events]);

  // 播放中螢幕不關
  useEffect(() => {
    if (!playing) return;
    void activateKeepAwakeAsync(KEEP_AWAKE_TAG);
    return () => void deactivateKeepAwake(KEEP_AWAKE_TAG);
  }, [playing]);

  const countInFor = (listen: boolean) => (!listen && settings.countIn ? countInBeats(beatsPerBar) : 0);
  const play = async (listen = listening) => {
    if (!events.length) return;
    setFinished(false);
    let start = finished ? 0 : Math.max(0, Math.floor(engine.position() + 1e-6));
    if (start >= totalBeats) start = 0;
    if (loop && (start < loop.start || start >= loop.end)) start = loop.start;
    const countIn = countInFor(listen);
    setPlaying(true);
    setDisplay({ beat: start, countIn: countIn ? countIn : null });
    await engine.play(start, countIn);
  };
  const pause = () => {
    const pos = engine.pause();
    setPlaying(false);
    setDisplay({ beat: Math.floor(pos * perBeat + 1e-6) / perBeat, countIn: null });
  };
  const toggle = () => (engine.playing || playing ? pause() : void play());
  /** 換成試聽就直接開始聽（從目前的位置，不數預備拍）；換回練習先停下來，照平常的設定 */
  const chooseMode = (listen: boolean) => {
    if (listen === listening) {
      if (listen && !(engine.playing || playing)) void play(true);
      return;
    }
    if (engine.playing || playing) pause();
    setListening(listen);
    engine.setMetronome(listen ? listenMetronome : settings.metronome);
    engine.setChordSound(listen || settings.chordSound);
    if (listen) void play(true);
  };
  const restart = () => {
    const wasPlaying = engine.playing;
    if (wasPlaying) engine.pause();
    const start = loop ? loop.start : 0;
    engine.seek(start);
    setFinished(false);
    setDisplay({ beat: start, countIn: null });
    if (wasPlaying) {
      const countIn = countInFor(listening);
      setDisplay({ beat: start, countIn: countIn || null });
      void engine.play(start, countIn);
    } else setPlaying(false);
  };
  const seekTo = (beat: number) => {
    setFinished(false);
    if (loop && (beat < loop.start || beat >= loop.end)) setLoop(null);
    engine.seek(beat);
    if (!engine.playing) setDisplay({ beat, countIn: null });
  };

  // 目前與下一個和弦
  const curIndex = currentEventIndex(events, Math.max(0, display.beat));
  const cur = curIndex >= 0 ? events[curIndex] : null;
  const counting = display.countIn !== null;
  const upcoming = counting ? null : nextEvent(events, curIndex, display.beat, loop);
  const nextEv = counting ? (cur ?? null) : upcoming ? events[upcoming.index] : null;
  const countInTotal = countInFor(listening);
  const beatInBar = counting ? Math.max(0, countInTotal - (display.countIn ?? 0)) % beatsPerBar : Math.floor((((display.beat % beatsPerBar) + beatsPerBar) % beatsPerBar) + 1e-6);
  const step = counting ? -1 : strumStepAt(pattern, display.beat, beatsPerBar);
  const easy = settings.simplify;
  const curShape = cur ? chordShape(cur.chord, instrument, { easy }) : null;
  const nextShape = nextEv && !counting ? chordShape(nextEv.chord, instrument, { easy }) : null;

  // 譜自動捲動：讓目前這一行留在譜框的上方約 30% 的地方
  const scrollRef = useRef<ScrollViewInstance>(null);
  const lineY = useRef(new Map<number, number>());
  const [sheetH, setSheetH] = useState(300);
  const curLine = cur?.line ?? -1;
  const onLineLayout = useCallback((line: number, y: number) => lineY.current.set(line, y), []);
  useEffect(() => {
    const y = lineY.current.get(curLine);
    if (y === undefined) return;
    scrollRef.current?.scrollTo({ y: Math.max(0, y - sheetH * 0.3), animated: playing });
  }, [curLine, playing, sheetH]);
  const onPressSegment = useCallback(
    (line: number, segment: number) => {
      const e = events.find((x) => x.line === line && x.segment === segment);
      if (e) seekTo(e.startBeat);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [events, loop],
  );

  // 同一個和弦時傳同一個物件，譜才不會每一拍整份重畫
  const curSegment = cur?.segment ?? -1;
  const cursor = useMemo(() => (curLine >= 0 && !counting ? { line: curLine, segment: curSegment } : null), [curLine, curSegment, counting]);

  const loopLine = cur ? cur.line : -1;

  // 這一段每個和弦幾拍：譜通常沒寫長度，預設一個和弦一小節；主歌常常是兩拍換一個，讓使用者一段一段改
  const beatsLine = cur ? cur.line : (events[0]?.line ?? -1);
  const curBlockBeats = beatsLine >= 0 ? blockBeats(base, beatsLine) : null;
  const beatChoices = useMemo(() => blockBeatChoices(beatsPerBar, curBlockBeats), [beatsPerBar, curBlockBeats]);
  const [beatsError, setBeatsError] = useState(false);
  const pendingSeek = useRef<number | null>(null);
  const changeBlockBeats = (n: number) => {
    if (source.kind !== 'sheet' || beatsLine < 0) return;
    // 拍數變了，後面的和弦都會移位：回到這一行的開頭（rebeatBlock 算好新的原文跟要跳的拍）
    applyRebeat(rebeatBlock(text, beatsLine, n));
  };
  // 這一行的每個和弦各幾拍：同一行裡長短不一樣（副歌常見）時，一個一個改
  const lineChords = curBlockBeats === null ? [] : events.filter((e) => e.line === beatsLine);
  const cycleChordBeats = (segment: number, beats: number) => {
    const all = blockBeatChoices(beatsPerBar, beats);
    if (source.kind === 'sheet') applyRebeat(rebeatChord(text, beatsLine, segment, all[(all.indexOf(beats) + 1) % all.length]));
  };
  const applyRebeat = (r: Rebeat | null) => {
    if (!r || source.kind !== 'sheet') return;
    if (engine.playing || playing) pause();
    if (loop) setLoop(null);
    setText(r.text);
    pendingSeek.current = r.seekBeat;
    setBeatsError(false);
    void (async () => {
      const st = sheetStore();
      const old = await st.get(source.id);
      if (!old) throw new Error('not found');
      await st.save({ id: old.id, title: old.title, text: r.text, instrument: old.instrument });
    })().catch((e) => {
      console.warn('[chord-play] save beats failed', e);
      setBeatsError(true);
    });
  };
  // 新的時間軸排好、播放器也換了總拍數（上面 engine.setSheet 的 effect 先跑）之後才跳過去
  useEffect(() => {
    if (pendingSeek.current === null) return;
    const beat = pendingSeek.current;
    pendingSeek.current = null;
    seekTo(Math.min(beat, Math.max(0, totalBeats - 1)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, totalBeats]);

  const toggleLoop = () => {
    if (loop) setLoop(null);
    else if (loopLine >= 0) setLoop(lineLoop(events, loopLine));
  };

  const capoChoice = choices[capo];
  const restingBeat = counting ? null : display.beat;
  const status = !events.length
    ? t.noChords
    : finished
      ? t.finished
      : display.countIn !== null
        ? t.countIn(display.countIn)
        : playing
          ? listening
            ? t.statusListening
            : t.statusPlaying
          : restingBeat && restingBeat > 0
            ? t.paused
            : listening
              ? t.pressToListen
              : t.pressToPlay;
  const diagramSize = wide && height >= 700 ? 1.5 : height < 500 || width < 420 ? 0.9 : 1.2;

  const settingsPanel = (
    <View style={styles.settings}>
      <View style={styles.row}>
        <Toggle label={t.countInToggle(countInBeats(beatsPerBar))} on={settings.countIn && !listening} disabled={listening} onChange={(v) => updateSettings({ countIn: v })} />
        <Toggle label={t.metronome} on={metronomeOn} onChange={(v) => (listening ? setListenMetronome(v) : updateSettings({ metronome: v }))} />
        <Toggle label={t.chordSound} on={chordSoundOn} disabled={listening} onChange={(v) => updateSettings({ chordSound: v })} />
        <Toggle label={t.simplify} on={settings.simplify} onChange={(v) => updateSettings({ simplify: v })} />
      </View>
      <View style={styles.row}>
        <Text style={styles.fieldLabel}>{t.transpose}</Text>
        <Button label="−" onPress={() => setTranspose((n) => Math.max(-11, n - 1))} accessibilityLabel={t.semitoneDown} />
        <Text style={styles.value}>
          {transposeText(transpose)}
          {key ? ` · ${t.keyOf(key)}` : ''}
        </Text>
        <Button label="+" onPress={() => setTranspose((n) => Math.min(11, n + 1))} accessibilityLabel={t.semitoneUp} />
        <Text style={[styles.fieldLabel, { marginLeft: 12 }]}>{t.capo}</Text>
        <Button label="−" onPress={() => setCapo((c) => Math.max(0, c - 1))} accessibilityLabel={t.capoDown} />
        <Text style={styles.value}>{t.capoValue(capo, capoChoice?.shapeKey || null, capoChoice?.rank ?? null)}</Text>
        <Button label="+" onPress={() => setCapo((c) => Math.min(MAX_CAPO, c + 1))} accessibilityLabel={t.capoUp} />
      </View>
      <View style={styles.row}>
        <Text style={styles.fieldLabel}>{t.strum}</Text>
        <Segmented label={t.strum} options={patterns.map((p) => ({ id: p.id, label: strumName(p.id) }))} value={pattern.id} onChange={(id) => updateSettings({ patterns: { ...settings.patterns, [sigKey]: id } })} accent={amber} />
        <Text style={styles.fieldLabel}>{t.instrument}</Text>
        <Segmented label={t.instrument} options={INSTRUMENTS.map((id) => ({ id, label: instrumentName(id) }))} value={instrument} onChange={chooseInstrument} accent={amber} />
      </View>
      {source.kind === 'sheet' && (
        <View style={styles.field}>
          <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={t.sectionBeatsLabel}>
            <Text style={styles.fieldLabel}>{t.sectionBeats}</Text>
            {beatChoices.map((n) => {
              const on = n === curBlockBeats;
              const label = chordBeatsText(n, beatsPerBar);
              return (
                <Button
                  key={n}
                  label={label}
                  onPress={() => changeBlockBeats(n)}
                  disabled={curBlockBeats === null}
                  style={[styles.choice, on && { borderColor: colors.amber, backgroundColor: colors.amberSoft }]}
                  accessibilityLabel={t.sectionBeatsOption(label, on)}
                />
              );
            })}
          </View>
          <Text style={beatsError ? styles.warn : ui.small}>
            {beatsError ? t.beatsSaveFailed : curBlockBeats === null ? t.byBarLines : t.sectionBeatsHint}
          </Text>
          {lineChords.length > 0 && (
            <View style={styles.row}>
              <Text style={styles.fieldLabel}>{t.lineBeats}</Text>
              {lineChords.map((e, i) => (
                <Button
                  key={e.segment}
                  label={t.chordBeats(e.chord, e.beats)}
                  onPress={() => cycleChordBeats(e.segment, e.beats)}
                  style={styles.choice}
                  accessibilityLabel={t.chordBeatsLabel(i + 1, e.chord, e.beats)}
                />
              ))}
            </View>
          )}
        </View>
      )}
    </View>
  );

  return (
    <View style={styles.page}>
      <View style={styles.top}>
        <Button label={`‹ ${t.back}`} onPress={onBack} accessibilityLabel={t.backToList} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>
            {source.title ? sheetName(source.title) : t.untitled}
          </Text>
          <Text style={ui.small} numberOfLines={1}>
            {[key && t.keyOf(key), `${beatsPerBar}/${den}`, capo ? t.capoAt(capo) : null].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <Segmented
          label={t.modeGroup}
          options={[
            { id: 'practice', label: `${getProfile(instrument).icon} ${t.practise}` },
            { id: 'listen', label: `🎧 ${t.listen}` },
          ]}
          value={listening ? 'listen' : 'practice'}
          onChange={(m) => chooseMode(m === 'listen')}
          accent={amber}
        />
      </View>

      <View style={[styles.stage, side && { flexDirection: 'row' }]}>
        <ScrollView style={[side ? { width: Math.min(460, width * 0.48), flexGrow: 0 } : { maxHeight: height * 0.55, flexGrow: 0 }]} contentContainerStyle={styles.now}>
          <View style={styles.row}>
            <Button label={playing ? `❚❚ ${t.pause}` : `▶ ${t.play}`} primary accent={amber} onPress={toggle} disabled={!events.length} style={{ minWidth: 104 }} />
            <Button label="⏮" onPress={restart} accessibilityLabel={t.fromTop} />
            <Button label={`🔁 ${loop ? t.looping : t.loopLine}`} onPress={toggleLoop} disabled={!loop && loopLine < 0} accessibilityLabel={loop ? t.cancelLoop : t.loopLineLabel} />
          </View>
          <View style={styles.row}>
            <Text style={styles.fieldLabel}>{t.tempo}</Text>
            <Button label="−" onPress={() => setTempo((bpm) => clampTempo(Math.max(MIN_TEMPO, bpm - TEMPO_STEP)))} accessibilityLabel={t.slower} />
            <Text style={styles.value}>{tempo} BPM</Text>
            <Button label="+" onPress={() => setTempo((bpm) => clampTempo(Math.min(MAX_TEMPO, bpm + TEMPO_STEP)))} accessibilityLabel={t.faster} />
            <Button label={showSettings ? t.hideSettings : `⚙ ${t.settings}`} onPress={() => setShowSettings((v) => !v)} />
          </View>
          {/* 設定就開在按鈕下面：放在最後的話，手機直拿時控制區只露出一小條，要往下捲才看得到 */}
          {showSettings && settingsPanel}
          <View style={styles.chordPair}>
            <View style={styles.chordBox}>
              <Text style={ui.small}>{counting ? t.ready : t.now}</Text>
              <Text style={styles.chordName}>{cur?.chord ?? '—'}</Text>
              {curShape ? <ChordDiagram shape={curShape} size={diagramSize} label={cur?.chord} /> : cur ? <Text style={ui.small}>{t.noShape}</Text> : null}
            </View>
            <View style={[styles.chordBox, styles.nextBox]}>
              <Text style={ui.small}>{upcoming ? `${t.next} · ${countdownText(upcoming.beats)}` : counting ? '' : t.last}</Text>
              <Text style={styles.nextName}>{counting ? '' : (nextEv?.chord ?? '')}</Text>
              {nextShape && <ChordDiagram shape={nextShape} size={diagramSize * 0.7} color={colors.muted} label={nextEv?.chord} />}
            </View>
          </View>
          <View style={styles.beats} accessibilityLabel={t.beatNo(beatInBar + 1)}>
            {Array.from({ length: beatsPerBar }, (_, i) => (
              <View key={i} style={[styles.beat, i === beatInBar && (playing || counting) && styles.beatOn, i === 0 && styles.beatFirst]} />
            ))}
            {counting && <Text style={styles.countIn}>{display.countIn}</Text>}
          </View>
          <View style={styles.strum} accessibilityLabel={t.strumLabel(strumArrows(pattern))}>
            {pattern.steps.map((s, i) => (
              <Text key={i} style={[styles.stroke, i === step && (playing || counting) && styles.strokeOn, i > 0 && i % pattern.perBeat === 0 && { marginLeft: 10 }]}>
                {s === 'D' ? '↓' : s === 'U' ? '↑' : '·'}
              </Text>
            ))}
          </View>
          <Text style={styles.status}>{status}</Text>
          {chordSoundOn && warming > 0 && <Text style={ui.small}>{t.warming(warming)}</Text>}
          {view.invalid.length > 0 && <Text style={styles.warn}>{t.invalidChords(view.invalid)}</Text>}
        </ScrollView>

        <ScrollView ref={scrollRef} style={styles.sheet} contentContainerStyle={{ padding: 14, paddingBottom: height * 0.4 }} onLayout={(e) => setSheetH(e.nativeEvent.layout.height)}>
          <SheetView lines={view.sheet.lines} current={cursor} loopLine={loop?.line ?? null} onLineLayout={onLineLayout} onPressSegment={onPressSegment} scale={wide ? 1.15 : 1} />
        </ScrollView>
      </View>
    </View>
  );
}

function Toggle({ label, on, onChange, disabled }: { label: string; on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const t = useMessages(chordPlayMessages);
  return (
    <Button
      label={`${on ? '✓' : '○'} ${label}`}
      onPress={() => onChange(!on)}
      disabled={disabled}
      style={on ? { borderColor: colors.amber } : undefined}
      accessibilityLabel={t.toggleState(label, on)}
    />
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingTop: 8, flexWrap: 'wrap' },
  title: { color: colors.text, fontSize: 18, fontWeight: '700' },
  stage: { flex: 1, padding: 12, gap: 12 },
  now: { gap: 10 },
  chordPair: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  chordBox: { backgroundColor: colors.panel, borderColor: colors.amber, borderWidth: 1, borderRadius: 14, padding: 10, alignItems: 'center', minWidth: 130, flex: 1 },
  nextBox: { borderColor: colors.border, flex: 0.8 },
  chordName: { color: colors.amber, fontSize: 40, fontWeight: '900' },
  nextName: { color: colors.text, fontSize: 24, fontWeight: '800', minHeight: 30 },
  beats: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  beat: { width: 18, height: 18, borderRadius: 9, backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.border },
  beatFirst: { borderColor: colors.amber },
  beatOn: { backgroundColor: colors.amber },
  countIn: { color: colors.amber, fontSize: 28, fontWeight: '900', marginLeft: 8 },
  strum: { flexDirection: 'row', alignItems: 'center' },
  stroke: { color: colors.muted, fontSize: 24, fontWeight: '800', width: 22, textAlign: 'center' },
  strokeOn: { color: colors.amber },
  status: { color: colors.text, fontSize: 15 },
  warn: { color: colors.amber, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  fieldLabel: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  value: { color: colors.text, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'], minWidth: 60, textAlign: 'center' },
  field: { gap: 6 },
  choice: { minHeight: 44, minWidth: 44 },
  settings: { backgroundColor: colors.panel, borderRadius: 12, padding: 10, gap: 10 },
  sheet: { flex: 1, backgroundColor: colors.panel, borderRadius: 14, borderWidth: 1, borderColor: colors.border, minHeight: 180 },
});

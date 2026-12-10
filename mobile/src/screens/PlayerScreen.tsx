import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { INSTRUMENTS, instrumentInfo } from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
import type { Hand } from '@arpeglow/midi-core/practice';
import { playerContext, pianoSamples } from '../audio/context';
import { centsText, pitchName, setMicMonitor, startMic, stopMic, useMic } from '../audio/micPitch';
import { Engine, SPEEDS, type Song } from '../engine';
import { Fretboard } from '../fretboard/Fretboard';
import { fitRange, maxWhiteKeys, shiftRange, type KeyRange } from '../keyboard/layout';
import { fakeMidiAccess, midiHub } from '../midi/hub';
import { MidiPanel } from '../midi/MidiPanel';
import { fmtTime, songInfo } from '../songInfo';
import { Stage } from '../stage/Stage';
import { Button, SeekBar, Segmented } from '../ui/controls';
import { colors, ui } from '../ui/theme';

const HANDS: { id: Hand; label: string }[] = [
  { id: 'both', label: '雙手' },
  { id: 'right', label: '右手' },
  { id: 'left', label: '左手' },
];
/** smallest comfortable white key for a finger (px) */
const MIN_KEY_WIDTH = 26;
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** The engine's position, sampled for the seek bar (the stage reads it every frame itself) */
function usePosition(engine: Engine, hz = 10) {
  const [pos, setPos] = useState(engine.position);
  useEffect(() => {
    const id = setInterval(() => setPos(engine.position), 1000 / hz);
    return () => clearInterval(id);
  }, [engine, hz]);
  return pos;
}

export function PlayerScreen({ song, onBack }: { song: Song; onBack: () => void }) {
  const engine = useMemo(() => new Engine(song, { ctx: playerContext(), hub: midiHub(), fake: fakeMidiAccess }), [song]);
  useEffect(() => {
    let alive = true;
    void pianoSamples().then((p) => alive && engine.setPiano(p));
    return () => {
      alive = false;
      engine.dispose();
    };
  }, [engine]);
  useEffect(() => stopMic, []);

  const mic = useMic();

  const snap = useSyncExternalStore(engine.subscribe, engine.getSnapshot);
  const position = usePosition(engine);
  const { width } = useWindowDimensions();
  const [range, setRange] = useState<KeyRange>(() => fitRange(song.parsed.notes, maxWhiteKeys(width, MIN_KEY_WIDTH)));
  // rotating / resizing: refit to the new width
  useEffect(() => setRange(fitRange(song.parsed.notes, maxWhiteKeys(width, MIN_KEY_WIDTH))), [width, song]);

  useEffect(() => {
    if (!snap.running) return;
    void activateKeepAwakeAsync('arpeglow-player');
    return () => void deactivateKeepAwake('arpeglow-player');
  }, [snap.running]);

  const info = useMemo(() => songInfo(song.parsed), [song]);
  const practice = snap.mode === 'practice';
  const stats = snap.stats;
  const p = engine.currentPractice;
  const narrow = width < 700;
  const stringInstrument = snap.instrument === 'guitar' || snap.instrument === 'ukulele';
  const showFretboard = practice && stringInstrument;

  return (
    <View style={styles.page}>
      <View style={styles.top}>
        <Button label="‹ 曲目" onPress={onBack} accessibilityLabel="回到曲目" />
        <View style={styles.titleBox}>
          <Text style={styles.title} numberOfLines={1}>
            {song.name}
          </Text>
          <Text style={ui.small} numberOfLines={1}>
            {info.map((r) => `${r.label} ${r.value}`).join(' · ')}
          </Text>
        </View>
        <MidiPanel compact />
      </View>

      <View style={styles.bar}>
        <Button label={snap.running ? '❚❚' : '▶'} onPress={() => void engine.toggle()} primary style={styles.play} accessibilityLabel={snap.running ? '暫停' : '播放'} />
        <Text style={styles.time}>{fmtTime(position)}</Text>
        <SeekBar position={position} duration={engine.duration} onSeek={(s) => engine.seek(s)} />
        <Text style={styles.time}>{fmtTime(engine.duration)}</Text>
        {!narrow && <Segmented label="速度" options={SPEEDS.map((s) => ({ id: s, label: `${s}×` }))} value={snap.speed} onChange={(s) => engine.setSpeed(s)} />}
      </View>

      <View style={styles.bar}>
        {!practice ? (
          <Button label="🎯 跟彈練習" onPress={() => engine.startPractice()} />
        ) : (
          <>
            {snap.instrument === 'piano' && <Segmented label="練習哪隻手" options={HANDS} value={snap.hand} onChange={(h) => engine.chooseHand(h)} />}
            <Button label={snap.demoPlayer ? '示範彈奏：開' : '示範彈奏：關'} onPress={() => engine.setDemoPlayer(!snap.demoPlayer)} accessibilityLabel="讓虛擬鋼琴自動彈出要彈的音" />
            <Button label="結束練習" onPress={() => engine.stopPractice()} />
          </>
        )}
        <Segmented label="樂器" options={INSTRUMENTS.map((i) => ({ id: i.id, label: i.label }))} value={snap.instrument} onChange={(id) => engine.chooseInstrument(id)} />
        {stringInstrument && (
          <Segmented
            label="練法"
            options={instrumentInfo(snap.instrument).methods.map((m) => ({ id: m.id, label: m.label }))}
            value={snap.method}
            onChange={(m) => engine.chooseMethod(m)}
          />
        )}
        {narrow && <Segmented label="速度" options={SPEEDS.map((s) => ({ id: s, label: `${s}×` }))} value={snap.speed} onChange={(s) => engine.setSpeed(s)} />}
        <View style={{ flex: 1 }} />
        {practice && stats && (
          <Text style={ui.small}>
            {stats.steps}/{stats.totalSteps - stats.startStep} 組 · 正確率 {stats.accuracy === null ? '—' : pct(stats.accuracy)}
            {engine.waiting && p?.current ? ' · 等你彈' : ''}
          </Text>
        )}
        {!showFretboard && (
          <>
            <Button label="◀" onPress={() => setRange((r) => shiftRange(r, -7))} accessibilityLabel="鍵盤往低音移一個八度" />
            <Button label="▶" onPress={() => setRange((r) => shiftRange(r, 7))} accessibilityLabel="鍵盤往高音移一個八度" />
          </>
        )}
      </View>

      <View style={styles.bar}>
        <Button
          label={mic.status === 'on' ? '🎤 關閉' : mic.status === 'starting' ? '🎤 開啟中' : '🎤 麥克風'}
          onPress={() => void (mic.status === 'on' ? stopMic() : startMic())}
          primary={mic.status !== 'on'}
          accessibilityLabel={mic.status === 'on' ? '關閉麥克風' : '開啟麥克風，用哼唱或吹奏彈奏'}
        />
        {mic.status === 'on' && (
          <>
            <Text style={styles.micNote}>
              {mic.held != null ? pitchName(mic.held) : mic.pitch != null ? `${pitchName(mic.pitch)} 確認中` : '在聽'}
              {mic.pitch != null ? ` · ${centsText(mic.cents)}` : ''}
            </Text>
            <Button
              label={mic.monitor ? '鋼琴聲：開' : '鋼琴聲：關'}
              onPress={() => setMicMonitor(!mic.monitor)}
              accessibilityLabel="麥克風聽到的音要不要用內建鋼琴發聲"
            />
            <Text style={ui.small}>戴耳機，避免鋼琴被麥克風再聽一次</Text>
          </>
        )}
        {mic.error != null && <Text style={styles.micError}>{mic.status === 'denied' ? '沒有麥克風權限' : mic.error}</Text>}
      </View>

      {showFretboard && <Fretboard engine={engine} instrument={snap.instrument === 'guitar' ? 'guitar' : 'ukulele'} />}

      <Stage engine={engine} range={range} />

      {practice && snap.finished && stats && (
        <View style={styles.result} pointerEvents="box-none">
          <View style={styles.card}>
            <Text style={styles.cardTitle}>練完了！</Text>
            <Text style={styles.cardLine}>正確率 {stats.accuracy === null ? '—' : pct(stats.accuracy)}</Text>
            <Text style={ui.small}>
              彈對 {stats.correct} 個音 · 錯 {stats.wrong} 次 · 一次就對 {stats.cleanSteps}/{stats.steps} 組 · {fmtTime(stats.elapsedMs / 1000)}
            </Text>
            <View style={[ui.row, { gap: 10, marginTop: 12 }]}>
              <Button label="再練一次" primary onPress={() => engine.restartPractice()} />
              <Button label="結束練習" onPress={() => engine.stopPractice()} />
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingTop: 8 },
  titleBox: { flex: 1 },
  title: { color: colors.text, fontSize: 18, fontWeight: '700' },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 6, flexWrap: 'wrap' },
  play: { width: 52 },
  time: { color: colors.muted, fontVariant: ['tabular-nums'], fontSize: 13, minWidth: 36, textAlign: 'center' },
  micNote: { color: colors.text, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  micError: { color: colors.red, fontSize: 13 },
  result: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: colors.panel, borderColor: colors.border, borderWidth: 1, borderRadius: 16, padding: 20, minWidth: 280, alignItems: 'center' },
  cardTitle: { color: colors.text, fontSize: 22, fontWeight: '800' },
  cardLine: { color: colors.green, fontSize: 18, fontWeight: '700', marginVertical: 6 },
});

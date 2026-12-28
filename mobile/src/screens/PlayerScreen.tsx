import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { INSTRUMENTS, instrumentInfo } from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
import { instrumentName } from '@arpeglow/midi-core/music/messages';
import type { Hand } from '@arpeglow/midi-core/practice';
import { playerContext, pianoSamples } from '../audio/context';
import { pitchName, setMicMonitor, startMic, stopMic, useMic } from '../audio/micPitch';
import { Engine, SPEEDS, type Song } from '../engine';
import { Fretboard } from '../fretboard/Fretboard';
import { useMessages } from '../i18n';
import { fitRange, maxWhiteKeys, shiftRange, type KeyRange } from '../keyboard/layout';
import { fakeMidiAccess, midiHub } from '../midi/hub';
import { MidiPanel } from '../midi/MidiPanel';
import { fmtTime, songInfo } from '../songInfo';
import { songInfoMessages } from '../songInfo.messages';
import { Stage } from '../stage/Stage';
import { Button, SeekBar, Segmented } from '../ui/controls';
import { colors, ui } from '../ui/theme';
import { playerMessages } from './player.messages';

const HANDS: Hand[] = ['both', 'right', 'left'];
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
  const t = useMessages(playerMessages);
  const infoText = useMessages(songInfoMessages);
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

  // songInfo 用目前的語言；換語言時 infoText 會變
  const info = useMemo(() => songInfo(song.parsed).map((r) => infoText.item(r.label, r.value)).join(' · '), [song, infoText]);
  const practice = snap.mode === 'practice';
  const stats = snap.stats;
  const accuracy = stats && stats.accuracy !== null ? pct(stats.accuracy) : null;
  const p = engine.currentPractice;
  const narrow = width < 700;
  const stringInstrument = snap.instrument === 'guitar' || snap.instrument === 'ukulele';
  const showFretboard = practice && stringInstrument;

  return (
    <View style={styles.page}>
      <View style={styles.top}>
        <Button label={`‹ ${t.songs}`} onPress={onBack} accessibilityLabel={t.toSongs} />
        <View style={styles.titleBox}>
          <Text style={styles.title} numberOfLines={1}>
            {song.name}
          </Text>
          <Text style={ui.small} numberOfLines={1}>
            {info}
          </Text>
        </View>
        <MidiPanel compact />
      </View>

      <View style={styles.bar}>
        <Button label={snap.running ? '❚❚' : '▶'} onPress={() => void engine.toggle()} primary style={styles.play} accessibilityLabel={snap.running ? t.pause : t.play} />
        <Text style={styles.time}>{fmtTime(position)}</Text>
        <SeekBar position={position} duration={engine.duration} onSeek={(s) => engine.seek(s)} />
        <Text style={styles.time}>{fmtTime(engine.duration)}</Text>
        {!narrow && <Segmented label={t.speed} options={SPEEDS.map((s) => ({ id: s, label: `${s}×` }))} value={snap.speed} onChange={(s) => engine.setSpeed(s)} />}
      </View>

      <View style={styles.bar}>
        {!practice ? (
          <Button label={`🎯 ${t.practise}`} onPress={() => engine.startPractice()} />
        ) : (
          <>
            {snap.instrument === 'piano' && <Segmented label={t.hand} options={HANDS.map((id) => ({ id, label: t.methods[id] }))} value={snap.hand} onChange={(h) => engine.chooseHand(h)} />}
            <Button label={t.demoPlayer(snap.demoPlayer)} onPress={() => engine.setDemoPlayer(!snap.demoPlayer)} accessibilityLabel={t.demoPlayerHint} />
            <Button label={t.end} onPress={() => engine.stopPractice()} />
          </>
        )}
        <Segmented label={t.instrument} options={INSTRUMENTS.map((i) => ({ id: i.id, label: instrumentName(i.id) }))} value={snap.instrument} onChange={(id) => engine.chooseInstrument(id)} />
        {stringInstrument && (
          <Segmented
            label={t.method}
            options={instrumentInfo(snap.instrument).methods.map((m) => ({ id: m.id, label: t.methods[m.id] }))}
            value={snap.method}
            onChange={(m) => engine.chooseMethod(m)}
          />
        )}
        {narrow && <Segmented label={t.speed} options={SPEEDS.map((s) => ({ id: s, label: `${s}×` }))} value={snap.speed} onChange={(s) => engine.setSpeed(s)} />}
        <View style={{ flex: 1 }} />
        {practice && stats && (
          <Text style={ui.small}>
            {t.progress(stats.steps, stats.totalSteps - stats.startStep, accuracy, engine.waiting && !!p?.current)}
          </Text>
        )}
        {!showFretboard && (
          <>
            <Button label="◀" onPress={() => setRange((r) => shiftRange(r, -7))} accessibilityLabel={t.octaveDown} />
            <Button label="▶" onPress={() => setRange((r) => shiftRange(r, 7))} accessibilityLabel={t.octaveUp} />
          </>
        )}
      </View>

      <View style={styles.bar}>
        <Button
          label={`🎤 ${mic.status === 'on' ? t.micClose : mic.status === 'starting' ? t.micStarting : t.mic}`}
          onPress={() => void (mic.status === 'on' ? stopMic() : startMic())}
          primary={mic.status !== 'on'}
          accessibilityLabel={mic.status === 'on' ? t.micTurnOff : t.micTurnOn}
        />
        {mic.status === 'on' && (
          <>
            <Text style={styles.micNote}>
              {mic.held != null ? pitchName(mic.held) : mic.pitch != null ? t.micChecking(pitchName(mic.pitch)) : t.micListening}
              {mic.pitch != null ? ` · ${t.cents(mic.cents)}` : ''}
            </Text>
            <Button
              label={t.micMonitor(mic.monitor)}
              onPress={() => setMicMonitor(!mic.monitor)}
              accessibilityLabel={t.micMonitorHint}
            />
            <Text style={ui.small}>{t.headphones}</Text>
          </>
        )}
        {mic.error != null && <Text style={styles.micError}>{mic.status === 'denied' ? t.micDenied : (mic.error.detail ?? t.micErrors[mic.error.code])}</Text>}
      </View>

      {showFretboard && <Fretboard engine={engine} instrument={snap.instrument === 'guitar' ? 'guitar' : 'ukulele'} />}

      <Stage engine={engine} range={range} />

      {practice && snap.finished && stats && (
        <View style={styles.result} pointerEvents="box-none">
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t.done}</Text>
            <Text style={styles.cardLine}>{t.accuracy(accuracy)}</Text>
            <Text style={ui.small}>
              {t.summary({ correct: stats.correct, wrong: stats.wrong, clean: stats.cleanSteps, steps: stats.steps, time: fmtTime(stats.elapsedMs / 1000) })}
            </Text>
            <View style={[ui.row, { gap: 10, marginTop: 12 }]}>
              <Button label={t.again} primary onPress={() => engine.restartPractice()} />
              <Button label={t.end} onPress={() => engine.stopPractice()} />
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

/**
 * On-screen fretboard for guitar and ukulele practice. React Native views, drawn above the piano
 * stage. String 0 (the open-string array's first pitch) is the top row. Presses go through the
 * engine as screen keys; the practice engine still judges by pitch.
 */
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { placeOnFretboard, stringInstrument } from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
import type { Engine } from '../engine';
import { useMessages } from '../i18n';
import { pitchName } from '../songInfo';
import { colors } from '../ui/theme';
import { fretboardMessages } from './messages';

const NUM_H = 18;
const ROW_H = 36;
const CELL_MIN = 28;
const LABEL_W = 44;

export function Fretboard({ engine, instrument }: { engine: Engine; instrument: 'guitar' | 'ukulele' }) {
  const t = useMessages(fretboardMessages);
  const inst = stringInstrument(instrument);
  if (!inst) return null;
  const practice = engine.currentPractice;
  const targets = placeOnFretboard(practice?.current?.pitches ?? [], instrument);
  const targetAt = new Set(targets.map((s) => s.string * 100 + s.fret));
  const hit = practice?.hit;
  const wrong = practice?.wrong;
  const columns = inst.frets + 1;

  return (
    <View style={styles.board}>
      <View style={styles.labelCol}>
        <View style={styles.corner} />
        {inst.open.map((open, stringIndex) => (
          <View key={stringIndex} style={styles.labelCell}>
            <Text style={styles.labelText}>{pitchName(open)}</Text>
          </View>
        ))}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <View style={[styles.grid, { minWidth: columns * CELL_MIN }]}>
          <View style={styles.numRow}>
            {Array.from({ length: columns }, (_, fret) => (
              <View key={fret} style={styles.numCell}>
                <Text style={styles.numText}>{fret === 0 ? t.open : fret}</Text>
              </View>
            ))}
          </View>
          {inst.open.map((open, stringIndex) => {
            const name = pitchName(open);
            return (
              <View key={stringIndex} style={styles.stringRow}>
                <View style={styles.stringLine} pointerEvents="none" />
                {Array.from({ length: columns }, (_, fret) => {
                  const pitch = open + fret;
                  const isTarget = targetAt.has(stringIndex * 100 + fret);
                  const isHit = hit?.has(pitch) ?? false;
                  const isWrong = wrong?.has(pitch) ?? false;
                  return (
                    <Pressable
                      key={fret}
                      accessibilityRole="button"
                      accessibilityLabel={t.cell(name, fret)}
                      onPressIn={() => engine.pressScreenKey(pitch)}
                      onPressOut={() => engine.releaseScreenKey(pitch)}
                      style={[styles.cell, fret === 0 && styles.nut, isTarget && styles.target, isHit && styles.hit, isWrong && styles.wrong]}
                    >
                      {(isTarget || isHit || isWrong) && <View style={[styles.dot, isTarget && styles.dotTarget, isHit && styles.dotHit, isWrong && styles.dotWrong]} />}
                    </Pressable>
                  );
                })}
              </View>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  board: {
    flexDirection: 'row',
    marginHorizontal: 12,
    marginBottom: 4,
    backgroundColor: colors.panel,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    overflow: 'hidden',
  },
  labelCol: { width: LABEL_W, backgroundColor: colors.panel2, borderRightWidth: 1, borderRightColor: colors.border },
  corner: { height: NUM_H },
  labelCell: { height: ROW_H, alignItems: 'center', justifyContent: 'center' },
  labelText: { color: colors.text, fontSize: 12, fontWeight: '700' },
  scroll: { flexGrow: 1 },
  grid: { flexGrow: 1 },
  numRow: { height: NUM_H, flexDirection: 'row' },
  numCell: { flex: 1, minWidth: CELL_MIN, alignItems: 'center', justifyContent: 'center' },
  numText: { color: colors.muted, fontSize: 10, fontVariant: ['tabular-nums'] },
  stringRow: { height: ROW_H, flexDirection: 'row', alignItems: 'center' },
  stringLine: { position: 'absolute', left: 0, right: 0, height: 2, backgroundColor: colors.border },
  cell: {
    flex: 1,
    minWidth: CELL_MIN,
    height: ROW_H,
    alignItems: 'center',
    justifyContent: 'center',
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  nut: { borderRightWidth: 3, borderRightColor: colors.muted },
  target: { backgroundColor: colors.accentSoft },
  hit: { backgroundColor: colors.green },
  wrong: { backgroundColor: colors.red },
  dot: { width: 14, height: 14, borderRadius: 7 },
  dotTarget: { backgroundColor: colors.accent },
  dotHit: { backgroundColor: colors.text },
  dotWrong: { backgroundColor: colors.text },
});

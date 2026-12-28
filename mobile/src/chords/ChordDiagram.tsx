/**
 * 和弦圖（React Native View 畫，不用 Skia），畫 midi-core 的任何 ChordShape。規則跟網頁的
 * web/src/components/ChordDiagram.tsx 一樣：不彈（×）與空弦（○）標在琴枕上方，不是從第 1 格開始時
 * 左邊標「n格」，封閉畫成橫條，圓點裡寫手指編號。弦序跟 ChordShape.frets 一樣由左到右。
 */
import { StyleSheet, Text, View } from 'react-native';
import type { ChordShape } from '@arpeglow/midi-core/chordShapes';
import { getMessages, useMessages } from '../i18n';
import { colors } from '../ui/theme';
import { chordDiagramMessages } from './chordDiagram.messages';

const MIN_FRETS_SHOWN = 4;

/** 給螢幕閱讀器的按法說明，例如「C 和弦圖：6 弦不彈、5 弦第 3 格無名指、…」（目前的語言，render 時才呼叫） */
export function shapeLabel(shape: ChordShape, name: string): string {
  const t = getMessages(chordDiagramMessages);
  const n = shape.frets.length;
  const { barre } = shape;
  return t.shape(
    name,
    barre ? t.barre(shape.fingers[barre.fromString] || null, barre.fret, n - barre.fromString, n - barre.toString) : null,
    shape.frets.map((f, i) => (f === 'x' ? t.muted(n - i) : f === 0 ? t.open(n - i) : t.fretted(n - i, f, shape.fingers[i] || null))),
  );
}

export function ChordDiagram({ shape, size = 1, color = colors.amber, label }: { shape: ChordShape; size?: number; color?: string; label?: string }) {
  const t = useMessages(chordDiagramMessages);
  const strings = shape.frets.length;
  const pressed = shape.frets.filter((f): f is number => typeof f === 'number' && f > 0);
  const base = Math.max(1, shape.baseFret);
  const fretsShown = Math.max(MIN_FRETS_SHOWN, (pressed.length ? Math.max(...pressed) : 0) - base + 1);
  const dx = 20 * size;
  const dy = 24 * size;
  const left = 24 * size;
  const top = 22 * size;
  const gridW = dx * (strings - 1);
  const gridH = dy * fretsShown;
  const w = left + gridW + 12 * size;
  const h = top + gridH + 6 * size;
  const r = Math.min(9 * size, dx * 0.42);
  const x = (i: number) => left + i * dx;
  const cy = (fret: number) => top + (fret - base + 0.5) * dy;
  const font = 11 * size;

  return (
    <View style={{ width: w, height: h }} accessible accessibilityLabel={shapeLabel(shape, label ?? shape.chord)}>
      {/* 琴枕（從第 1 格開始時畫粗一點） */}
      <View style={{ position: 'absolute', left: x(0), top: top - (base === 1 ? 3 * size : 0), width: gridW, height: base === 1 ? 4 * size : 1, backgroundColor: colors.text }} />
      {Array.from({ length: fretsShown }, (_, k) => (
        <View key={`f${k}`} style={{ position: 'absolute', left: x(0), top: top + (k + 1) * dy, width: gridW, height: 1, backgroundColor: colors.muted }} />
      ))}
      {Array.from({ length: strings }, (_, i) => (
        <View key={`s${i}`} style={{ position: 'absolute', left: x(i), top, width: 1, height: gridH, backgroundColor: colors.muted }} />
      ))}
      {base > 1 && <Text style={[styles.base, { left: 0, top: cy(base) - font * 0.7, width: left - 4 * size, fontSize: font }]}>{t.baseFret(base)}</Text>}
      {shape.frets.map((f, i) =>
        f === 'x' || f === 0 ? (
          <Text key={`o${i}`} style={[styles.mark, { left: x(i) - 8 * size, top: 0, width: 16 * size, fontSize: font + 1 }]}>
            {f === 'x' ? '×' : '○'}
          </Text>
        ) : null,
      )}
      {shape.barre && (
        <View
          style={{
            position: 'absolute',
            left: x(shape.barre.fromString) - r,
            top: cy(shape.barre.fret) - r,
            width: x(shape.barre.toString) - x(shape.barre.fromString) + 2 * r,
            height: 2 * r,
            borderRadius: r,
            backgroundColor: color,
          }}
        />
      )}
      {shape.frets.map((f, i) => {
        if (typeof f !== 'number' || f <= 0) return null;
        const finger = shape.fingers[i];
        return (
          <View key={`d${i}`} style={[styles.dot, { left: x(i) - r, top: cy(f) - r, width: 2 * r, height: 2 * r, borderRadius: r, backgroundColor: color }]}>
            {finger ? <Text style={[styles.finger, { fontSize: font }]}>{finger}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  base: { position: 'absolute', color: colors.muted, textAlign: 'right' },
  mark: { position: 'absolute', color: colors.muted, textAlign: 'center' },
  dot: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  finger: { color: '#1a1206', fontWeight: '800' },
});

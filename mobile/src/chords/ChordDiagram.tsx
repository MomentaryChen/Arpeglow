/**
 * 和弦圖（React Native View 畫，不用 Skia），畫 midi-core 的任何 ChordShape。規則跟網頁的
 * web/src/components/ChordDiagram.tsx 一樣：不彈（×）與空弦（○）標在琴枕上方，不是從第 1 格開始時
 * 左邊標「n格」，封閉畫成橫條，圓點裡寫手指編號。弦序跟 ChordShape.frets 一樣由左到右。
 */
import { StyleSheet, Text, View } from 'react-native';
import type { ChordShape } from '@arpeglow/midi-core/chordShapes';
import { colors } from '../ui/theme';

const FINGER_NAMES = ['', '食指', '中指', '無名指', '小指'];
const MIN_FRETS_SHOWN = 4;

/** 給螢幕閱讀器的按法說明，例如「6 弦不彈、5 弦第 3 格無名指、…」 */
export function describeShape(shape: ChordShape): string {
  const n = shape.frets.length;
  const parts: string[] = [];
  if (shape.barre) {
    const f = shape.fingers[shape.barre.fromString];
    parts.push(`${f ? FINGER_NAMES[f] : ''}封閉第 ${shape.barre.fret} 格（${n - shape.barre.fromString} 到 ${n - shape.barre.toString} 弦）`);
  }
  parts.push(
    shape.frets
      .map((f, i) => {
        const num = n - i;
        if (f === 'x') return `${num} 弦不彈`;
        if (f === 0) return `${num} 弦空弦`;
        const finger = shape.fingers[i];
        return `${num} 弦第 ${f} 格${finger ? (FINGER_NAMES[finger] ?? '') : ''}`;
      })
      .join('、'),
  );
  return parts.join('；');
}

export function ChordDiagram({ shape, size = 1, color = colors.amber, label }: { shape: ChordShape; size?: number; color?: string; label?: string }) {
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
    <View style={{ width: w, height: h }} accessible accessibilityLabel={`${label ?? shape.chord} 和弦圖：${describeShape(shape)}`}>
      {/* 琴枕（從第 1 格開始時畫粗一點） */}
      <View style={{ position: 'absolute', left: x(0), top: top - (base === 1 ? 3 * size : 0), width: gridW, height: base === 1 ? 4 * size : 1, backgroundColor: colors.text }} />
      {Array.from({ length: fretsShown }, (_, k) => (
        <View key={`f${k}`} style={{ position: 'absolute', left: x(0), top: top + (k + 1) * dy, width: gridW, height: 1, backgroundColor: colors.muted }} />
      ))}
      {Array.from({ length: strings }, (_, i) => (
        <View key={`s${i}`} style={{ position: 'absolute', left: x(i), top, width: 1, height: gridH, backgroundColor: colors.muted }} />
      ))}
      {base > 1 && <Text style={[styles.base, { left: 0, top: cy(base) - font * 0.7, width: left - 4 * size, fontSize: font }]}>{base}格</Text>}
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

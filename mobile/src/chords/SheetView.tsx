/**
 * 和弦譜的畫面：和弦在歌詞上方、小節行畫成格子、段落標題、註解。編輯頁的預覽與跟彈頁的譜共用。
 * 跟彈時傳 current（目前的 line / segment）把那個和弦點亮，onLineLayout 回報每一行的位置給自動捲動用，
 * onPressSegment 讓使用者點一個和弦跳過去。
 */
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Segment, SheetLine } from '@arpeglow/midi-core/chordSheet';
import { musicMessages } from '@arpeglow/midi-core/music/messages';
import { useMessages } from '../i18n';
import { colors } from '../ui/theme';
import { sheetViewMessages } from './sheetView.messages';

export interface SheetCursor {
  line: number;
  segment: number;
}

interface Props {
  lines: readonly SheetLine[];
  current?: SheetCursor | null;
  /** 正在重複的那一行 */
  loopLine?: number | null;
  onLineLayout?: (line: number, y: number) => void;
  onPressSegment?: (line: number, segment: number) => void;
  /** 字的大小倍率 */
  scale?: number;
}

export const SheetView = memo(function SheetView({ lines, current, loopLine, onLineLayout, onPressSegment, scale = 1 }: Props) {
  const fs = (n: number) => ({ fontSize: n * scale, lineHeight: n * scale * 1.35 });
  return (
    <View>
      {lines.map((line, li) => (
        <View
          key={li}
          onLayout={onLineLayout ? (e) => onLineLayout(li, e.nativeEvent.layout.y) : undefined}
          style={loopLine === li ? styles.loopLine : undefined}
        >
          <Line line={line} li={li} current={current?.line === li ? current.segment : null} onPressSegment={onPressSegment} fs={fs} />
        </View>
      ))}
    </View>
  );
});

function Line({
  line,
  li,
  current,
  onPressSegment,
  fs,
}: {
  line: SheetLine;
  li: number;
  current: number | null;
  onPressSegment?: (line: number, segment: number) => void;
  fs: (n: number) => { fontSize: number; lineHeight: number };
}) {
  const t = useMessages(sheetViewMessages);
  switch (line.kind) {
    case 'blank':
      return <View style={{ height: 10 }} />;
    case 'section':
      return <Text style={[styles.section, fs(14)]}>{line.label}</Text>;
    case 'sectionEnd':
      return null;
    case 'comment':
      return <Text style={[styles.comment, fs(14)]}>{line.text}</Text>;
    case 'directive':
      return <Text style={[styles.comment, fs(13)]}>{line.raw}</Text>;
    case 'beats':
      return <Text style={[styles.beats, fs(12)]}>{t.beatsFromHere(line.beats)}</Text>;
    case 'lyrics': {
      if (!line.segments.some((s) => s.chord !== undefined))
        return <Text style={[styles.text, fs(17)]}>{line.segments.map((s) => s.text).join('')}</Text>;
      return (
        <View style={styles.lyrics}>
          {line.segments.map((s, i) => (
            <SegmentBox key={i} s={s} on={current === i} press={onPressSegment && s.chord !== undefined && !s.invalid ? () => onPressSegment(li, i) : undefined} fs={fs} />
          ))}
        </View>
      );
    }
    case 'bars': {
      const bars = new Map<number, { s: Segment; i: number }[]>();
      line.segments.forEach((s, i) => {
        const b = s.bar ?? 0;
        if (!bars.has(b)) bars.set(b, []);
        bars.get(b)!.push({ s, i });
      });
      return (
        <View style={styles.bars}>
          {[...bars.entries()].map(([b, segs]) => (
            <View key={b} style={styles.bar}>
              {segs.some((x) => x.s.chord !== undefined) ? (
                segs.map(({ s, i }) =>
                  s.chord === undefined ? null : (
                    <Pressable key={i} disabled={!onPressSegment || s.invalid} onPress={() => onPressSegment?.(li, i)} style={[styles.chordPill, current === i && styles.chordOn]}>
                      <Text style={[styles.chord, fs(17), s.invalid && styles.invalid, current === i && styles.chordTextOn]}>{s.chord}</Text>
                    </Pressable>
                  ),
                )
              ) : (
                <Text style={[styles.comment, fs(17)]}>–</Text>
              )}
            </View>
          ))}
        </View>
      );
    }
  }
}

function SegmentBox({ s, on, press, fs }: { s: Segment; on: boolean; press?: () => void; fs: (n: number) => { fontSize: number; lineHeight: number } }) {
  const t = useMessages(musicMessages);
  return (
    <Pressable disabled={!press} onPress={press} style={styles.seg} accessibilityRole={press ? 'button' : undefined}>
      <View style={[styles.chordPill, on && styles.chordOn]}>
        <Text style={[styles.chord, fs(15), s.invalid && styles.invalid, on && styles.chordTextOn]}>
          {s.chord ?? ' '}
          {s.beats !== undefined && <Text style={fs(11)}> {t.beats(s.beats)}</Text>}
        </Text>
      </View>
      <Text style={[styles.text, fs(17), on && styles.textOn]}>{s.text || ' '}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { color: colors.amber, fontWeight: '800', marginTop: 10, marginBottom: 2 },
  comment: { color: colors.muted, fontStyle: 'italic' },
  beats: { color: colors.muted },
  text: { color: colors.text },
  textOn: { color: colors.amber },
  lyrics: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', marginVertical: 3 },
  seg: { marginRight: 2 },
  chordPill: { alignSelf: 'flex-start', borderRadius: 6, paddingHorizontal: 3 },
  chordOn: { backgroundColor: colors.amber },
  chord: { color: colors.amber, fontWeight: '800' },
  chordTextOn: { color: '#1a1206' },
  invalid: { color: colors.red, textDecorationLine: 'underline' },
  bars: { flexDirection: 'row', flexWrap: 'wrap', marginVertical: 4 },
  bar: { flexDirection: 'row', gap: 6, minWidth: 64, paddingHorizontal: 8, paddingVertical: 4, borderLeftWidth: 2, borderLeftColor: colors.border },
  loopLine: { backgroundColor: colors.amberSoft, borderRadius: 8 },
});

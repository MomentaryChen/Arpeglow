/**
 * 和弦模式的首頁（吉他、烏克麗麗）：示範曲〈小星星〉、我的和弦譜（存在這台裝置上）、新增和弦譜。
 * 對應網頁的 /chords（web/src/chords/ChordHubPage.tsx）。和弦模式的畫面不提 MIDI。
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { DEMO_CHORD_SONGS } from '@arpeglow/midi-core/demoChordSongs';
import type { ChordSheetRecord } from '@arpeglow/midi-core/chordSheetStore';
import { formatEdited, summarize } from '@arpeglow/midi-core/sheetText';
import type { PlaySource } from '../../chords/playSource';
import { sheetStore } from '../../storage/appStorage';
import { Button } from '../../ui/controls';
import { InstrumentPicker } from '../../ui/InstrumentPicker';
import { accentFor, colors, ui } from '../../ui/theme';
import { getProfile } from '@arpeglow/midi-core/instrumentProfiles';

const PREVIEW_CHORDS = 6;
const UNDO_MS = 8000;
const amber = accentFor(true);
const INSTRUMENT_LABEL = { guitar: '吉他', ukulele: '烏克麗麗' } as const;

export function ChordHubScreen({
  instrument,
  onPlay,
  onEdit,
}: {
  instrument: 'guitar' | 'ukulele';
  onPlay: (source: PlaySource, listen: boolean) => void;
  onEdit: (id: string | null) => void;
}) {
  const store = sheetStore();
  const [sheets, setSheets] = useState<ChordSheetRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleted, setDeleted] = useState<ChordSheetRecord | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  async function reload() {
    try {
      setSheets(await store.list());
    } catch (e) {
      console.warn('[chord-sheets] list failed', e);
      setError('讀不到這台裝置上的和弦譜。');
      setSheets([]);
    }
  }

  useEffect(() => {
    void reload();
    return () => clearTimeout(undoTimer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function remove(sheet: ChordSheetRecord) {
    await store.delete(sheet.id);
    setDeleted(sheet);
    clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setDeleted(null), UNDO_MS);
    await reload();
  }

  async function undo() {
    if (!deleted) return;
    clearTimeout(undoTimer.current);
    await store.restore(deleted);
    setDeleted(null);
    await reload();
  }

  const demo = DEMO_CHORD_SONGS[0];
  const demoSource: PlaySource = { kind: 'demo', id: demo.id, title: demo.title, text: demo.sheet };
  const label = INSTRUMENT_LABEL[instrument];

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.brand}>
        <Image source={require('../../../assets/splash-icon.png')} style={styles.logo} accessibilityIgnoresInvertColors />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Arpeglow 琶光</Text>
          <Text style={ui.small}>用{label}跟著和弦譜彈：看和弦圖、跟著拍子刷</Text>
        </View>
      </View>
      <InstrumentPicker />

      <View style={styles.card}>
        <Text style={styles.tag}>示範曲</Text>
        <Text style={styles.cardTitle}>〈{demo.title}〉</Text>
        <Text style={ui.small}>只用三個和弦，適合第一次跟彈。</Text>
        <View style={styles.actions}>
          <Button label={`${getProfile(instrument).icon} 開始跟彈`} primary accent={amber} onPress={() => onPlay(demoSource, false)} />
          <Button label="🎧 試聽" onPress={() => onPlay(demoSource, true)} accessibilityLabel="試聽示範曲的和弦伴奏" />
        </View>
      </View>

      <View style={styles.head}>
        <Text style={styles.h2}>我的和弦譜</Text>
        <Button label="＋ 新增和弦譜" primary accent={amber} onPress={() => onEdit(null)} />
      </View>
      {!store.persistent && <Text style={styles.warn}>這台裝置現在存不了檔案：和弦譜只留到關掉 App 為止。</Text>}
      {error && <Text style={styles.warn}>{error}</Text>}
      {deleted && (
        <View style={styles.undo}>
          <Text style={styles.undoText} numberOfLines={1}>
            已刪除「{deleted.title}」
          </Text>
          <Button label="復原" onPress={() => void undo()} />
        </View>
      )}
      {sheets === null ? (
        <ActivityIndicator color={colors.amber} />
      ) : sheets.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>還沒有和弦譜</Text>
          <Text style={ui.small}>和弦譜就是歌詞加上和弦，例如 [C]一閃一閃[F]亮晶晶。從網路上複製、和弦寫在歌詞上一行的譜，貼上後可以一鍵轉換。</Text>
        </View>
      ) : (
        sheets.map((s) => <SheetItem key={s.id} sheet={s} onPlay={(listen) => onPlay({ kind: 'sheet', id: s.id, title: s.title, text: s.text, instrument: s.instrument }, listen)} onEdit={() => onEdit(s.id)} onDelete={() => void remove(s)} />)
      )}

      <Text style={[ui.small, styles.credit]}>Arpeglow 琶光 · FSL-1.1-ALv2。和弦譜只存在這台裝置上，不會上傳。</Text>
    </ScrollView>
  );
}

function SheetItem({ sheet, onPlay, onEdit, onDelete }: { sheet: ChordSheetRecord; onPlay: (listen: boolean) => void; onEdit: () => void; onDelete: () => void }) {
  const { meta, chords } = summarize(sheet.text);
  const info = [meta.artist, meta.key && `${meta.key} 調`, sheet.instrument && INSTRUMENT_LABEL[sheet.instrument]].filter(Boolean);
  const more = chords.length - PREVIEW_CHORDS;
  return (
    <View style={styles.item}>
      <View style={{ flex: 1, minWidth: 180 }}>
        <Text style={styles.itemTitle} numberOfLines={1}>
          {sheet.title}
        </Text>
        {info.length > 0 && <Text style={ui.small}>{info.join(' · ')}</Text>}
        {chords.length > 0 && (
          <Text style={styles.chords} numberOfLines={1}>
            {chords.slice(0, PREVIEW_CHORDS).join(' ')}
            {more > 0 ? ` …＋${more}` : ''}
          </Text>
        )}
        <Text style={ui.small}>{formatEdited(sheet.updatedAt)}編輯</Text>
      </View>
      <View style={styles.itemActions}>
        <Button label="跟彈" primary accent={amber} onPress={() => onPlay(false)} accessibilityLabel={`跟彈 ${sheet.title}`} />
        <Button label="試聽" onPress={() => onPlay(true)} accessibilityLabel={`試聽 ${sheet.title}`} />
        <Button label="編輯" onPress={onEdit} accessibilityLabel={`編輯 ${sheet.title}`} />
        <Button label="刪除" onPress={onDelete} accessibilityLabel={`刪除 ${sheet.title}`} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: 24, gap: 16, maxWidth: 820, width: '100%', alignSelf: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  logo: { width: 64, height: 64 },
  title: { color: colors.text, fontSize: 28, fontWeight: '800' },
  card: { backgroundColor: colors.panel, borderColor: colors.amber, borderWidth: 1, borderRadius: 16, padding: 18, gap: 6 },
  tag: { color: colors.amber, fontWeight: '800', fontSize: 13 },
  cardTitle: { color: colors.text, fontSize: 22, fontWeight: '800' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  h2: { color: colors.text, fontSize: 20, fontWeight: '800' },
  warn: { color: colors.amber, fontSize: 14 },
  undo: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.panel2, borderRadius: 10, padding: 8 },
  undoText: { color: colors.text, flex: 1 },
  empty: { backgroundColor: colors.panel, borderRadius: 12, padding: 16, gap: 6 },
  emptyTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  item: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center', backgroundColor: colors.panel, borderColor: colors.border, borderWidth: 1, borderRadius: 12, padding: 12 },
  itemTitle: { color: colors.text, fontSize: 17, fontWeight: '700' },
  chords: { color: colors.amber, fontSize: 14, fontWeight: '700', marginVertical: 2 },
  itemActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  credit: { marginTop: 12 },
});

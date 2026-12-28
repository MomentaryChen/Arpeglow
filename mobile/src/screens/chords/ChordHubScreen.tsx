/**
 * 和弦模式的首頁（吉他、烏克麗麗）：示範曲〈小星星〉、我的和弦譜（存在這台裝置上）、新增和弦譜。
 * 對應網頁的 /chords（web/src/chords/ChordHubPage.tsx）。和弦模式的畫面不提 MIDI。
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { DEMO_CHORD_SONGS } from '@arpeglow/midi-core/demoChordSongs';
import type { ChordSheetRecord } from '@arpeglow/midi-core/chordSheetStore';
import { formatEdited, summarize } from '@arpeglow/midi-core/sheetText';
import { sheetName } from '@arpeglow/midi-core/songTitles';
import { instrumentName } from '@arpeglow/midi-core/music/messages';
import type { PlaySource } from '../../chords/playSource';
import { useMessages } from '../../i18n';
import { sheetStore } from '../../storage/appStorage';
import { Button } from '../../ui/controls';
import { InstrumentPicker } from '../../ui/InstrumentPicker';
import { LocalePicker } from '../../ui/LocalePicker';
import { accentFor, colors, ui } from '../../ui/theme';
import { getProfile } from '@arpeglow/midi-core/instrumentProfiles';
import { chordHubMessages } from './chordHub.messages';

const PREVIEW_CHORDS = 6;
const UNDO_MS = 8000;
const amber = accentFor(true);

export function ChordHubScreen({
  instrument,
  onPlay,
  onEdit,
}: {
  instrument: 'guitar' | 'ukulele';
  onPlay: (source: PlaySource, listen: boolean) => void;
  onEdit: (id: string | null) => void;
}) {
  const t = useMessages(chordHubMessages);
  const store = sheetStore();
  const [sheets, setSheets] = useState<ChordSheetRecord[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [deleted, setDeleted] = useState<ChordSheetRecord | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  async function reload() {
    try {
      setSheets(await store.list());
    } catch (e) {
      console.warn('[chord-sheets] list failed', e);
      setFailed(true);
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

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.brand}>
        <Image source={require('../../../assets/splash-icon.png')} style={styles.logo} accessibilityIgnoresInvertColors />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{t.brand}</Text>
          <Text style={ui.small}>{t.lead(instrumentName(instrument))}</Text>
        </View>
      </View>
      <InstrumentPicker />

      <View style={styles.card}>
        <Text style={styles.tag}>{t.demo}</Text>
        <Text style={styles.cardTitle}>{t.songTitle(demo.title)}</Text>
        <Text style={ui.small}>{t.demoText}</Text>
        <View style={styles.actions}>
          <Button label={`${getProfile(instrument).icon} ${t.startDemo}`} primary accent={amber} onPress={() => onPlay(demoSource, false)} />
          <Button label={`🎧 ${t.listen}`} onPress={() => onPlay(demoSource, true)} accessibilityLabel={t.listenDemo} />
        </View>
      </View>

      <View style={styles.head}>
        <Text style={styles.h2}>{t.mySheets}</Text>
        <Button label={t.addSheet} primary accent={amber} onPress={() => onEdit(null)} />
      </View>
      {!store.persistent && <Text style={styles.warn}>{t.notPersistent}</Text>}
      {failed && <Text style={styles.warn}>{t.listFailed}</Text>}
      {deleted && (
        <View style={styles.undo}>
          <Text style={styles.undoText} numberOfLines={1}>
            {t.deleted(sheetName(deleted.title))}
          </Text>
          <Button label={t.undo} onPress={() => void undo()} />
        </View>
      )}
      {sheets === null ? (
        <ActivityIndicator color={colors.amber} />
      ) : sheets.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>{t.noSheets}</Text>
          <Text style={ui.small}>{t.whatIsASheet}</Text>
        </View>
      ) : (
        sheets.map((s) => <SheetItem key={s.id} sheet={s} onPlay={(listen) => onPlay({ kind: 'sheet', id: s.id, title: s.title, text: s.text, instrument: s.instrument }, listen)} onEdit={() => onEdit(s.id)} onDelete={() => void remove(s)} />)
      )}

      <LocalePicker accent={amber} />
      <Text style={[ui.small, styles.credit]}>{t.credit}</Text>
    </ScrollView>
  );
}

function SheetItem({ sheet, onPlay, onEdit, onDelete }: { sheet: ChordSheetRecord; onPlay: (listen: boolean) => void; onEdit: () => void; onDelete: () => void }) {
  const t = useMessages(chordHubMessages);
  const { meta, chords } = summarize(sheet.text);
  const title = sheetName(sheet.title);
  const info = [meta.artist, meta.key && t.keyOf(meta.key), sheet.instrument && instrumentName(sheet.instrument)].filter(Boolean);
  const more = chords.length - PREVIEW_CHORDS;
  return (
    <View style={styles.item}>
      <View style={{ flex: 1, minWidth: 180 }}>
        <Text style={styles.itemTitle} numberOfLines={1}>
          {title}
        </Text>
        {info.length > 0 && <Text style={ui.small}>{info.join(' · ')}</Text>}
        {chords.length > 0 && (
          <Text style={styles.chords} numberOfLines={1}>
            {chords.slice(0, PREVIEW_CHORDS).join(' ')}
            {more > 0 ? t.moreChords(more) : ''}
          </Text>
        )}
        <Text style={ui.small}>{t.edited(formatEdited(sheet.updatedAt))}</Text>
      </View>
      <View style={styles.itemActions}>
        <Button label={t.play} primary accent={amber} onPress={() => onPlay(false)} accessibilityLabel={t.playSheet(title)} />
        <Button label={t.listen} onPress={() => onPlay(true)} accessibilityLabel={t.listenSheet(title)} />
        <Button label={t.edit} onPress={onEdit} accessibilityLabel={t.editSheet(title)} />
        <Button label={t.remove} onPress={onDelete} accessibilityLabel={t.removeSheet(title)} />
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

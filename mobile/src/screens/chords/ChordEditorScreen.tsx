/**
 * 新增 / 編輯和弦譜：貼上原文、即時預覽、「和弦在歌詞上一行」的譜提議轉換、存在這台裝置上。
 * 對應網頁的 /chords/edit（web/src/chords/ChordEditorPage.tsx）。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, KeyboardAvoidingView, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { parseChordSheet } from '@arpeglow/midi-core/chordSheet';
import { convertChordsOverLyrics, looksLikeChordsOverLyrics } from '@arpeglow/midi-core/chordsOverLyrics';
import type { ChordSheetRecord } from '@arpeglow/midi-core/chordSheetStore';
import { sheetTitle, summarize } from '@arpeglow/midi-core/sheetText';
import { sheetName } from '@arpeglow/midi-core/songTitles';
import { SheetView } from '../../chords/SheetView';
import { useMessages } from '../../i18n';
import { sheetStore } from '../../storage/appStorage';
import { Button } from '../../ui/controls';
import { accentFor, colors, ui } from '../../ui/theme';
import { chordEditorMessages } from './chordEditor.messages';

const amber = accentFor(true);

export function ChordEditorScreen({
  id,
  instrument,
  onBack,
  onSaved,
}: {
  id: string | null;
  instrument: 'guitar' | 'ukulele';
  onBack: () => void;
  /** 存好了；play = 存好就去跟彈 */
  onSaved: (record: ChordSheetRecord, play: boolean) => void;
}) {
  const t = useMessages(chordEditorMessages);
  const store = sheetStore();
  const [loading, setLoading] = useState(!!id);
  const [missing, setMissing] = useState(false);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [saved, setSaved] = useState({ title: '', text: '' });
  const [declined, setDeclined] = useState<string | null>(null);
  const [error, setError] = useState<keyof typeof t.errors | null>(null);
  const [busy, setBusy] = useState(false);
  const [savedNote, setSavedNote] = useState(false);
  const { width } = useWindowDimensions();
  const wide = width >= 900;

  useEffect(() => {
    if (!id) return;
    let alive = true;
    store
      .get(id)
      .then((r) => {
        if (!alive) return;
        if (!r) setMissing(true);
        else {
          const shown = r.title && sheetName(r.title);
          setTitle(shown);
          setText(r.text);
          setSaved({ title: shown, text: r.text });
        }
      })
      .catch(() => alive && setMissing(true))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // 看起來是「和弦在歌詞上一行」：先給使用者看轉換後的樣子，確定才換掉原文
  const offer = useMemo(() => (text !== declined && looksLikeChordsOverLyrics(text) ? convertChordsOverLyrics(text) : null), [text, declined]);
  const previewText = offer ?? text;
  const sheet = useMemo(() => parseChordSheet(previewText), [previewText]);
  const summary = useMemo(() => summarize(previewText), [previewText]);
  const dirty = title !== saved.title || text !== saved.text;

  const back = () => {
    if (!dirty) return onBack();
    Alert.alert(t.unsaved, t.unsavedText, [
      { text: t.keepEditing, style: 'cancel' },
      { text: t.discard, style: 'destructive', onPress: onBack },
    ]);
  };

  // Android 返回鍵：跟「‹ 和弦譜」一樣，有沒存的修改先問
  const backRef = useRef(back);
  backRef.current = back;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      backRef.current();
      return true;
    });
    return () => sub.remove();
  }, []);

  async function save(play: boolean) {
    if (!text.trim()) {
      setError('empty');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const record = await store.save({ id: id ?? undefined, title: sheetTitle(title, text), text, instrument });
      setSaved({ title: record.title, text: record.text });
      setTitle(record.title);
      if (!play) {
        setSavedNote(true);
        setTimeout(() => setSavedNote(false), 2000);
      }
      onSaved(record, play);
    } catch (e) {
      console.warn('[chord-sheets] save failed', e);
      setError('saveFailed');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <ActivityIndicator style={{ marginTop: 40 }} color={colors.amber} />;
  if (missing)
    return (
      <View style={styles.page}>
        <Text style={styles.h1}>{t.notFound}</Text>
        <Text style={ui.small}>{t.notFoundText}</Text>
        <Button label={`‹ ${t.backToList}`} onPress={onBack} />
      </View>
    );

  const editor = (
    <View style={[styles.pane, wide && { flex: 1 }]}>
      <Text style={styles.label}>{t.title}</Text>
      <TextInput value={title} onChangeText={setTitle} placeholder={t.titleExample} placeholderTextColor={colors.muted} style={styles.input} accessibilityLabel={t.titleLabel} />
      <Text style={styles.label}>{t.sheet}</Text>
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder={t.sheetExample}
        placeholderTextColor={colors.muted}
        style={[styles.input, styles.textarea]}
        multiline
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        textAlignVertical="top"
        accessibilityLabel={t.sheetLabel}
      />
      {offer && (
        <View style={styles.offer}>
          <Text style={styles.offerText}>{t.convertOffer}</Text>
          <View style={styles.row}>
            <Button label={t.convert} primary accent={amber} onPress={() => setText(offer)} />
            <Button label={t.keepOriginal} onPress={() => setDeclined(text)} />
          </View>
        </View>
      )}
      <Text style={ui.small}>{t.help}</Text>
    </View>
  );

  const preview = (
    <View style={[styles.pane, styles.preview, wide && { flex: 1 }]}>
      <Text style={styles.label}>{offer ? t.previewConverted : t.preview}</Text>
      {previewText.trim() ? <SheetView lines={sheet.lines} /> : <Text style={ui.small}>{t.previewEmpty}</Text>}
      {summary.invalid.length > 0 && (
        <Text style={styles.invalid}>{t.invalid(summary.invalid)}</Text>
      )}
      {previewText.trim() !== '' && <Text style={styles.chords}>{t.chordsUsed(summary.chords)}</Text>}
    </View>
  );

  // 鍵盤打開時把畫面往上縮：Android 全螢幕（edge-to-edge）時 adjustResize 不會縮，譜打長了游標會躲在鍵盤後面
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <View style={styles.top}>
        <Button label={`‹ ${t.back}`} onPress={back} accessibilityLabel={t.backToList} />
        <Text style={styles.h1} numberOfLines={1}>
          {id ? t.editSheet : t.newSheet}
        </Text>
        <View style={{ flex: 1 }} />
        {busy && <ActivityIndicator color={colors.amber} />}
        {savedNote && !dirty && <Text style={styles.saved}>{t.saved}</Text>}
        <Button label={t.save} onPress={() => void save(false)} disabled={busy} />
        <Button label={t.saveAndPlay} primary accent={amber} onPress={() => void save(true)} disabled={busy} />
      </View>
      {error && <Text style={styles.error}>{t.errors[error]}</Text>}
      <ScrollView contentContainerStyle={[styles.page, wide && styles.wide]} keyboardShouldPersistTaps="handled">
        {editor}
        {preview}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 8, flexWrap: 'wrap' },
  page: { padding: 16, gap: 16 },
  wide: { flexDirection: 'row', alignItems: 'flex-start' },
  pane: { gap: 8 },
  preview: { backgroundColor: colors.panel, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 14 },
  h1: { color: colors.text, fontSize: 20, fontWeight: '800', flexShrink: 1 },
  label: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  input: { color: colors.text, backgroundColor: colors.panel2, borderColor: colors.border, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 16 },
  textarea: { minHeight: 260, fontFamily: 'monospace', fontSize: 15 },
  offer: { backgroundColor: colors.amberSoft, borderRadius: 10, padding: 12, gap: 8 },
  offerText: { color: colors.text, fontSize: 14 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  invalid: { color: colors.red, fontSize: 14 },
  chords: { color: colors.amber, fontSize: 14, fontWeight: '700' },
  saved: { color: colors.green, fontSize: 14, fontWeight: '700' },
  error: { color: colors.red, fontSize: 14, paddingHorizontal: 16 },
});

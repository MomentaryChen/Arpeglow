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
import { SheetView } from '../../chords/SheetView';
import { sheetStore } from '../../storage/appStorage';
import { Button } from '../../ui/controls';
import { accentFor, colors, ui } from '../../ui/theme';

const amber = accentFor(true);
const PLACEHOLDER = '[C]一閃一閃[F]亮晶[C]晶\n| C | F G | C |';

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
  const store = sheetStore();
  const [loading, setLoading] = useState(!!id);
  const [missing, setMissing] = useState(false);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [saved, setSaved] = useState({ title: '', text: '' });
  const [declined, setDeclined] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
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
          setTitle(r.title);
          setText(r.text);
          setSaved({ title: r.title, text: r.text });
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
    Alert.alert('還沒儲存', '離開的話這次的修改會不見。', [
      { text: '繼續編輯', style: 'cancel' },
      { text: '不存了', style: 'destructive', onPress: onBack },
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
      setError('先貼上或輸入和弦譜。');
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
      setError('存不進去這台裝置，請再試一次。');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <ActivityIndicator style={{ marginTop: 40 }} color={colors.amber} />;
  if (missing)
    return (
      <View style={styles.page}>
        <Text style={styles.h1}>找不到這份和弦譜</Text>
        <Text style={ui.small}>可能已經刪除了。</Text>
        <Button label="‹ 回和弦譜清單" onPress={onBack} />
      </View>
    );

  const editor = (
    <View style={[styles.pane, wide && { flex: 1 }]}>
      <Text style={styles.label}>標題</Text>
      <TextInput value={title} onChangeText={setTitle} placeholder="例如：小星星" placeholderTextColor={colors.muted} style={styles.input} accessibilityLabel="和弦譜標題" />
      <Text style={styles.label}>和弦譜</Text>
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder={PLACEHOLDER}
        placeholderTextColor={colors.muted}
        style={[styles.input, styles.textarea]}
        multiline
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        textAlignVertical="top"
        accessibilityLabel="和弦譜原文"
      />
      {offer && (
        <View style={styles.offer}>
          <Text style={styles.offerText}>這份譜的和弦是網路上常見的寫法（寫在歌詞上一行，或沒有加方括號）。要轉換成和弦譜格式嗎？預覽顯示的是轉換後的樣子。</Text>
          <View style={styles.row}>
            <Button label="轉換成和弦譜格式" primary accent={amber} onPress={() => setText(offer)} />
            <Button label="保持原樣" onPress={() => setDeclined(text)} />
          </View>
        </View>
      )}
      <Text style={ui.small}>格式：[C]歌詞 把和弦放在字前面；| C | G | 是小節行；{'{key: G}'}、{'{tempo: 90}'}、{'{capo: 2}'} 寫資訊。</Text>
    </View>
  );

  const preview = (
    <View style={[styles.pane, styles.preview, wide && { flex: 1 }]}>
      <Text style={styles.label}>{offer ? '預覽（轉換後的樣子，還沒套用）' : '預覽'}</Text>
      {previewText.trim() ? <SheetView lines={sheet.lines} /> : <Text style={ui.small}>輸入或貼上和弦譜，這裡會即時顯示和弦排在歌詞上方的樣子。</Text>}
      {summary.invalid.length > 0 && (
        <Text style={styles.invalid}>
          有 {summary.invalid.length} 個看不懂的和弦：{summary.invalid.map((x) => `第 ${x.lineNo} 行「${x.chord}」`).join('、')}。跟彈時會跳過。
        </Text>
      )}
      {previewText.trim() !== '' && <Text style={styles.chords}>{summary.chords.length ? `用到 ${summary.chords.length} 個和弦：${summary.chords.join(' ')}` : '還沒有看得懂的和弦'}</Text>}
    </View>
  );

  // 鍵盤打開時把畫面往上縮：Android 全螢幕（edge-to-edge）時 adjustResize 不會縮，譜打長了游標會躲在鍵盤後面
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <View style={styles.top}>
        <Button label="‹ 和弦譜" onPress={back} accessibilityLabel="回和弦譜清單" />
        <Text style={styles.h1} numberOfLines={1}>
          {id ? '編輯和弦譜' : '新增和弦譜'}
        </Text>
        <View style={{ flex: 1 }} />
        {busy && <ActivityIndicator color={colors.amber} />}
        {savedNote && !dirty && <Text style={styles.saved}>已儲存</Text>}
        <Button label="儲存" onPress={() => void save(false)} disabled={busy} />
        <Button label="儲存並跟彈" primary accent={amber} onPress={() => void save(true)} disabled={busy} />
      </View>
      {error && <Text style={styles.error}>{error}</Text>}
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

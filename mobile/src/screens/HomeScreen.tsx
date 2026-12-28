import { useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { Midi } from '@tonejs/midi';
import { demoTitle } from '@arpeglow/midi-core/demoSong.messages';
import { MidiFileError, midiFileErrorText, readMidiFile } from '@arpeglow/midi-core/midiFile';
import { demoSong } from '../demoSong';
import type { Song } from '../engine';
import { useMessages } from '../i18n';
import { MidiPanel } from '../midi/MidiPanel';
import { Button } from '../ui/controls';
import { InstrumentPicker } from '../ui/InstrumentPicker';
import { LocalePicker } from '../ui/LocalePicker';
import { colors, ui } from '../ui/theme';
import { homeMessages } from './home.messages';

const stripExt = (name: string) => name.replace(/\.(mid|midi|kar)$/i, '');

const toError = (e: unknown) => (e instanceof Error ? e : new Error(String(e)));
/** 自己的檢查有翻譯；其他錯誤照系統的說法 */
const errorText = (e: Error) => (e instanceof MidiFileError ? midiFileErrorText(e.code) : e.message);

export function HomeScreen({ onOpen }: { onOpen: (song: Song) => void }) {
  const t = useMessages(homeMessages);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  async function pick() {
    setError(null);
    // '*/*': on Android a strict MIME filter often greys out .mid files; we validate by parsing
    const res = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    setBusy(true);
    try {
      const file = new File(asset.uri);
      const { parsed } = await readMidiFile({ size: asset.size ?? file.size ?? 0, arrayBuffer: () => file.arrayBuffer() });
      onOpen({ name: stripExt(asset.name), parsed });
    } catch (e) {
      setError(toError(e));
    } finally {
      setBusy(false);
    }
  }

  function demo() {
    setError(null);
    try {
      onOpen({ name: demoTitle(), parsed: demoSong(Midi) });
    } catch (e) {
      setError(toError(e));
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.brand}>
        <Image source={require('../../assets/splash-icon.png')} style={styles.logo} accessibilityIgnoresInvertColors />
        <View>
          <Text style={styles.title}>{t.brand}</Text>
          <Text style={ui.small}>{t.lead}</Text>
        </View>
      </View>
      <InstrumentPicker />
      <View style={styles.actions}>
        <Button label={t.openFile} onPress={() => void pick()} primary disabled={busy} />
        <Button label={t.playDemo} onPress={demo} disabled={busy} />
        {busy && <ActivityIndicator color={colors.accent} />}
      </View>
      {error && <Text style={styles.error}>{errorText(error)}</Text>}
      <MidiPanel />
      <LocalePicker />
      <Text style={[ui.small, styles.credit]}>{t.credit}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 24, gap: 20, maxWidth: 820, width: '100%', alignSelf: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  logo: { width: 64, height: 64 },
  title: { color: colors.text, fontSize: 28, fontWeight: '800' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' },
  error: { color: colors.red, fontSize: 15 },
  credit: { marginTop: 8 },
});

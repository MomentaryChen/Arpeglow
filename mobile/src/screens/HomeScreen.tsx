import { useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { Midi } from '@tonejs/midi';
import { readMidiFile } from '@arpeglow/midi-core/midiFile';
import { demoSong, DEMO_NAME } from '../demoSong';
import type { Song } from '../engine';
import { MidiPanel } from '../midi/MidiPanel';
import { Button } from '../ui/controls';
import { InstrumentPicker } from '../ui/InstrumentPicker';
import { colors, ui } from '../ui/theme';

const stripExt = (name: string) => name.replace(/\.(mid|midi|kar)$/i, '');

export function HomeScreen({ onOpen }: { onOpen: (song: Song) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      setError((e as Error)?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  function demo() {
    setError(null);
    try {
      onOpen({ name: DEMO_NAME, parsed: demoSong(Midi) });
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.brand}>
        <Image source={require('../../assets/splash-icon.png')} style={styles.logo} accessibilityIgnoresInvertColors />
        <View>
          <Text style={styles.title}>Arpeglow 琶光</Text>
          <Text style={ui.small}>打開 MIDI 檔，看著瀑布音符跟著彈</Text>
        </View>
      </View>
      <InstrumentPicker />
      <View style={styles.actions}>
        <Button label="打開 MIDI 檔…" onPress={() => void pick()} primary disabled={busy} />
        <Button label="試試示範曲（歡樂頌）" onPress={demo} disabled={busy} />
        {busy && <ActivityIndicator color={colors.accent} />}
      </View>
      {error && <Text style={styles.error}>{error}</Text>}
      <MidiPanel />
      <Text style={[ui.small, styles.credit]}>
        鋼琴音色：Salamander Grand Piano V3（Alexander Holm，CC BY 3.0）。Arpeglow（原 yt2MIDI）· FSL-1.1-ALv2
      </Text>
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

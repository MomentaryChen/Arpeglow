import { useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../ui/controls';
import { colors, ui } from '../ui/theme';
import { connectMidi, fakeMidiAccess, midiHub } from './hub';

export function useHub() {
  const hub = midiHub();
  return useSyncExternalStore(hub.subscribe, hub.getSnapshot);
}

/** MIDI connection: status, input device picker. compact = one line for the player screen. */
export function MidiPanel({ compact = false }: { compact?: boolean }) {
  const snap = useHub();
  const hub = midiHub();
  const input = snap.inputs.find((i) => i.id === snap.inputId);
  const isFake = fakeMidiAccess() !== null;

  if (compact) {
    return (
      <Text style={[ui.small, { color: input ? colors.green : colors.muted }]} numberOfLines={1}>
        {input ? `🎹 ${input.name}` : snap.status === 'ready' ? '🎹 未選擇裝置' : '🎹 未連接'}
      </Text>
    );
  }

  return (
    <View style={styles.box}>
      <Text style={styles.h}>連接鋼琴</Text>
      {snap.status !== 'ready' ? (
        <View style={ui.row}>
          <Button label={snap.status === 'requesting' ? '連接中…' : '連接 MIDI 裝置'} onPress={() => void connectMidi()} disabled={snap.status === 'requesting'} />
          {snap.error && <Text style={[ui.small, { color: colors.red, marginLeft: 12, flex: 1 }]}>{snap.error}</Text>}
        </View>
      ) : (
        <View style={styles.list}>
          {snap.inputs.length === 0 && <Text style={ui.small}>沒有找到 MIDI 輸入裝置</Text>}
          {snap.inputs.map((i) => (
            <Button key={i.id} label={`${i.id === snap.inputId ? '● ' : '○ '}${i.name}`} onPress={() => hub.selectInput(i.id === snap.inputId ? null : i.id)} style={styles.dev} />
          ))}
        </View>
      )}
      {isFake && (
        <Text style={[ui.small, styles.note]}>
          目前是模擬裝置（虛擬鋼琴），用來測試流程；原生 MIDI 模組（CoreMIDI / Android MIDI）完成後會換成真的琴。沒有琴也可以直接按螢幕上的鍵盤。
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: colors.panel, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 10 },
  h: { color: colors.text, fontSize: 17, fontWeight: '700' },
  list: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  dev: { alignItems: 'flex-start' },
  note: { lineHeight: 19 },
});

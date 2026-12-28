import { useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { InputLike } from '@arpeglow/midi-core/midiDevice';
import { useMessages } from '../i18n';
import { Button } from '../ui/controls';
import { colors, ui } from '../ui/theme';
import { FAKE_INPUT_ID } from './fakeAccess';
import { connectMidi, fakeMidiAccess, midiHub } from './hub';
import { midiMessages } from './messages';

export function useHub() {
  const hub = midiHub();
  return useSyncExternalStore(hub.subscribe, hub.getSnapshot);
}

/** MIDI connection: status, input device picker. compact = one line for the player screen. */
export function MidiPanel({ compact = false }: { compact?: boolean }) {
  const t = useMessages(midiMessages);
  const snap = useHub();
  const hub = midiHub();
  const input = snap.inputs.find((i) => i.id === snap.inputId);
  const isFake = fakeMidiAccess() !== null;
  const name = (i: Pick<InputLike, 'id' | 'name'>) => (i.id === FAKE_INPUT_ID ? t.fakePiano : i.name);

  if (compact) {
    return (
      <Text style={[ui.small, { color: input ? colors.green : colors.muted }]} numberOfLines={1}>
        {`🎹 ${input ? name(input) : snap.status === 'ready' ? t.noDevice : t.notConnected}`}
      </Text>
    );
  }

  return (
    <View style={styles.box}>
      <Text style={styles.h}>{t.title}</Text>
      {snap.status !== 'ready' ? (
        <View style={ui.row}>
          <Button label={snap.status === 'requesting' ? t.connecting : t.connect} onPress={() => void connectMidi()} disabled={snap.status === 'requesting'} />
          {snap.status === 'denied' && <Text style={[ui.small, { color: colors.red, marginLeft: 12, flex: 1 }]}>{t.connectFailed(snap.error ?? '')}</Text>}
        </View>
      ) : (
        <View style={styles.list}>
          {snap.inputs.length === 0 && <Text style={ui.small}>{t.noInputs}</Text>}
          {snap.inputs.map((i) => (
            <Button key={i.id} label={`${i.id === snap.inputId ? '● ' : '○ '}${name(i)}`} onPress={() => hub.selectInput(i.id === snap.inputId ? null : i.id)} style={styles.dev} />
          ))}
        </View>
      )}
      {isFake && (
        <Text style={[ui.small, styles.note]}>{t.fakeNote}</Text>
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

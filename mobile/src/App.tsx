import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import type { Song } from './engine';
import { connectMidi } from './midi/hub';
import { HomeScreen } from './screens/HomeScreen';
import { PlayerScreen } from './screens/PlayerScreen';
import { colors } from './ui/theme';

export default function App() {
  const [song, setSong] = useState<Song | null>(null);
  // connect to MIDI right away (the fake access today; the native module later asks no permission on iOS / Android)
  useEffect(() => void connectMidi(), []);
  return (
    <SafeAreaProvider>
      <StatusBar style="light" hidden={!!song} />
      <SafeAreaView style={styles.root} edges={song ? ['left', 'right'] : ['top', 'left', 'right', 'bottom']}>
        {song ? <PlayerScreen song={song} onBack={() => setSong(null)} /> : <HomeScreen onOpen={setSong} />}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
});

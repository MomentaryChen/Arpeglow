import { useEffect, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import type { PlaySource } from './chords/playSource';
import type { Song } from './engine';
import { chordInstrument, useInstrument } from './instrumentMode';
import { initAppLocale } from './i18n/native';
import { connectMidi } from './midi/hub';
import { ChordEditorScreen } from './screens/chords/ChordEditorScreen';
import { ChordHubScreen } from './screens/chords/ChordHubScreen';
import { ChordPlayScreen } from './screens/chords/ChordPlayScreen';
import { HomeScreen } from './screens/HomeScreen';
import { PlayerScreen } from './screens/PlayerScreen';
import { loadAppStorage } from './storage/appStorage';
import { colors } from './ui/theme';

/** 畫面：首頁跟著樂器換（鋼琴是 MIDI 首頁，吉他 / 烏克麗麗是和弦譜首頁） */
type Route =
  | { name: 'home' }
  | { name: 'player'; song: Song }
  | { name: 'chordEdit'; id: string | null }
  | { name: 'chordPlay'; source: PlaySource; listen: boolean };

export default function App() {
  const [ready, setReady] = useState(false);
  const [route, setRoute] = useState<Route>({ name: 'home' });
  const { profile } = useInstrument();
  const chord = chordInstrument(profile);
  // 設定檔（樂器、跟彈偏好、語言）讀好再顯示，首頁才不會先閃一下鋼琴或別的語言
  useEffect(() => {
    void loadAppStorage()
      .then(initAppLocale)
      .finally(() => setReady(true));
  }, []);
  // connect to MIDI right away (the fake access today; the native module later asks no permission on iOS / Android)
  useEffect(() => void connectMidi(), []);
  // Android 返回鍵：回首頁（和弦編輯頁自己處理，先問要不要存）
  useEffect(() => {
    if (route.name === 'home' || route.name === 'chordEdit') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setRoute({ name: 'home' });
      return true;
    });
    return () => sub.remove();
  }, [route.name]);

  const home = () => setRoute({ name: 'home' });
  const immersive = route.name === 'player';
  let screen: React.ReactNode;
  if (!ready) screen = <View style={styles.root} />;
  else if (route.name === 'player') screen = <PlayerScreen song={route.song} onBack={home} />;
  else if (route.name === 'chordEdit')
    screen = (
      <ChordEditorScreen
        id={route.id}
        instrument={chord ?? 'guitar'}
        onBack={home}
        onSaved={(r, play) => setRoute(play ? { name: 'chordPlay', source: { kind: 'sheet', id: r.id, title: r.title, text: r.text, instrument: r.instrument }, listen: false } : { name: 'chordEdit', id: r.id })}
      />
    );
  else if (route.name === 'chordPlay') screen = <ChordPlayScreen key={`${route.source.kind}:${route.source.id}`} source={route.source} initialListen={route.listen} onBack={home} />;
  else if (chord)
    screen = <ChordHubScreen instrument={chord} onPlay={(source, listen) => setRoute({ name: 'chordPlay', source, listen })} onEdit={(id) => setRoute({ name: 'chordEdit', id })} />;
  else screen = <HomeScreen onOpen={(song) => setRoute({ name: 'player', song })} />;

  return (
    <SafeAreaProvider>
      <StatusBar style="light" hidden={immersive} />
      <SafeAreaView style={styles.root} edges={immersive ? ['left', 'right'] : ['top', 'left', 'right', 'bottom']}>
        {screen}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
});

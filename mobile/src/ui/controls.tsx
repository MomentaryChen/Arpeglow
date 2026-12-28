import { useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent, type StyleProp, type ViewStyle } from 'react-native';
import { useMessages } from '../i18n';
import { uiMessages } from './messages';
import { colors, ui } from './theme';

export function Button({
  label,
  onPress,
  primary,
  disabled,
  style,
  accessibilityLabel,
  accent,
}: {
  label: ReactNode;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  /** 強調色（和弦模式傳琥珀色）；沒給就是預設的紫色 */
  accent?: { accent: string; onAccent: string };
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        ui.btn,
        primary && ui.btnPrimary,
        primary && accent && { backgroundColor: accent.accent, borderColor: accent.accent },
        { opacity: disabled ? 0.4 : pressed ? 0.7 : 1 },
        style,
      ]}
    >
      {typeof label === 'string' ? <Text style={[ui.btnText, primary && accent && { color: accent.onAccent }]}>{label}</Text> : label}
    </Pressable>
  );
}

/** A row of mutually exclusive options */
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
  accent,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label?: string;
  /** 選中的底色（和弦模式傳琥珀色的淡色） */
  accent?: { soft: string };
}) {
  return (
    <View style={styles.seg} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable key={String(o.id)} onPress={() => onChange(o.id)} accessibilityRole="radio" accessibilityState={{ selected: on }} style={[styles.segItem, on && styles.segOn, on && accent && { backgroundColor: accent.soft }]}>
            <Text style={[styles.segText, on && styles.segTextOn]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Seek bar: tap or drag anywhere on it */
export function SeekBar({ position, duration, onSeek }: { position: number; duration: number; onSeek: (sec: number) => void }) {
  const t = useMessages(uiMessages);
  const [w, setW] = useState(1);
  const [drag, setDrag] = useState<number | null>(null);
  const last = useRef(0);
  const frac = Math.max(0, Math.min(1, (drag ?? position) / Math.max(0.001, duration)));
  const at = (e: GestureResponderEvent) => Math.max(0, Math.min(1, e.nativeEvent.locationX / w)) * duration;
  const seek = (sec: number, force = false) => {
    setDrag(sec);
    const now = Date.now();
    // throttle while dragging; always seek on release
    if (force || now - last.current > 80) {
      last.current = now;
      onSeek(sec);
    }
  };
  return (
    <View
      style={styles.seek}
      onLayout={(e) => setW(Math.max(1, e.nativeEvent.layout.width))}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={(e) => seek(at(e))}
      onResponderMove={(e) => seek(at(e))}
      onResponderRelease={(e) => {
        seek(at(e), true);
        setDrag(null);
      }}
      onResponderTerminate={() => setDrag(null)}
      accessibilityRole="adjustable"
      accessibilityLabel={t.playbackPosition}
    >
      <View style={styles.track} pointerEvents="none">
        <View style={[styles.fill, { width: `${frac * 100}%` }]} />
      </View>
      <View style={[styles.thumb, { left: frac * w - 8 }]} pointerEvents="none" />
    </View>
  );
}

const styles = StyleSheet.create({
  seg: { flexDirection: 'row', backgroundColor: colors.panel2, borderRadius: 10, borderWidth: 1, borderColor: colors.border, padding: 2 },
  segItem: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  segOn: { backgroundColor: colors.accentSoft },
  segText: { color: colors.muted, fontSize: 14, fontWeight: '600' },
  segTextOn: { color: colors.text },
  seek: { flex: 1, height: 36, justifyContent: 'center', marginHorizontal: 8 },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.border, overflow: 'hidden' },
  fill: { height: 4, backgroundColor: colors.accent },
  thumb: { position: 'absolute', top: 10, width: 16, height: 16, borderRadius: 8, backgroundColor: colors.text },
});

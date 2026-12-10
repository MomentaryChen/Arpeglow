import { StyleSheet } from 'react-native';

export const colors = {
  bg: '#07080d',
  panel: '#11131d',
  panel2: '#181b28',
  border: '#262a3b',
  text: '#e8eaf2',
  muted: '#8a91a3',
  accent: '#7c5cff',
  accentSoft: '#2a2350',
  green: '#22c55e',
  red: '#ef4444',
  amber: '#f59e0b',
  /** 和弦模式（吉他、烏克麗麗）的強調色：琥珀色 */
  amberSoft: '#3d2a08',
};

/** 這個模式的強調色：鋼琴是紫色，和弦模式是琥珀色 */
export function accentFor(chordMode: boolean) {
  return chordMode ? { accent: colors.amber, soft: colors.amberSoft, onAccent: '#1a1206' } : { accent: colors.accent, soft: colors.accentSoft, onAccent: colors.text };
}

export const ui = StyleSheet.create({
  btn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: colors.panel2,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPrimary: { backgroundColor: colors.accent, borderColor: colors.accent },
  btnText: { color: colors.text, fontSize: 15, fontWeight: '600' },
  small: { color: colors.muted, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center' },
});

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
};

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

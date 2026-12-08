// Compile-time check (tsc -p packages/expo-midi) that MIDIAccess fits @arpeglow/midi-core's MidiHub.
// Not shipped or run; the package has no runtime dependency on midi-core.
import type { AccessLike, InputLike, OutputLike } from '@arpeglow/midi-core/midiDevice';
import type { MIDIAccess, MIDIInput, MIDIOutput } from '../src/access';

export const accessFits = (a: MIDIAccess): AccessLike => a;
export const inputFits = (p: MIDIInput): InputLike => p;
export const outputFits = (p: MIDIOutput): OutputLike => p;

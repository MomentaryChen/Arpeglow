/**
 * MIDI 1.0 byte-stream parsing, shared by the input path (Android hands us raw bytes, iOS hands us bytes
 * converted from UMP) and the output path (normalising what the app passes to send()).
 *
 * Only channel voice messages (0x80–0xEF) are emitted. The parser:
 * - expands running status (a data byte after a complete message reuses the last channel status);
 * - skips system real-time bytes (0xF8–0xFF) wherever they appear, even inside another message,
 *   without disturbing it;
 * - skips SysEx (0xF0 … 0xF7) entirely, including a SysEx split across several packets;
 * - consumes system common messages (0xF1–0xF6) and their data bytes without emitting them, and
 *   cancels running status on them, as the MIDI spec says;
 * - drops a message that is interrupted by another status byte, and orphan data bytes.
 *
 * State persists across push() calls, so a message split across packets is reassembled.
 */

/** Number of data bytes after a status byte, or -1 for SysEx start / undefined bytes. */
export function dataLength(status: number): number {
  if (status < 0x80) return -1;
  if (status < 0xf0) {
    const kind = status & 0xf0;
    return kind === 0xc0 || kind === 0xd0 ? 1 : 2;
  }
  switch (status) {
    case 0xf1: // MTC quarter frame
    case 0xf3: // song select
      return 1;
    case 0xf2: // song position
      return 2;
    case 0xf6: // tune request
    case 0xf4:
    case 0xf5:
    case 0xf7:
      return 0;
    default:
      return -1; // 0xF0 SysEx start; real-time bytes are handled before this is called
  }
}

export class MidiStreamParser {
  /** Running status (a channel voice status), 0 = none */
  private running = 0;
  /** The message being assembled; length 0 = none */
  private buf: number[] = [];
  /** Total length of the message in buf */
  private need = 0;
  private inSysex = false;

  reset(): void {
    this.running = 0;
    this.buf = [];
    this.need = 0;
    this.inSysex = false;
  }

  /** Feed bytes; emit is called once per complete channel voice message, in order. */
  push(bytes: ArrayLike<number>, emit: (msg: Uint8Array) => void): void {
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i] & 0xff;
      if (b >= 0xf8) continue; // real-time: clock, start/stop, active sensing, reset…
      if (b >= 0x80) {
        this.buf = [];
        if (b === 0xf0) {
          this.inSysex = true;
          this.running = 0;
          continue;
        }
        this.inSysex = false;
        if (b === 0xf7) continue; // end of SysEx
        if (b >= 0xf0) {
          // system common: consume, don't emit, cancel running status
          this.running = 0;
          const n = dataLength(b);
          if (n > 0) {
            this.buf = [b];
            this.need = n + 1;
          }
          continue;
        }
        this.running = b;
        this.buf = [b];
        this.need = dataLength(b) + 1;
        continue;
      }
      // data byte
      if (this.inSysex) continue;
      if (this.buf.length === 0) {
        if (!this.running) continue; // orphan
        this.buf = [this.running];
        this.need = dataLength(this.running) + 1;
      }
      this.buf.push(b);
      if (this.buf.length === this.need) {
        const msg = this.buf;
        this.buf = [];
        if (msg[0] < 0xf0) emit(Uint8Array.from(msg));
      }
    }
  }
}

/**
 * Split bytes passed to send() into complete channel voice messages, concatenated, with running
 * status expanded and real-time / SysEx / system common bytes removed. A trailing incomplete
 * message is dropped. The native side then only ever sees well-formed messages.
 */
export function normalizeOutgoing(data: ArrayLike<number>): number[] {
  const out: number[] = [];
  new MidiStreamParser().push(data, (m) => {
    for (let i = 0; i < m.length; i++) out.push(m[i]);
  });
  return out;
}

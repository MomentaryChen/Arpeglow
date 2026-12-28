export default {
  title: '全譜',
  play: '播放',
  pause: '暫停',
  bars: (n: number) => `${n} 小節`,
  zoomOut: '縮小樂譜',
  zoomIn: '放大樂譜',
  downloadMusicXml: '下載 MusicXML',
  downloadMidi: '下載 MIDI',
  print: '列印',
  close: '關閉全譜',
  /** meter 是拍號，例如 4/4 */
  tempoEstimated: (bpm: number, meter: string) => `速度和拍號（♩ = ${bpm}、${meter}）是從音符自動估計的；不對的話可以改成曲子實際的速度。`,
  tempoAssumed: (bpm: number, meter: string) => `這份音樂沒有拍子資訊，先假設 ${meter} 拍、♩ = ${bpm}。調成曲子實際的速度，小節才會對得準。`,
  busy: '排版中…',
  failed: '這首曲子排版失敗了',
};

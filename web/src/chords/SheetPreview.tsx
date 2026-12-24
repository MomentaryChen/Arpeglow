import type { Segment, SheetLine } from '@arpeglow/midi-core/chordSheet';
import { lineViews, summarize } from '@arpeglow/midi-core/sheetText';

/**
 * 和弦譜即時預覽：和弦在歌詞上方、小節行畫成格子、看不懂的和弦標出來。
 * listInvalid = false：編輯頁由「檢查」列出看不懂的和弦，這裡就不再列一次
 */
export function SheetPreview({ text, label, listInvalid = true }: { text: string; label?: string; listInvalid?: boolean }) {
  const { meta, chords, invalid } = summarize(text);
  const views = lineViews(text);
  const info = [
    meta.title && { k: '歌名', v: meta.title },
    meta.artist && { k: '演出', v: meta.artist },
    meta.key && { k: '調', v: meta.key },
    meta.capo !== undefined && { k: '移調夾', v: String(meta.capo) },
    meta.tempo !== undefined && { k: '速度', v: `${meta.tempo} BPM` },
    meta.time && { k: '拍號', v: `${meta.time.num}/${meta.time.den}` },
    meta.beatsPerChord !== undefined && { k: '每個和弦', v: `${meta.beatsPerChord} 拍` },
  ].filter(Boolean) as { k: string; v: string }[];
  const empty = !text.trim();

  return (
    <div className="sheet-preview" data-testid="sheet-preview">
      {label && <p className="pv-label">{label}</p>}
      {info.length > 0 && (
        <dl className="pv-meta">
          {info.map((i) => (
            <div key={i.k}>
              <dt>{i.k}</dt>
              <dd>{i.v}</dd>
            </div>
          ))}
        </dl>
      )}

      {empty ? (
        <p className="pv-empty">在左邊輸入或貼上和弦譜，這裡會即時顯示和弦排在歌詞上方的樣子。</p>
      ) : (
        <div className="pv-body">
          {views.map((v) => (v.line ? <PreviewLine key={v.lineNo} line={v.line} /> : null))}
        </div>
      )}

      {listInvalid && invalid.length > 0 && (
        <div className="pv-invalid" role="alert" data-testid="invalid-chords">
          <strong>有 {invalid.length} 個看不懂的和弦</strong>
          <ul>
            {invalid.map((x, i) => (
              <li key={i}>
                第 {x.lineNo} 行的「{x.chord}」
              </li>
            ))}
          </ul>
          <p>檢查拼法，例如 Am、G7、C/E、F#m；不是和弦的話拿掉方括號。看不懂的和弦跟彈時會跳過。</p>
        </div>
      )}

      {!empty && (
        <div className="pv-summary" data-testid="chord-summary">
          <strong>{chords.length ? `用到 ${chords.length} 個和弦` : '還沒有看得懂的和弦'}</strong>
          {chords.length > 0 && (
            <ul className="chord-chips">
              {chords.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function ChordMark({ s }: { s: Segment }) {
  if (s.chord === undefined) return null;
  return s.invalid ? (
    <span className="pv-chord invalid" title="看不懂的和弦" data-invalid="true">
      {s.chord}
      <span className="sr-only">（看不懂的和弦）</span>
    </span>
  ) : (
    <span className="pv-chord">
      {s.chord}
      {s.beats !== undefined && <small> {s.beats} 拍</small>}
    </span>
  );
}

function PreviewLine({ line }: { line: SheetLine }) {
  switch (line.kind) {
    case 'blank':
      return <div className="pv-blank" />;
    case 'section':
      return <div className="pv-section">{line.label}</div>;
    case 'sectionEnd':
      return null;
    case 'comment':
      return <div className="pv-comment">{line.text}</div>;
    case 'directive':
      return <div className="pv-directive">{line.raw}</div>;
    case 'beats':
      return <div className="pv-beats">以下每個和弦 {line.beats} 拍</div>;
    case 'lyrics': {
      const hasChord = line.segments.some((s) => s.chord !== undefined);
      if (!hasChord) return <div className="pv-lyrics plain">{line.segments.map((s) => s.text).join('')}</div>;
      return (
        <div className="pv-lyrics">
          {line.segments.map((s, i) => (
            <span className="pv-seg" key={i}>
              <span className="pv-chord-row">{s.chord !== undefined ? <ChordMark s={s} /> : ' '}</span>
              <span className="pv-text">{s.text || ' '}</span>
            </span>
          ))}
        </div>
      );
    }
    case 'bars': {
      const bars: Segment[][] = [];
      for (const s of line.segments) {
        const b = s.bar ?? 0;
        while (bars.length <= b) bars.push([]);
        bars[b].push(s);
      }
      return (
        <div className="pv-bars">
          {bars.map((segs, i) => {
            const chords = segs.filter((s) => s.chord !== undefined);
            return (
              <span className="pv-bar" key={i}>
                {chords.length ? (
                  chords.map((s, j) => <ChordMark key={j} s={s} />)
                ) : (
                  <span className="pv-hold" aria-label="延續前一個和弦">
                    ─
                  </span>
                )}
              </span>
            );
          })}
        </div>
      );
    }
  }
}

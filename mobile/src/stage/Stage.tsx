/**
 * The stage: waterfall + keyboard in one Skia canvas, and a touch layer over the keyboard.
 *
 * Rendering: a requestAnimationFrame loop on the JS thread asks the engine for the position
 * (audio clock or practice clock), records the frame into an SkPicture and hands it to the canvas
 * through a Reanimated shared value — no React render per frame. Frames are skipped when nothing
 * changed (paused, no effects running). The work per frame is bounded by the notes on screen
 * (binary search in noteWindow.ts), not by the song length.
 *
 * Touch: one View over the keyboard handles all fingers (onTouch* events carry every touch with its
 * identifier); TouchTracker turns them into key presses / releases (chords and glissando).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { Canvas, matchFont, Picture, Skia, type SkPicture } from '@shopify/react-native-skia';
import { useSharedValue } from 'react-native-reanimated';
import type { Engine } from '../engine';
import { useMessages } from '../i18n';
import { activePitches, pitchAt, type KeyRange } from '../keyboard/layout';
import { TouchTracker } from '../keyboard/touchTracker';
import { visibleNotes, visibleRange } from '../waterfall/noteWindow';
import { drawStage, fxBusy, makePaints, newFx } from './drawStage';
import { stageMessages } from './messages';

interface Props {
  engine: Engine;
  range: KeyRange;
  /** seconds of music visible above the keys: bigger = notes fall slower and look shorter */
  secondsVisible?: number;
}

const emptyPicture = (): SkPicture => {
  const rec = Skia.PictureRecorder();
  rec.beginRecording(Skia.XYWHRect(0, 0, 1, 1));
  return rec.finishRecordingAsPicture();
};

export function keyboardHeightFor(height: number) {
  return Math.round(Math.max(90, Math.min(200, height * 0.3)));
}

export function Stage({ engine, range, secondsVisible = 3 }: Props) {
  const t = useMessages(stageMessages);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [initial] = useState(emptyPicture);
  const picture = useSharedValue<SkPicture>(initial);
  const kh = keyboardHeightFor(size.h);
  const fallH = Math.max(0, size.h - kh);
  const pxPerSec = Math.max(40, fallH / secondsVisible);

  const paints = useMemo(() => {
    let font = null;
    try {
      font = matchFont({ fontFamily: Platform.select({ ios: 'Helvetica', default: 'sans-serif' }), fontSize: 10 });
    } catch {
      /* no text labels */
    }
    return makePaints(font);
  }, []);

  const reduceMotion = useRef(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => (reduceMotion.current = v));
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => (reduceMotion.current = v));
    return () => sub.remove();
  }, []);

  // everything the frame loop reads, always the latest
  const latest = useRef({ engine, range, pxPerSec, w: size.w, fallH, kh });
  latest.current = { engine, range, pxPerSec, w: size.w, fallH, kh };

  useEffect(() => {
    const fx = newFx();
    fx.prevPos = engine.position;
    let raf = 0;
    let lastT = 0;
    let lastKey = '';
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const s = latest.current;
      const e = s.engine;
      const position = e.frame(now);
      if (s.w <= 0 || s.fallH <= 0) return;
      const live = e.liveKeys;
      const snap = e.getSnapshot();
      const waiting = e.waiting;
      // skip the frame when nothing visible changed
      const key = `${position}|${snap.practiceVersion}|${[...live].join(',')}|${s.w}|${s.fallH}|${s.range.first}-${s.range.last}|${s.pxPerSec}`;
      if (key === lastKey && !fxBusy(fx) && !(waiting && !reduceMotion.current)) {
        lastT = now;
        return;
      }
      lastKey = key;
      const dt = lastT ? Math.min(0.05, Math.max(0, (now - lastT) / 1000)) : 0;
      lastT = now;
      const top = position + s.fallH / s.pxPerSec;
      const { from } = visibleRange(e.index, position, top);
      const rec = Skia.PictureRecorder();
      const cv = rec.beginRecording(Skia.XYWHRect(0, 0, s.w, s.fallH + s.kh));
      drawStage(
        cv,
        {
          width: s.w,
          fallHeight: s.fallH,
          keyboardHeight: s.kh,
          range: s.range,
          notes: visibleNotes(e.index, position, top),
          left: e.index.left,
          position,
          pxPerSec: s.pxPerSec,
          active: activePitches(e.index.notes, position, from),
          live,
          practice: e.currentPractice,
          waiting,
          dt,
          now,
          reduceMotion: reduceMotion.current,
        },
        fx,
        paints,
      );
      picture.value = rec.finishRecordingAsPicture();
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [engine, paints, picture]);

  // ---------- touch ----------
  const tracker = useMemo(() => new TouchTracker({ press: (p) => engine.pressScreenKey(p), release: (p) => engine.releaseScreenKey(p) }), [engine]);
  useEffect(() => () => tracker.releaseAll(), [tracker]);

  const at = (t: { locationX: number; locationY: number }) => {
    const s = latest.current;
    return pitchAt(t.locationX, t.locationY, s.range, s.w, s.kh);
  };
  const onTouch = (kind: 'down' | 'move' | 'up') => (ev: GestureResponderEvent) => {
    const { changedTouches, touches } = ev.nativeEvent;
    for (const t of changedTouches) {
      if (kind === 'up') tracker.up(t.identifier);
      else tracker.move(t.identifier, at(t));
    }
    if (kind === 'up') tracker.sync(touches.map((t) => t.identifier));
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize({ w: Math.round(width), h: Math.round(height) });
  };

  return (
    <View style={styles.box} onLayout={onLayout}>
      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
        <Picture picture={picture} />
      </Canvas>
      {size.w > 0 && (
        <View
          style={[styles.keys, { top: fallH, height: kh }]}
          onTouchStart={onTouch('down')}
          onTouchMove={onTouch('move')}
          onTouchEnd={onTouch('up')}
          onTouchCancel={onTouch('up')}
          accessibilityLabel={t.keyboard}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, backgroundColor: '#07080d', overflow: 'hidden' },
  keys: { position: 'absolute', left: 0, right: 0 },
});

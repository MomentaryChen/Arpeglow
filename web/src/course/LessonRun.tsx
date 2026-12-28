import { useContext, useEffect, useMemo, useState } from 'react';
import { lessonAfter, lessonNumber, type Lesson } from '@arpeglow/midi-core/course';
import { judgeChordRun, judgeNotesRun, LESSON_PASS, type LessonOutcome } from '@arpeglow/midi-core/courseProgress';
import { RhythmPractice } from '@arpeglow/midi-core/rhythm';
import { Icon } from '../components/Icon';
import { rich, useMessages } from '../i18n';
import { Link } from '../router';
import type { PracticeState } from '../transcribe/PracticePanel';
import { LessonContext, type CurrentLesson } from './LessonContext';
import { lessonHref, recordLesson } from './lessonLinks';
import { lessonRunMessages, type LessonRunText } from './lessonRun.messages';
import './course.css';

const strong = (text: string) => <strong>{text}</strong>;

/** 沒完成：差在哪裡、怎樣才算 */
function missText(t: LessonRunText, o: LessonOutcome, lesson: Lesson): string {
  switch (o.miss) {
    case 'trial':
    case 'hand':
    case 'partial':
      return t.missed[o.miss];
    case 'unjudged':
      return lesson.kind === 'chords' ? t.missed.unheardStrums : t.missed.unheardNotes;
    default:
      // 無條件捨去：79.6% 不要寫成「這次 80%，要 80%」
      return t.scoreShort(o.mode, Math.floor((o.score ?? 0) * 100 + 1e-9), Math.round(LESSON_PASS[o.mode] * 100));
  }
}

/** 一課練完的結果：完成了（記在這台裝置）＋下一課，或還差什麼 */
export function LessonResult({ lesson, outcome, open }: CurrentLesson & { outcome: LessonOutcome }) {
  const t = useMessages(lessonRunMessages);
  const [saved, setSaved] = useState(true);
  useEffect(() => {
    if (outcome.passed) setSaved(recordLesson(lesson.id, outcome));
    // 重複記同一輪沒關係：分數沒有更高就不寫
  }, [lesson.id, outcome]);
  const next = lessonAfter(lesson);
  return (
    <div className="course-result" data-testid="lesson-result" data-passed={outcome.passed} data-miss={outcome.miss ?? undefined}>
      <p>
        {outcome.passed ? (
          <>
            <Icon name="check" size={18} /> {rich(t.passed(lessonNumber(lesson), saved, strong))}
          </>
        ) : (
          rich(t.notYet(lessonNumber(lesson), missText(t, outcome, lesson), strong))
        )}
      </p>
      {outcome.passed &&
        (next ? (
          <Link
            to={lessonHref(next)}
            className="course-next-link"
            onClick={(e) => {
              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && open?.(next)) e.preventDefault();
            }}
          >
            {t.next(next.title)}
          </Link>
        ) : (
          <p>{t.courseDone}</p>
        ))}
    </div>
  );
}

/** 和弦跟彈（/chords/play）：從一輪的判定算出這一課的結果 */
export function ChordLessonResult({ lesson, run }: { lesson: Lesson; run: Parameters<typeof judgeChordRun>[0] }) {
  const outcome = useMemo(() => judgeChordRun(run), [run]);
  return <LessonResult lesson={lesson} outcome={outcome} />;
}

/** 練完的成績上面多一塊：這一輪算不算完成這一課。不是課程的曲子不顯示 */
export function LessonRun({ practice }: { practice: PracticeState }) {
  const current = useContext(LessonContext);
  const p = practice.practice;
  if (!current || current.lesson.kind === 'chords' || !p) return null;
  const { lesson } = current;
  const trial = practice.trial;
  const allHands = lesson.kind !== 'piano' || practice.hand === 'both' || (practice.hand === 'right' ? !lesson.left : !lesson.right);
  let outcome: LessonOutcome;
  if (p instanceof RhythmPractice) {
    const s = p.rhythmStats();
    outcome = judgeNotesRun({ mode: 'rhythm', startStep: s.startStep, steps: s.judged, totalSteps: s.totalSteps, score: s.onTimeRate, trial, allHands });
  } else {
    const s = p.stats(performance.now());
    outcome = judgeNotesRun({ mode: 'wait', startStep: s.startStep, steps: s.steps, totalSteps: s.totalSteps, score: s.accuracy, trial, allHands });
  }
  return <LessonResult key={practice.sessionId} lesson={lesson} open={current.open} outcome={outcome} />;
}

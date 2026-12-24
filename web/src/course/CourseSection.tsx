import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { courseFor, lessonNumber, type CourseInstrument, type Lesson, type NotesLesson } from '@arpeglow/midi-core/course';
import { nextLesson, type CourseProgress } from '@arpeglow/midi-core/courseProgress';
import { strumPattern, strumArrows } from '@arpeglow/midi-core/playAlong';
import { parseChordSheet } from '@arpeglow/midi-core/chordSheet';
import { Icon } from '../components/Icon';
import { Link } from '../router';
import { lessonHref, readProgress } from './lessonLinks';
import './course.css';

interface Props {
  instrument: CourseInstrument;
  /** 在同一頁直接打開（鋼琴曲庫）；沒給就照連結過去 */
  onOpen?: (l: Lesson) => void;
}

const LEAD: Record<CourseInstrument, string> = {
  piano: '還沒有譜就從這裡開始：先右手、再左手，最後兩手一起。',
  guitar: '刷和弦和彈旋律各走一條，可以同時進行。',
  ukulele: '兩個和弦就能唱一首，每一課多學一點。會唱了再彈旋律。',
};

/** #course 連過來（首頁）：捲到這一段 */
export const COURSE_ANCHOR = 'course';

/**
 * 「入門課程」：照順序列出每一課、哪些完成了、接下來練哪一課。後面的課不鎖。
 * 依樂器排版：鋼琴照手（右手／左手／兩手）排成一張目錄；吉他和弦、TAB 兩欄一樣重，各有自己的下一課；
 * 烏克麗麗是歌單，和弦寫大，TAB 旋律放在後面。
 */
export function CourseSection({ instrument, onOpen }: Props) {
  const [done] = useState(readProgress);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (location.hash === `#${COURSE_ANCHOR}`) ref.current?.scrollIntoView();
  }, []);
  const lessons = courseFor(instrument);
  const count = lessons.filter((l) => done[l.id]).length;
  const chords = lessons.filter((l) => l.kind === 'chords');
  const melodies = lessons.filter((l) => l.kind === 'tab');
  const list = (items: readonly Lesson[], next: Lesson | undefined, label: string) => <LessonList items={items} done={done} next={next} label={label} onOpen={onOpen} />;
  const next = nextLesson(lessons, done);
  return (
    <section className="course" id={COURSE_ANCHOR} ref={ref} data-course={instrument} aria-labelledby="course-title" data-testid="course">
      <div className="course-head">
        <h2 id="course-title">入門課程</h2>
        <span className="course-count" data-testid="course-count">
          {count === lessons.length ? `${count} 課全部完成` : `完成 ${count}／${lessons.length} 課`}
        </span>
        <p>{LEAD[instrument]}</p>
      </div>
      {instrument === 'piano' && list(lessons, next, '鋼琴入門課程')}
      {instrument === 'guitar' && (
        <div className="course-tracks">
          <div>
            <h3>刷和弦</h3>
            {list(chords, nextLesson(chords, done), '刷和弦的課')}
          </div>
          <div>
            <h3>TAB 旋律</h3>
            {list(melodies, nextLesson(melodies, done), 'TAB 旋律的課')}
          </div>
        </div>
      )}
      {instrument === 'ukulele' && (
        <>
          {list(chords, chords.find((l) => l === next), '彈唱的課')}
          <h3>再來彈旋律</h3>
          {list(melodies, melodies.find((l) => l === next), 'TAB 旋律的課')}
        </>
      )}
      <details className="course-about">
        <summary>曲子從哪裡來、怎樣算完成</summary>
        <p>
          從頭到尾彈完一次就算完成一課：等待模式正確率 80%、節奏模式準時率 70%
          {instrument === 'piano' ? '以上，兩手的曲子要兩手一起彈；螢幕鍵盤和電腦鍵盤是試玩，不算。' : '以上；和弦跟彈要開麥克風，換和弦六成準時。麥克風只聽得出刷弦的時間，聽不出和弦按得對不對。'}
          放慢速度也算。進度只記在這台裝置。
        </p>
        <p>都是公有領域的曲子，由本站編寫：</p>
        <ul>
          {lessons.map((l) => (
            <li key={l.id}>
              {l.title}：{l.source}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

const handOf = (l: NotesLesson) => (l.right && l.left ? '兩手' : l.right ? '右手' : '左手');

/** 標題旁邊看得出難度的東西：鋼琴寫哪隻手，和弦課寫和弦 */
function Tag({ lesson }: { lesson: Lesson }) {
  if (lesson.kind !== 'chords') return lesson.kind === 'piano' ? <span className="course-tag">{handOf(lesson)}</span> : null;
  const { num, den } = parseChordSheet(lesson.sheet).meta.time ?? { num: 4, den: 4 };
  return (
    <span className="course-tag">
      {lesson.chords.join(' ')} <small>{strumArrows(strumPattern(lesson.strum, num, den))}</small>
    </span>
  );
}

function LessonList({ items, done, next, label, onOpen }: { items: readonly Lesson[]; done: CourseProgress; next: Lesson | undefined; label: string; onOpen?: (l: Lesson) => void }) {
  const click = (l: Lesson) => (e: MouseEvent) => {
    if (!onOpen || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    onOpen(l);
  };
  return (
    <ol className="course-list" aria-label={label}>
      {items.map((l) => {
        const state = done[l.id] ? 'done' : l === next ? 'next' : undefined;
        return (
          <li key={l.id} data-state={state} data-lesson={l.id}>
            <Link to={lessonHref(l)} onClick={click(l)}>
              <span className="course-no">{state === 'done' ? <Icon name="check" size={18} /> : lessonNumber(l)}</span>
              <span className="course-body">
                <strong>{l.title}</strong>
                <Tag lesson={l} />
                <span className="course-teaches">{l.teaches}</span>
              </span>
              {state && <span className="course-state">{state === 'done' ? '完成' : '接著練'}</span>}
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

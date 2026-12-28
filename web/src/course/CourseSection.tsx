import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { courseFor, lessonNumber, type ChordLesson, type CourseInstrument, type Lesson, type NotesLesson } from '@arpeglow/midi-core/course';
import { nextLesson, type CourseProgress } from '@arpeglow/midi-core/courseProgress';
import { Icon } from '../components/Icon';
import { Link } from '../router';
import { useMessages } from '../i18n';
import { courseSectionMessages } from './courseSection.messages';
import { lessonHref, readProgress } from './lessonLinks';
import './course.css';

interface Props {
  instrument: CourseInstrument;
  /** 在同一頁直接打開（鋼琴曲庫）；沒給就照連結過去 */
  onOpen?: (l: Lesson) => void;
  /** 和弦課的刷法怎麼寫（ChordCourseSection 給） */
  strum?: (l: ChordLesson) => string;
}

/** #course 連過來（首頁）：捲到這一段 */
export const COURSE_ANCHOR = 'course';

/**
 * 「入門課程」：照順序列出每一課、哪些完成了、接下來練哪一課。後面的課不鎖。
 * 依樂器排版：鋼琴照手（右手／左手／兩手）排成一張目錄；吉他和弦、TAB 兩欄一樣重，各有自己的下一課；
 * 烏克麗麗是歌單，和弦寫大，TAB 旋律放在後面。
 */
export function CourseSection({ instrument, onOpen, strum }: Props) {
  const t = useMessages(courseSectionMessages);
  const [done] = useState(readProgress);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (location.hash === `#${COURSE_ANCHOR}`) ref.current?.scrollIntoView();
  }, []);
  const lessons = courseFor(instrument);
  const count = lessons.filter((l) => done[l.id]).length;
  const chords = lessons.filter((l) => l.kind === 'chords');
  const melodies = lessons.filter((l) => l.kind === 'tab');
  const list = (items: readonly Lesson[], next: Lesson | undefined, label: string) => <LessonList items={items} done={done} next={next} label={label} onOpen={onOpen} strum={strum} />;
  const next = nextLesson(lessons, done);
  return (
    <section className="course" id={COURSE_ANCHOR} ref={ref} data-course={instrument} aria-labelledby="course-title" data-testid="course">
      <div className="course-head">
        <h2 id="course-title">{t.title}</h2>
        <span className="course-count" data-testid="course-count">
          {t.count(count, lessons.length)}
        </span>
        <p>{t.lead[instrument]}</p>
      </div>
      {instrument === 'piano' && list(lessons, next, t.lists.piano)}
      {instrument === 'guitar' && (
        <div className="course-tracks">
          <div>
            <h3>{t.strumming}</h3>
            {list(chords, nextLesson(chords, done), t.lists.strumming)}
          </div>
          <div>
            <h3>{t.melodies}</h3>
            {list(melodies, nextLesson(melodies, done), t.lists.melodies)}
          </div>
        </div>
      )}
      {instrument === 'ukulele' && (
        <>
          {list(chords, chords.find((l) => l === next), t.lists.singing)}
          <h3>{t.melodiesNext}</h3>
          {list(melodies, melodies.find((l) => l === next), t.lists.melodies)}
        </>
      )}
      <details className="course-about">
        <summary>{t.aboutTitle}</summary>
        <p>{t.rules(instrument === 'piano')}</p>
        <p>{t.sources}</p>
        <ul>
          {lessons.map((l) => (
            <li key={l.id}>{t.sourceOf(l.title, l.source)}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}

const handOf = (l: NotesLesson) => (l.right && l.left ? 'both' : l.right ? 'right' : 'left');

/** 標題旁邊看得出難度的東西：鋼琴寫哪隻手，和弦課寫和弦 */
function Tag({ lesson, strum }: { lesson: Lesson; strum: Props['strum'] }) {
  const t = useMessages(courseSectionMessages);
  if (lesson.kind !== 'chords') return lesson.kind === 'piano' ? <span className="course-tag">{t.hands[handOf(lesson)]}</span> : null;
  return (
    <span className="course-tag">
      {lesson.chords.join(' ')} {strum && <small>{strum(lesson)}</small>}
    </span>
  );
}

function LessonList({ items, done, next, label, onOpen, strum }: { items: readonly Lesson[]; done: CourseProgress; next: Lesson | undefined; label: string; onOpen?: (l: Lesson) => void; strum: Props['strum'] }) {
  const t = useMessages(courseSectionMessages);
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
                <Tag lesson={l} strum={strum} />
                <span className="course-teaches">{l.teaches}</span>
              </span>
              {state && <span className="course-state">{t.state[state]}</span>}
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

import type { ReactNode } from 'react';
import { OpenCard, SongTitle, type ShelfCard, type ShelfInstrument } from './cardParts';
import { useMessages } from '../../i18n';
import { songShelfMessages } from './messages';
import './songShelf.css';

/** 還沒有曲子：不擺兩條空的，直接給示範曲和第一課 */
export function EmptyShelf({ instrument, demo, demoText, lesson, lessonText, actions, children }: {
  instrument: ShelfInstrument;
  /** 還在準備是 null */
  demo: ShelfCard | null;
  demoText: string;
  lesson?: ShelfCard;
  lessonText?: string;
  actions: ReactNode;
  children?: ReactNode;
}) {
  const T = useMessages(songShelfMessages);
  return (
    <section className="shelf shelf-empty" data-inst={instrument} aria-labelledby="shelf-empty-title">
      <div className="shelf-head">
        <h2 id="shelf-empty-title">{T.emptyTitle}</h2>
        {actions}
      </div>
      <ul>
        {demo && (
          <li>
            <OpenCard card={demo} carry tabIndex={0} testId="continue-song" label={T.cardLabel(demo.title, [T.emptyDemo, T.emptyDemoGo[instrument]])}>
              <span className="shelf-title-lead">{T.emptyDemo}</span>
              <SongTitle card={demo} max={116} min={30} />
              <span className="shelf-foot">
                <span className="shelf-first-text">{demoText}</span>
                <span className="shelf-go">{T.emptyDemoGo[instrument]}</span>
              </span>
            </OpenCard>
          </li>
        )}
        {lesson && (
          <li>
            <OpenCard card={lesson} carry tabIndex={0} label={T.cardLabel(lesson.title, [T.lesson(1), T.emptyLessonGo])}>
              <SongTitle card={lesson} max={64} min={28} />
              <span className="shelf-foot">
                <span className="shelf-first-text">{lessonText}</span>
                <span className="shelf-go quiet">{T.emptyLessonGo}</span>
              </span>
            </OpenCard>
          </li>
        )}
      </ul>
      {children}
    </section>
  );
}

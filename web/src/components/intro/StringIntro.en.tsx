import type { ReactNode } from 'react';
import type { InstrumentProfile } from '@arpeglow/midi-core/instrumentProfiles';
import { instrumentName } from '@arpeglow/midi-core/music/messages';
import { Link } from '../../router';
import { useCloudSynced } from '../../sync/status';
import { Icon } from '../Icon';
import { AiNote, AiPrivacy, OpenSourceSection } from './Common.en';
import { ChordRow, ChordStage, EasyPair, RenderedSheet, ResultStage, SAMPLE_WEAK, TabStage } from './StringStages';
import { Faq, Sample, Steps, Toc, type TocItem } from './shared';

/** 和弦譜範例（語法見 @arpeglow/midi-core/chordSheet）。英文歌詞是 1806 年的詩，公有領域 */
const SHEET_EXAMPLE = `{title: Twinkle, Twinkle, Little Star}
{key: C}
{capo: 0}
{tempo: 90}

[C]Twinkle, twinkle, [F]little [C]star,
[F]How I [C]wonder [G]what you [C]are

| C | F C | G | C |`;

const GUITAR_TOC: TocItem[] = [
  ['start', 'Getting started'],
  ['tab', 'Practising TAB'],
  ['features', 'All features'],
  ['chord-sheet', 'Writing chord sheets'],
  ['privacy', 'Privacy and safety'],
  ['faq', 'Questions'],
  ['piano', 'Play piano?'],
  ['open-source', 'Source available'],
];
const UKULELE_TOC: TocItem[] = [
  ['start', 'Getting started'],
  ['chord-sheet', 'Writing chord sheets'],
  ['features', 'All features'],
  ['tab', 'Playing melodies'],
  ['privacy', 'Privacy and safety'],
  ['faq', 'Questions'],
  ['piano', 'Play piano?'],
  ['open-source', 'Source available'],
];

/**
 * 和弦模式（吉他、烏克麗麗）的介紹（英文）。譯自 StringIntro.zh-TW.tsx，段落與 id 要一樣。
 * 除了「Play piano?」與「Source available」兩段，都不提 MIDI。
 */
export function StringIntro({ name, profile }: { name: string; profile: InstrumentProfile }) {
  const ukulele = profile.id === 'ukulele';
  const label = instrumentName(profile.id).toLowerCase();
  const common = (
    <>
      <PrivacySection />
      <ChordFaq label={label} ukulele={ukulele} />
      <section id="piano" className="in-sheet">
        <h2>Play piano?</h2>
        <p>
          Switch the instrument to piano at the top: an enlarged staff stops and waits for you to play, and you can find MIDI with yt2MIDI. To arrange a MIDI file into a version
          you can play on {label}, stay here and open the file in “TAB fingerstyle”.
        </p>
      </section>
      <OpenSourceSection name={name} />
    </>
  );
  return ukulele ? <UkuleleIntro name={name} common={common} /> : <GuitarIntro name={name} common={common} />;
}

function GuitarIntro({ name, common }: { name: string; common: ReactNode }) {
  return (
    <>
      <header className="in-open in-open-guitar" data-testid="intro-open">
        <div className="in-guitar-head">
          <h1>
            <small>Meet {name}</small> <span>Grab your guitar and strum</span>
          </h1>
          <p className="in-lead">
            The next chord is already waiting beside the current one. To play a melody, watch the big TAB numbers slide to the line. Free, with no sign-up.
          </p>
        </div>
        <div className="in-guitar-pair">
          <figure className="paper">
            <ChordStage kind="guitar" />
            <figcaption>
              <strong>Chord play-along</strong>
              <span>The current chord is largest; the next is on pale blue.</span>
              <Link to="/chords/play?demo=twinkle">Play “Twinkle, Twinkle”</Link>
            </figcaption>
          </figure>
          <figure className="paper">
            <TabStage kind="guitar" />
            <figcaption>
              <strong>TAB fingerstyle</strong>
              <span>The number is the fret; the small circle is the finger.</span>
              <Link to="/tab?demo=1" aria-label="TAB fingerstyle: play “Ode to Joy”">
                Play “Ode to Joy”
              </Link>
            </figcaption>
          </figure>
        </div>
        <div className="desk-bar">
          <div className="desk desk-bar-inner">
            <Link to="/chords" className="btn primary">
              <Icon name="play" /> Start practising
            </Link>
            <Link to="/chords/find" className="btn">
              Find sheets
            </Link>
            <Link to="/tuner" className="btn">
              Tuner
            </Link>
          </div>
        </div>
      </header>
      <div className="in-body">
        <Toc items={GUITAR_TOC} />
        <section id="start" className="in-sheet in-split">
          <div>
            <h2>Getting started</h2>
            <Steps
              items={[
                [
                  'Pick one under “Practice”',
                  <>
                    <Link to="/chords">Practice</Link> gives “Chord play-along” and “TAB fingerstyle” equal room. Start with the demo song, “Twinkle, Twinkle, Little Star”, which
                    uses only C, F and G. Songs you have practised appear under “Recent practice”, one click away.
                  </>,
                ],
                [
                  'Let the site hear your guitar',
                  <>
                    The first time, you see “Get ready”: choose acoustic or electric, press “Turn on microphone” and pluck open string 6 to see whether it can be heard and is in
                    tune. The microphone cannot hear an unplugged electric guitar, so connect an amp or an audio interface.
                  </>,
                ],
                [
                  'Strum along',
                  <>
                    With the microphone on, every chord change is judged as on time, early, late or missed. No microphone, or prefer it off? Choose “Watch only” and play along just
                    the same.
                  </>,
                ],
                [
                  'Practise what is circled in red',
                  <>
                    Press “Practise only {SAMPLE_WEAK.from}→{SAMPLE_WEAK.to}” to work on that one change, or choose “Practise again” or “Practise slower”.
                  </>,
                ],
              ]}
            />
          </div>
          <ResultFigure kind="guitar" />
        </section>

        <TabSection kind="guitar" />

        <section id="features" className="in-sheet">
          <h2>All features</h2>
          <div className="in-notes">
            <div className="in-note-wide">
              <div>
                <h3>Chord diagrams, capo and easy chords</h3>
                <p>
                  Struggling with F? Turn on “Easy chords” for a shape that is easier to hold. If the whole song is too high or too low, transpose it; the capo menu marks the fret
                  that makes it easiest to play.
                </p>
              </div>
              <EasyPair kind="guitar" chord="F" />
            </div>
            <PlayNote />
            <CommonNotes label="guitar" />
          </div>
        </section>

        <SheetSection kind="guitar" />
        {common}
      </div>
    </>
  );
}

function UkuleleIntro({ name, common }: { name: string; common: ReactNode }) {
  return (
    <>
      <header className="in-open in-open-ukulele" data-testid="intro-open">
        <div className="paper in-songbook">
          <h1>
            <small>Meet {name}</small> <span>Pick up your ukulele, play and sing</span>
          </h1>
          <figure>
            <ChordStage kind="ukulele" />
            <figcaption className="in-lead">
              The words to sing are largest, the chord shape stays beside them, and the next line rises from below. Free, with no sign-up.
            </figcaption>
          </figure>
        </div>
        <div className="desk-bar">
          <div className="desk desk-bar-inner ukulele-bar">
            <Link to="/chords/play?demo=twinkle" className="btn primary">
              <Icon name="play" /> Sing “Twinkle, Twinkle”
            </Link>
            <Link to="/chords" className="btn">
              Start practising
            </Link>
            <Link to="/tuner" className="btn">
              Tuner
            </Link>
          </div>
        </div>
      </header>
      <div className="in-body">
        <Toc items={UKULELE_TOC} />
        <section id="start" className="in-sheet">
          <h2>Getting started</h2>
          <div className="in-hands">
            <StringNames />
            <figure>
              <ChordRow kind="ukulele" chords={['C', 'F', 'G']} />
              <figcaption>Your first song needs only these three chords.</figcaption>
            </figure>
          </div>
          <Steps
            items={[
              [
                'Tune up every time',
                <>
                  Ukulele strings drift easily. Open the <Link to="/tuner">tuner</Link>, pluck an open string and tighten or loosen it as shown. Start once all 4 strings are in tune.
                </>,
              ],
              ['Play “Twinkle, Twinkle, Little Star”', <>The demo song uses only C, F and G, and the lyrics move along with the beat.</>],
              [
                'Turn on the microphone, or just watch',
                <>
                  The first time, you see “Get ready”: choose high G or low G for string 4, press “Turn on microphone” and pluck string 1 (A). If you prefer it off, choose “Watch
                  only” and play and sing along just the same.
                </>,
              ],
              [
                'Sing the circled line slowly',
                <>
                  With the microphone on, the lyrics show afterwards where a change came late. Choose “Practise slower”, or press “Practise only {SAMPLE_WEAK.from}→{SAMPLE_WEAK.to}”.
                </>,
              ],
            ]}
          />
          <ResultFigure kind="ukulele" />
        </section>

        <SheetSection kind="ukulele" />

        <section id="features" className="in-sheet">
          <h2>All features</h2>
          <div className="in-notes">
            <PlayNote />
            <div>
              <h3>Chord diagrams, capo and easy chords</h3>
              <p>
                Every chord comes with its shape on the four strings. If the song is too high or too low to sing, transpose it. For chords that are hard to hold, turn on “Easy
                chords”. The capo menu marks the fret that makes the song easiest to play.
              </p>
            </div>
            <CommonNotes label="ukulele" />
          </div>
        </section>

        <TabSection kind="ukulele" />
        {common}
      </div>
    </>
  );
}

/** 彈完的譜：判定與紅圈 */
function ResultFigure({ kind }: { kind: 'guitar' | 'ukulele' }) {
  return (
    <figure className="in-result-figure">
      <Sample>A made-up run, not a real result</Sample>
      <ResultStage kind={kind} />
      <figcaption>
        <strong>Afterwards, the sheet shows you what to practise.</strong>Each chord is marked on time, early, late or missed, and the change you missed most is circled in red.
        Judging needs the microphone.
      </figcaption>
    </figure>
  );
}

/** 四根弦的音名：4 弦的 G 有高有低，是烏克麗麗自己的事 */
function StringNames() {
  return (
    <figure className="in-strings">
      <ol aria-label="The four strings of the ukulele, from string 4 to string 1">
        {(
          [
            ['4', 'G'],
            ['3', 'C'],
            ['2', 'E'],
            ['1', 'A'],
          ] as const
        ).map(([no, note]) => (
          <li key={no}>
            <b>{note}</b>
            <span>String {no}</span>
          </li>
        ))}
      </ol>
      <figcaption>
        On most ukuleles, string 4 is a high G, higher than string 3. A low G string works too; choose it in “Get ready” or in the tuner.
      </figcaption>
    </figure>
  );
}

function PlayNote() {
  return (
    <div>
      <h3>Chord play-along</h3>
      <p>
        “Big letters” is easy to read from a distance, and “Whole sheet” shows the entire song. Choose a strumming pattern, change the speed, repeat a line, or press “Listen”
        first to hear how the strumming sounds.
      </p>
      <Link to="/chords">Go to practice →</Link>
    </div>
  );
}

function CommonNotes({ label }: { label: string }) {
  return (
    <>
      <div>
        <h3>Tuner</h3>
        <p>
          It listens to each string through the microphone and tells you whether to tighten or loosen it. It can also play a reference note to match. Chromatic mode tunes to any
          note.
        </p>
        <Link to="/tuner">Open the tuner →</Link>
      </div>
      <div>
        <h3>Find sheets</h3>
        <p>
          Find {label} tutorial videos by song title. If the description contains the chords, you can save them to “My chord sheets” and play along; if it links to a sheet, you go
          there after a safety check.
        </p>
        <Link to="/chords/find">Find sheets →</Link>
      </div>
      <div>
        <h3>Turn a recording into a sheet</h3>
        <p>
          Upload audio you have the right to use, or record the sound of a YouTube video. AI turns it into a sheet in your browser, which you can save and practise with TAB
          fingerstyle. No file? Press “Try the example” to hear one.
        </p>
        <Link to="/transcribe">Go to transcription →</Link>
      </div>
      <div>
        <h3>Practice history</h3>
        <p>How often you have practised chord play-along, how accurate your chord changes were and your best result for each TAB fingerstyle song, all on one page.</p>
        <Link to="/practice">See your history →</Link>
      </div>
    </>
  );
}

/** TAB 指彈：吉他跟和弦一樣重要，寫完整；烏克麗麗是第二條路，先放畫面再簡單說 */
function TabSection({ kind }: { kind: 'guitar' | 'ukulele' }) {
  const ukulele = kind === 'ukulele';
  return (
    <section id="tab" className="in-sheet">
      <h2>{ukulele ? 'Want to play melodies too? TAB fingerstyle' : 'How to practise TAB fingerstyle'}</h2>
      {ukulele && (
        <figure className="in-tab-figure">
          <TabStage kind="ukulele" />
          <figcaption>The four lines are the four strings, the big number is the fret (0 is an open string) and the small circle is the finger. Play when it reaches the line.</figcaption>
        </figure>
      )}
      <dl className="in-list">
        <div>
          <dt>Wait, or Rhythm</dt>
          <dd>
            “Wait” stops until you play the right note. “Rhythm” does not stop, and uses the microphone to judge whether you were on time, early or late. Wear headphones so that
            the microphone does not hear the backing.
          </dd>
        </div>
        <div>
          <dt>Melody, chords, or as written</dt>
          <dd>“Melody” is one note at a time, “Chords” adds the chords, and “As written” follows the original arrangement. A TAB file is played exactly as the file says.</dd>
        </div>
        <div>
          <dt>Awkward to play? Edit the fingering</dt>
          <dd>
            “Edit fingering” lists the places where the stretch is too wide or there is no time to change position. Click a number on the TAB to move the same note to another string
            and fret. You can do this before you start or while paused, and it is stored only on this device.
          </dd>
        </div>
        <div>
          <dt>No microphone needed</dt>
          <dd>Press “Show fretboard” and play by clicking the frets, or choose “Watch only” and follow the TAB as it plays.</dd>
        </div>
        <div>
          <dt>Play your own songs</dt>
          <dd>
            Open a Guitar Pro or MusicXML file, or choose from “My songs”, and press “Change song” to switch at any time. No sheet?{' '}
            <Link to="/transcribe">Turn a recording into one</Link>.
            {ukulele && ' If you choose low G for string 4, the arrangement, the fretboard and the judging all follow low G.'}
          </dd>
        </div>
      </dl>
      <p className="in-aside">
        The demo song is “Ode to Joy”, arranged as a melody you can play on {ukulele ? 'ukulele' : 'guitar'}. “Light trail” lights up each note as you hit it.{' '}
        <Link to="/tab?demo=1">Try the demo song first →</Link>
      </p>
    </section>
  );
}

function SheetSection({ kind }: { kind: 'guitar' | 'ukulele' }) {
  return (
    <section id="chord-sheet" className="in-sheet">
      <h2>How to write a chord sheet</h2>
      <p>
        Put each chord in square brackets, right before the word where it changes. Paste it into <Link to="/chords/edit">New chord sheet</Link>, save it, and you can play along.
      </p>
      <div className="in-write">
        <figure>
          <figcaption>What you write</figcaption>
          <pre className="os-code">
            <code>{SHEET_EXAMPLE}</code>
          </pre>
        </figure>
        <figure>
          <figcaption>What it looks like</figcaption>
          <RenderedSheet kind={kind} text={SHEET_EXAMPLE} />
        </figure>
      </div>
      <ul>
        <li>
          <code>[C]Twinkle, twinkle</code>: lyrics can be in Chinese or English.
        </li>
        <li>
          <code>| C | F C | G |</code>: a line that starts with <code>|</code> is a line of bars. Two chords in one bar get half a bar each, and an empty bar carries on with the
          previous chord.
        </li>
        <li>
          <code>[C:2]</code>: play this chord for only 2 beats. Without a number, the setting for the whole sheet applies, usually one bar; you can also change it in “Settings” when
          playing along.
        </li>
        <li>
          <code>{'{title: Song title}'}</code>, <code>{'{key: G}'}</code>, <code>{'{capo: 2}'}</code>, <code>{'{tempo: 90}'}</code>: the title, the key, the capo fret and the beats
          per minute, one per line. You can also write <code>{'{artist: Artist}'}</code> and <code>{'{time: 3/4}'}</code>.
        </li>
        <li>
          <code>[Chorus]</code>, <code>Verse:</code> and <code>{'{chorus}'}</code> are section labels; <code># …</code> and <code>{'{comment: …}'}</code> are comments.
        </li>
        <li>If you paste a sheet with the chords on the line above the lyrics, you are asked whether to convert it to this format.</li>
        <li>
          As you write, “Check” below the preview points out chords that may be missing an m, chords it cannot read, chords that may last only half a bar, and <code>x2</code>, which
          does not repeat anything. Most can be fixed with one click. The check does not use AI and uploads nothing.
        </li>
        <li>Chords it cannot read are kept as they are and skipped when you play along. The format is based on the common ChordPro format and uses only a small part of it.</li>
      </ul>
      <AiNote what="chords that may have been copied down wrong" />
    </section>
  );
}

function PrivacySection() {
  const synced = useCloudSynced();
  return (
    <section id="privacy" className="in-sheet">
      <h2>Privacy and safety</h2>
      <ul>
        <li>
          {synced ? (
            <>
              <strong>Chord sheets sync privately to your account:</strong> they are stored in your browser and also kept privately in your account, where only you can see them. Sign in
              to the same account on another device and they are there; deleting one from the list also deletes it from the account.
            </>
          ) : (
            <>
              <strong>Chord sheets are stored only on this device:</strong> while you are not signed in, they are not uploaded to the server. You will not see them on another device or
              in another browser, after clearing your site data or in a private window, so keep your own copy of important sheets.
            </>
          )}
        </li>
        <li>
          <strong>The microphone turns on only when you press the button:</strong> the sound used by the tuner, chord play-along and TAB fingerstyle is analysed live in your browser
          only. It is not recorded to a file or uploaded, and the microphone is turned off when you leave the page. When you record the sound of a YouTube video for transcription, the
          recording is held only temporarily in memory and discarded after use.
        </li>
        <AiPrivacy sends="the chords, the beats and how many syllables are sung on each chord (numbers only), or the transcribed notes; lyrics, song titles and recordings are not included" />
        <li>
          <strong>Settings and results:</strong>{' '}
          {synced
            ? 'your chord play-along practice history, TAB fingerstyle results and the TAB files you have opened sync privately to your account. The instrument you chose and the various settings are stored only in this browser.'
            : 'the instrument you chose, the various settings, your practice history and your results are all stored in this browser, and are not uploaded while you are not signed in.'}
        </li>
        <li>
          <strong>No names or email addresses collected:</strong> signing in is optional. Before you find sheets, you are asked to agree to the <Link to="/terms">terms of service</Link>{' '}
          and the <Link to="/privacy">privacy policy</Link>; only after you agree are searches and clicks recorded, under an anonymous ID.
        </li>
      </ul>
    </section>
  );
}

function ChordFaq({ label, ukulele }: { label: string; ukulele: boolean }) {
  const synced = useCloudSynced();
  return (
    <Faq
      items={[
        [
          'Do I have to pay or sign up?',
          <>
            No. Every feature is free, and you can find sheets, transcribe and practise without signing in. Signing in is optional; it syncs your data privately to your other devices.
          </>,
        ],
        [
          'Where do chord sheets come from?',
          <>
            The demo song is ready to practise. For other songs, use <Link to="/chords/find">Find sheets</Link>, or paste a chord sheet you already have and tidy it up a little to match
            the <a href="#chord-sheet">format above</a>.
          </>,
        ],
        [
          'Will my chord sheets be there on another phone or computer?',
          synced ? (
            <>Yes. You are signed in, so your chord sheets sync privately to your account. Sign in to the same account on the other device to see them.</>
          ) : (
            <>Not while you are signed out. Chord sheets are stored only in the browser on this device, so keep a separate text copy of important ones.</>
          ),
        ],
        ukulele
          ? [
              'What if the song is too high or too low to sing?',
              <>Transpose it in “Settings” when playing along, and the chord diagrams change with it. Or use a capo to play in the same key with simpler chords.</>,
            ]
          : [
              'I cannot hold barre chords like F. What can I do?',
              <>Turn on “Easy chords” in “Settings” when playing along. Or put a capo where suggested and play in the same key with simpler chords.</>,
            ],
        [
          'Does it work on a phone?',
          <>Yes. Tuning and judging need permission to use the microphone. If it is noisy around you, move the phone closer to your instrument and play again.</>,
        ],
        [
          'No sheet? Can I turn a recording into one?',
          <>
            Yes. On the <Link to="/transcribe">transcription page</Link>, upload audio you have the right to use, or paste the address of a YouTube video and record it while it plays. AI
            transcribes it in your browser, and the audio file is not uploaded. This feature is still a prototype and works best with clean recordings of solo {label}.
          </>,
        ],
        [
          'Can I switch between guitar and ukulele?',
          <>
            Yes. Switch instrument at the top, and the chord diagrams, TAB fingerstyle and practice history change with it. The tuner’s tuning is chosen separately on the tuner page.
          </>,
        ],
      ]}
    />
  );
}

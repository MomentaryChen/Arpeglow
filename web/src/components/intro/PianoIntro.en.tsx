import { Link } from '../../router';
import { useCloudSynced } from '../../sync/status';
import { useMediaQuery } from '../../useMediaQuery';
import { Icon } from '../Icon';
import { AiNote, AiPrivacy, OpenSourceSection } from './Common.en';
import { KeyStrip, LearnStrip, LoopStrip, PianoStage, TestStrip } from './PianoStage';
import { DemoClip, Faq, Sample, Steps, Toc, type TocItem } from './shared';

const TOC: TocItem[] = [
  ['preview', 'How to practise'],
  ['features', 'All features'],
  ['search', 'Find songs with yt2MIDI'],
  ['transcribe', 'Audio to MIDI'],
  ['privacy', 'Privacy and safety'],
  ['faq', 'Questions'],
  ['open-source', 'Source available'],
];

/** 鋼琴的介紹（英文）。譯自 PianoIntro.zh-TW.tsx，段落與 id 要一樣 */
export function PianoIntro({ name }: { name: string }) {
  const synced = useCloudSynced();
  const narrow = useMediaQuery('(max-width: 760px)');
  const tablet = useMediaQuery('(max-width: 900px)');
  return (
    <>
      <header className="in-open in-open-piano" data-testid="intro-open">
        <div className="paper in-spread">
          <div className="in-spread-head">
            <h1>
              <small>Meet {name}</small> <span>The score waits for you</span>
            </h1>
            <p className="in-lead">
              Connect a piano, use the microphone, or start with the on-screen keyboard. No file? Begin with the demo song, “Ode to Joy”. Free, with no sign-up.
            </p>
          </div>
          <div className="in-piano-stage">
            <PianoStage size={narrow ? 'phone' : tablet ? 'tablet' : 'wide'} />
            <p className="in-wait" aria-hidden="true">
              Waiting for: <b>C3 G3 E4</b>
            </p>
            <KeyStrip from={narrow ? 48 : 36} octaves={narrow ? 2 : 5} />
          </div>
        </div>
        <div className="desk-bar">
          <div className="desk desk-bar-inner">
            <Link to="/midi" className="btn primary">
              <Icon name="play" /> Start practising
            </Link>
            <Link to="/find" className="btn">
              Find MIDI by title
            </Link>
            <Link to="/transcribe" className="btn">
              Audio to MIDI
            </Link>
          </div>
        </div>
      </header>
      <div className="in-body">
        <Toc items={TOC} />

        <section id="preview" className="in-sheet">
          <h2>From choosing a song to knowing what to work on</h2>
          <Steps
            items={[
              [
                'Choose a song',
                <>
                  The library has a demo song, “Ode to Joy”. You can also press “Open MIDI file” to open a .mid or .midi file, or choose from “My songs”. Later, “Change song”
                  lets you switch without leaving.
                </>,
              ],
              [
                'Pick “Learn” or “Test” on the song page',
                <>
                  Choose both hands, right hand or left hand, then set the speed. Each song remembers your choices. Press play to hear it first, or “Full score” to see the
                  whole piece.
                </>,
              ],
              [
                'The score fills the screen',
                <>
                  All that stays is the pause button, the title, the input light and the current bar. Pause to change hands or speed, loop this bar, start from the top or open
                  the settings.
                </>,
              ],
              [
                'See where it went wrong',
                <>Below your result is a list of the places you missed. Click one to loop just that spot and practise it again. The back button takes you back one step at a time.</>,
              ],
            ]}
          />
          <div className="in-two">
            <figure>
              <LearnStrip />
              <figcaption>
                <strong>Learn (wait mode)</strong>stops at the next notes and moves on only when you play them right.
              </figcaption>
            </figure>
            <figure>
              <TestStrip />
              <figcaption>
                <strong>Test (rhythm mode)</strong>keeps going with the beat and tells you whether you were on time, early or late.
              </figcaption>
              <Sample>These judgements are made up</Sample>
            </figure>
          </div>
          <h3>What you can play with</h3>
          <table className="in-inputs">
            <thead>
              <tr>
                <th scope="col">Input</th>
                <th scope="col">Learn</th>
                <th scope="col">Test</th>
                <th scope="col">Score</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">MIDI piano or keyboard</th>
                <td>Yes</td>
                <td>Yes</td>
                <td>Saved</td>
              </tr>
              <tr>
                <th scope="row">Microphone</th>
                <td>Yes</td>
                <td>No, timing is not precise enough</td>
                <td>Saved</td>
              </tr>
              <tr>
                <th scope="row">Screen or computer keyboard</th>
                <td>Yes</td>
                <td>Yes</td>
                <td>Trial, not saved</td>
              </tr>
            </tbody>
          </table>
          <p>
            To connect a piano, use Chrome or Firefox on a computer. Safari, and every browser on iPhone and iPad, cannot connect to a MIDI piano; there, use the microphone, or
            try it with the screen keyboard. The first time you press “Learn” or “Test” you are asked what you are playing with, and you can change it later by clicking the
            “Input” light. The microphone turns on only when you press the button.
          </p>
          <DemoClip
            file="practice"
            label="Opening the demo song “Ode to Joy” from the library, listening to a little of it, then playing along with the enlarged staff note by note in Learn (wait mode)"
          />
          <p className="in-aside">
            Play guitar or ukulele? Switch instrument at the top. “TAB fingerstyle” arranges MIDI files and “My songs” into a version you can play on that instrument, and
            its practice history is kept separately.
          </p>
        </section>

        <section id="features" className="in-sheet">
          <h2>All features</h2>
          <figure className="in-loop-figure">
            <LoopStrip narrow={narrow} />
            <figcaption>
              <strong>Drag over the hard bars to loop them.</strong>While practising, drag left or right on the staff, then pull the handles at either end to adjust the range.
            </figcaption>
          </figure>
          <dl className="in-list">
            <div>
              <dt>Staff, waterfall or both</dt>
              <dd>
                The staff is the default. Under “Display” in “Practice settings” you can switch to the waterfall or show both, and turn note names and suggested fingering on
                or off. Playback uses a sampled real piano, and drum tracks are skipped automatically.
              </dd>
            </div>
            <div>
              <dt>Take it slowly</dt>
              <dd>
                Slow the song down without changing its pitch. With auto speed-up on, a loop gets a little faster after a few clean runs and a little slower after a mistake.
                There is also a metronome, a count-in and transposition.
              </dd>
            </div>
            <div>
              <dt>Record your own playing</dt>
              <dd>Press “Connect and record” in the library. You can practise a recording like any other song, or download it as a .mid file.</dd>
            </div>
            <div>
              <dt>Practice history</dt>
              <dd>
                Scores from “Learn” go into your <Link to="/practice">practice history</Link>, where you can see your best result and progress for each song (you need to agree
                to the privacy policy first).
              </dd>
            </div>
          </dl>
        </section>

        <section id="search" className="in-sheet">
          <h2>No song yet? Find one with yt2MIDI</h2>
          <div className="in-with-clip">
            <Steps
              items={[
                [
                  'Enter a song title',
                  <>
                    <Link to="/find">Find songs</Link> searches YouTube for Synthesia and piano tutorial videos. Before your first search you agree to the{' '}
                    <Link to="/terms">terms of service</Link> and the <Link to="/privacy">privacy policy</Link>, just once.
                  </>,
                ],
                [
                  'Filter',
                  <>
                    Show only videos with a MIDI link, a download link or clear licensing, or sort by likes, views or newest. Videos whose title does not match the song are
                    folded away at first.
                  </>,
                ],
                [
                  'Open a video',
                  <>
                    Watch it here, with the creator’s MIDI and download links laid out beside it. Before you leave, short URLs are expanded to show the real destination, and you
                    are warned about suspicious addresses.
                  </>,
                ],
                [
                  'Download, then open it',
                  <>
                    Download the file from the site the creator provides, then press “Open MIDI file” in <Link to="/midi">Practice</Link>. This site does not download any files
                    for you.
                  </>,
                ],
              ]}
            />
            <DemoClip file="search" label="Searching for a song title, filtering to videos with a MIDI link, with the download links laid out beside the video" />
          </div>
          <p className="in-aside">
            “Find songs” also lists the site owner’s picks, what has been popular over the last 7 days and what others have just been watching. Labels such as “Creator states:
            CC licence” are detected automatically from the video description and only represent the creator’s own statement; see <Link to="/about">About</Link>. “Search for
            another instrument” above the results looks for guitar or ukulele sheets with the same title, without switching your instrument. If a link is dead, does not match or
            infringes someone’s rights, press “Report” next to it.
          </p>
        </section>

        <section id="transcribe" className="in-sheet">
          <h2>No MIDI to be found? Make one from audio</h2>
          <div className="in-with-clip">
            <Steps
              items={[
                [
                  'Choose a file, or record YouTube',
                  <>
                    Go to <Link to="/transcribe">Audio to MIDI</Link> and add an mp3, wav, m4a, ogg or flac file of up to 10 minutes. No file? Press “Try the example”. You can
                    also open the transcription page from a video in the search results and record while it plays (Beta).
                  </>,
                ],
                [
                  'AI transcribes it in your browser',
                  <>The model has to be downloaded the first time. Your audio file is not uploaded. Graphics acceleration (WebGL) makes it much faster.</>,
                ],
                [
                  'Compare it with the original',
                  <>Listen to “Transcription” and “Original” together. Press “Edit” to change notes, the transcription settings or the tempo.</>,
                ],
                [
                  'Save and practise, or download',
                  <>
                    Press “Save to My songs and practise” to open it for practice right away, or download the MIDI with the two hands on separate tracks (middle C and above goes
                    to the right hand).
                  </>,
                ],
              ]}
            />
            <DemoClip file="transcribe" label="Dragging an audio file onto the transcription page, then listening to the transcription and the original together" />
          </div>
          <details>
            <summary>How does recording a YouTube video differ between browsers?</summary>
            <p>
              Chrome and Edge on a computer ask you to share this tab and its audio, and record the sound of the tab directly. Firefox, Safari and phones cannot record a tab, so
              after a notice they use the microphone to record what comes out of the speakers. Use speakers, not headphones, and expect a less accurate result. The video has to
              play from start to finish. The recorded sound stays only in the browser’s memory; it is not saved to a file or uploaded.
            </p>
          </details>
          <AiNote what="extra and missing notes" />
          <details>
            <summary>The result is not good. What can I adjust?</summary>
            <p>
              Open “Transcription settings” under “Edit”. Raise “Note onset threshold” if there are too many stray notes, or lower it if notes are missing. “Shortest note”
              filters out tiny fragments, and “Remove likely overtones” cuts down extra notes an octave up. Changes are applied at once, without running the model again. “Snap to
              beat (quantise)” under “Tempo” is off by default; if the tempo is wrong, turning it on makes things worse.
            </p>
          </details>
          <p className="in-aside">
            Transcription is still a prototype. Clear recordings of solo piano work best; songs with several instruments, vocals or a dense mix will have quite a few extra or
            missing notes. Please convert only audio you have the right to use.
          </p>
        </section>

        <section id="privacy" className="in-sheet">
          <h2>Privacy and safety</h2>
          <ul>
            <li>
              <strong>Your files are processed in your browser:</strong>{' '}
              {synced
                ? 'transcription and practice both run in the browser. You are signed in, so the MIDI in “My songs” syncs privately to your account, where only you can see it; the audio itself is never stored.'
                : 'transcription and practice both run in the browser, and while you are not signed in, neither audio nor MIDI is uploaded.'}
            </li>
            <AiPrivacy sends="note data, without the recording or the song title" />
            <li>
              <strong>The microphone turns on only when you press the button:</strong> when you play along, the sound is analysed live on this device only. It is not recorded or
              uploaded.
            </li>
            <li>
              <strong>Practice scores carry no name:</strong> only after you agree to the <Link to="/privacy">privacy policy</Link> are “Learn” scores saved to the server,{' '}
              {synced ? 'under your account' : 'told apart by a random ID in your browser'}. We do not collect your name or email address. The nickname can be left empty; please do
              not enter your real name.{' '}
              {synced ? '“Test” results also sync privately to your account, ' : '“Test” results are stored only in your browser, '}
              and trials are not saved at all.
            </li>
            <li>
              <strong>Usage records:</strong> after you agree, searches and clicks are recorded for statistics under the same anonymous ID. You can delete both the records and
              the scores on the <Link to="/privacy">privacy policy</Link> page. Once you clear your browser data, you can no longer see earlier scores.
            </li>
            <li>
              <strong>This site does not offer music files for download:</strong> song search only searches and links, and files are always downloaded from the source the creator
              provides. The check before you leave is only a basic one and cannot guarantee that a file is safe.
            </li>
          </ul>
        </section>

        <Faq
          items={[
            [
              'Do I have to pay or sign up?',
              <>
                No. Every feature is free, and you can search, transcribe and practise without signing in. Signing in is optional; it syncs your data privately to your other
                devices.
              </>,
            ],
            [
              'What if I cannot find the song I want?',
              <>
                Try the English title or the original title, or add the artist or composer. Some creators put the MIDI in the comments or on their channel page, so there is no
                link in the description. If you really cannot find it, use <Link to="/transcribe">Audio to MIDI</Link> to make one yourself.
              </>,
            ],
            [
              'Can I use the MIDI I find freely?',
              <>
                Not necessarily. Licence labels are only automatically detected statements by the creators, and this site cannot confirm them. Before using, adapting or
                distributing a file, check the licence terms at the original source.
              </>,
            ],
            [
              'Does it work on phones and tablets?',
              <>
                Yes, in the browser on your phone or tablet. But iPhone and iPad cannot connect to a MIDI piano, and phones cannot record the sound of a YouTube tab.
                Transcription is slower than on a computer, so use a computer for long files.
              </>,
            ],
            [
              'What if a link is broken or infringes someone’s rights?',
              <>
                Press “Report” next to the video or link. Rights holders can also contact us as described under “Reports and takedown” in the{' '}
                <Link to="/terms">terms of service</Link>. Once confirmed, the entries concerned are removed.
              </>,
            ],
          ]}
        />

        <OpenSourceSection name={name} />
      </div>
    </>
  );
}

import { HistorySettings } from '../../history/HistorySettings';
import type { SiteConfig } from '../../types';
import { AiKeyNames, aiServicesIn, Contact, DeleteButton, GOOGLE_PRIVACY, Operator, Page, useDeleteMyData } from './shared';

/** 隱私權政策（英文）。譯自 Privacy.zh-TW.tsx，以中文版為準；編號要跟中文版一樣 */
export default function Privacy({ config }: { config: SiteConfig }) {
  const { vid, note, onDelete } = useDeleteMyData();

  return (
    <Page title="Privacy policy" config={config} translated>
      <p className="draft">This policy is a draft and should be reviewed by a legal professional before the official launch.</p>
      <h2>1. We use YouTube API Services</h2>
      <p>
        This site obtains search results and video information through YouTube API Services. The handling of data related to YouTube is governed by the{' '}
        <a href={GOOGLE_PRIVACY} target="_blank" rel="noreferrer">
          Google Privacy Policy
        </a>
        .
      </p>
      <h2>2. Data we collect</h2>
      <ul>
        <li>
          <strong>Anonymous visitor ID</strong>: the first time you search, or the first time you open a YouTube video in “Audio to MIDI” (by pasting its address or
          opening a link someone shared), this site first asks you to agree to this policy, and does not embed the video until you do. Only after you agree is a random
          ID created in your browser, which is used to count users. Before you agree, this site does not create this ID and does not record any usage. The ID does not
          contain your name, your account or any data that could identify you directly.
        </li>
        <li>
          <strong>Usage records</strong> (recorded only after you agree): visits to the site, search keywords, the instrument selected when you arrive and the instrument
          used for each search (piano, guitar or ukulele; when you press “Search for another instrument” in the search results, what is recorded is the instrument used
          for that search, which is not necessarily the one you have selected), which video you opened, which link you clicked, and browser version information
          (User-Agent). What you do in “Audio to MIDI” and “MIDI player” is not recorded (except for the play-along scores described below), and the files you choose
          are not uploaded. When you record the sound of a YouTube video for transcription (including in Firefox, Safari and on phones, where the microphone is used
          instead to record the sound from the speakers and may also pick up sounds around you), the recorded sound is held only temporarily in the browser’s memory
          and discarded after use; it is not saved to a file and not uploaded to the server. When you connect a MIDI piano in “MIDI player”, the key and pedal data
          (including performances you record) is processed only in your browser and is not uploaded to the server. When you use the microphone (microphone input for
          play-along practice, the tuner), the sound is analysed live for pitch in your browser only; it is not recorded to a file and not uploaded to the server. The
          piano practice page (/midi) turns the microphone on only when you press “Turn on microphone and test it”, or press “Learn (wait mode)” after selecting the
          microphone. It does not turn itself on when the page opens, and it is turned off when you leave the page. The “Get ready” card in the practice mode of chord
          play-along explains the purpose first, and the microphone is turned on only after you press “Turn on microphone” (or, later, “Listen” in the status
          bar). Opening the page does not turn it on, and listen mode and the pages for finding sheets and editing chord sheets do not use the microphone. The sound is
          analysed live on your device only: when you pluck an open string to test on the card, the volume and the pitch of that string are analysed, to show whether it
          can be heard and whether it is in tune; while you play along, the timing of your strums is analysed, to show whether your chord changes are “On time”, “Early”
          or “Late”. Nothing is recorded, saved to a file or uploaded to the server, and the microphone is turned off when you switch to listening, switch to another tab
          or leave the page. The “Get ready” card in “TAB fingerstyle” (/tab) likewise explains the purpose first, and the microphone is turned on only after you press
          “Turn on microphone” (or, later, “Listen” in the status bar). When you pluck an open string to test on the card, the volume and pitch are analysed (to
          show whether it can be heard and whether it is in tune); while you play along, the pitch of what you play is analysed, to judge whether you played the right
          note. If the microphone cannot be turned on, or if you chose “Watch only”, you can still play the song and follow along; you are just not judged. Nothing is
          recorded, saved to a file or uploaded to the server, and the microphone is turned off when you leave the page.
        </li>
        <li>
          <strong>Play-along scores</strong> (recorded only after you agree): when you finish a run in wait mode in piano “play-along practice”, this site saves the
          score of that run to the server (results from piano rhythm mode, and from guitar and ukulele in “TAB fingerstyle”, are stored in your browser and sync to your
          account only when you are signed in; see “Data synced after you sign in” below and section 3. In a “Trial” played with the screen keyboard or the computer
          keyboard, which includes any run in which even one note was played with them, the score is only shown on the screen: it is not saved to the server, and no
          rhythm result or section mastery is recorded), so that you can later see your history and progress for each song: the player (a random ID, and a nickname if
          you choose to enter one), the song title (the file name; for a song made by recording the sound of a YouTube video, the video title, or a name containing the
          video ID if there is no title), an identifier for the song (a hash calculated from the file’s content, from which the file cannot be reconstructed; for a song
          made by recording the sound of a YouTube video, a hash calculated from the video ID, so someone who knows the video ID can calculate the same value), which
          hand you practised, which section you played, statistics such as accuracy, and the time of practice. This data is tied to the anonymous visitor ID and can be
          seen only by you, using the same browser. This site has no leaderboards and does not publish nicknames. The files themselves and the key data are still not
          uploaded. If you sign in, players created in this browser while signed out are moved to your account, and can then also be seen on other devices where you sign
          in; players added while signed in belong to the account directly. After you sign out, the account’s players can no longer be seen in this browser (which suits
          shared computers). A player moved to an account still keeps the anonymous visitor ID of the browser that first created it; pressing “Delete my usage records”
          in section 7 does not delete it, and it is deleted only when the account is deleted.
        </li>
        <li>
          <strong>Signed-in account (optional)</strong>: an account is created only if you choose to sign in. Sign-in uses OpenID Connect (for example, Google), and this
          site requests only the most basic <code>openid</code> scope: this site receives only an account identifier given by the sign-in service. It{' '}
          <strong>does not receive your email address, name or profile picture</strong>, and does not access any of your other data at that service. The account records:
          this identifier and the sign-in method, the times the account was created and last used, and the sign-in state (session; the cookie holds a random string, and
          the server stores only its hash and expiry). <strong>Neither the account nor the session records an IP address or User-Agent.</strong>
        </li>
        <li>
          <strong>Data synced after you sign in</strong>: once you sign in, the following data, which section 3 below describes as “only on your device”, syncs to your
          account, so that you can use it on different devices and still have it after clearing your browser data: my chord sheets, chord play-along practice history,
          rhythm-mode results (piano, guitar and ukulele), wait-mode results for guitar and ukulele, piano section mastery, “My songs” (MIDI files, and the note data of
          performances you recorded), TAB fingerstyle files, and the “Recently viewed” browsing history (see section 3). Play-along scores are moved to the account as
          described in the item above. For data that was already on this device before you signed in (or before these results began to sync), you are first asked whether
          to add it to the account, and it is uploaded only after you agree. This site stores only MIDI, note data and text, and{' '}
          <strong>does not store any sound or recordings</strong>. Synced content is your private space: only you, signed in to the same account, can read it. This site
          provides no sharing links, does not make it public, and does not share it between accounts (even identical files are kept separately in each account). The
          settings of this device (such as latency calibration, MIDI devices, the theme, the various switches, and the hand, Learn or Test, and speed last chosen for
          each song) do not sync and are still stored only on this device.
        </li>
        <li>
          <strong>Report data</strong>: the explanation and contact details you choose to enter in the report form are used only to handle that report.
        </li>
        <li>
          <strong>IP address</strong>: used only briefly in the server’s memory to prevent abuse (rate limiting); it is not written to the database or the server logs.
        </li>
        <li>
          <strong>Administration</strong>: when an administrator of this site signs in to the admin area, the system records the administrator’s actions and IP address
          (audit log). Ordinary visitors are not affected.
        </li>
      </ul>
      <h2>3. Data stored on your device</h2>
      <p>
        Where the text below says that data is “only on your device” or “not uploaded”, that is the case while you are not signed in. Once you sign in, the chord sheets,
        chord practice history, “My songs”, TAB fingerstyle files and “Recently viewed” among it sync to your account (see section 2); the other settings and records
        are still only on this device. The first time you sign in on a device that already has such data, this site first shows you the number of items and asks: they
        are uploaded only if you choose “Add to this account”; if you choose “Keep on this device only”, the data that was already on this device stays on it and is
        not uploaded (the data in the account still syncs to this device). When you sign out, you can choose to keep or clear the data on this device.
      </p>
      <ul>
        <li>
          <strong>Consent and identity</strong>: this site stores in the browser’s localStorage the anonymous visitor ID (<code>yt2midi.visitorId</code>), the record of
          your agreement to this policy (<code>yt2midi.consent</code>) and the player currently selected for play-along practice (<code>yt2midi.practicePlayer</code>),
          all of them only after you agree. When you sign in, it also stores the ID of the account currently signed in (<code>arpeglow.accountId</code>, used to detect a
          change of account), and the sync state (how far syncing has got, changes not yet sent) is stored in IndexedDB (database <code>arpeglow-sync</code>).
        </li>
        <li>
          <strong>Instrument, display and playback settings</strong>: the instrument you play (piano, guitar or ukulele, <code>yt2midi.instrument</code>) is stored only
          when you choose an instrument or press “Not now” at “What do you play?”. After you agree to this policy, the usage record of a visit also includes the
          instrument selected at the time, and the usage record of a search includes the instrument used for that search (see section 2). “Search for another instrument”
          does not change the instrument you have selected and does not store any other setting. The display theme (dark or light, <code>yt2midi.theme</code>) is stored
          only when you press the theme button; the interface language (<code>yt2midi.locale</code>) is stored only when you choose a language in the footer or open a
          link with <code>?lang=</code>. The other settings are also there only to remember your preferences: the view (waterfall, staff or piano roll,{' '}
          <code>yt2midi.previewViews</code>), speed, transposition, volume, metronome, count-in, which hand to hear when listening, the zoom of the score and keyboard,
          and the waterfall speed (<code>yt2midi.playbackRate</code>, <code>yt2midi.transpose</code>, <code>yt2midi.volume</code>, <code>yt2midi.metronome</code>,{' '}
          <code>yt2midi.countIn</code>, <code>yt2midi.listenHand</code>, <code>yt2midi.stageZoom</code>, <code>yt2midi.fallSpeed</code>), the waterfall’s “Simple effects”
          (<code>yt2midi.fallEffects</code>), “Note names” on the keys and the waterfall (<code>yt2midi.noteNames</code>), piano “Fingering” (
          <code>yt2midi.pianoFingering</code>), whether the practice screen shows the staff, the waterfall or both (<code>yt2midi.focusWaterfall</code>), the switch for
          “Dynamics feedback” after practice (<code>yt2midi.dynamicsFeedback</code>), the switch for playing with the computer keyboard (
          <code>yt2midi.computerKeys</code>), whether the microphone and a MIDI piano sound through the built-in piano (<code>yt2midi.micMonitor</code>,{' '}
          <code>yt2midi.midiMonitor</code>), the input and output devices and output mode chosen when connecting a MIDI piano (<code>yt2midi.midiInput</code>,{' '}
          <code>yt2midi.midiOutput</code>, <code>yt2midi.midiOutMode</code>), the “Touch-sensitive tone” and “Reverb” of the built-in piano (<code>yt2midi.pianoTouchTone</code>,{' '}
          <code>yt2midi.pianoReverb</code>), the “Instrument in the recording” chosen in Audio to MIDI (<code>yt2midi.transcribeSource</code>, stored only in piano mode), and,
          for guitar and ukulele, the tuner’s tuning (<code>yt2midi.tuning</code>), string 4 for ukulele practice (high G or low G, <code>yt2midi.ukuleleStrings</code>:
          this remembers the last ukulele tuning you chose; it is stored when you choose a ukulele tuning in the tuner, or choose string 4 in “Get ready” in chord
          play-along or “TAB fingerstyle”; choosing guitar or chromatic in the tuner does not change it), the TAB switches “Show fingers”, “Show light trail” and “Show
          fretboard” (<code>yt2midi.tabFingers</code>, <code>yt2midi.lightTrail</code>, <code>yt2midi.showFretboard</code>) and the method chosen in TAB fingerstyle
          (melody, chords or as written, <code>yt2midi.practiceStringMethod</code>). These settings themselves are stored only in this browser and are not sent to the
          server (for the instrument included in usage records, see section 2).
        </li>
        <li>
          <strong>My songs</strong>: MIDI files you have opened on the piano practice page (/midi), performances you recorded, and transcriptions for which you pressed
          “Save to My songs and practise” in “Audio to MIDI” are stored in the browser’s IndexedDB (database <code>yt2midi</code>), so that you can open them directly next
          time. Both the piano practice page and “TAB fingerstyle” can read them. You can delete them one by one in the list, or all at once by clearing the site data in
          your browser. The backup file of “My songs” is created on your device and is not uploaded to the server.
        </li>
        <li>
          <strong>AI correction</strong>: the service and model you choose when using AI correction in “Audio to MIDI” are stored in localStorage under{' '}
          <code>yt2midi.aiCorrection</code>. By default, the API key you enter stays only in the memory of this tab and is gone when you reload or close it. Only if you
          tick “Remember this key” is it stored in this browser’s localStorage (one entry per service: <AiKeyNames separator=", " />); unticking it deletes the key. The
          key is not sent to this site’s server and does not sync to your account. AI correction on the chord sheet editor page uses the same settings and keys.
        </li>
        <li>
          <strong>Chord sheets and chord play-along</strong>: the chord sheets you save are stored in the browser’s IndexedDB (database <code>arpeglow-chord-sheets</code>)
          and can be deleted one by one in the chord sheet list. The playback settings of chord play-along (including whether you practise with “Big letters” or the
          “Whole sheet”, separately for guitar and ukulele), and the headphone and judging-strictness settings of “Listen to me”, are stored in localStorage under{' '}
          <code>yt2midi.chordPlay</code>; the microphone and speaker latency of this device measured by “Calibrate latency” (a number of milliseconds and the time of
          calibration) is stored under <code>yt2midi.chordLatency</code>. The type of guitar chosen in “Get ready” in chord play-along and “TAB fingerstyle” (acoustic or
          electric, <code>yt2midi.guitarKind</code>), and the record that each instrument (guitar, ukulele) has passed the Get ready card (shared by the two pages) (the
          last time an open string plucked as a test could be heard, and whether it was then in tune, out of tune or could not be determined,{' '}
          <code>yt2midi.stringPrepare</code>: once you have passed, only a one-line status is shown, with a reminder to tune if it was out of tune last time) are also
          stored in localStorage and are not sent to the server; the sound heard during the test is not itself stored. When you press “Open tuner” on the Get ready card,
          the tuner’s instrument and tuning (<code>yt2midi.tuning</code>) are switched to the instrument you are practising. The practice history of chord play-along (the
          song title, the identifier of the chord sheet or demo song, the instrument, the start time, the seconds practised, the speed and, if the microphone was on, the
          number and proportion of on-time, early and late chord changes; listening leaves no record) is stored in IndexedDB (database{' '}
          <code>arpeglow-chord-practice</code>). You can delete entries one by one under “Recent practice” on the play-along page, press “Clear all” on the practice page
          (/chords), or delete everything at once by clearing the site data in your browser.
        </li>
        <li>
          <strong>Piano play-along data on this device</strong>: the mode chosen for playing along (wait or rhythm, <code>yt2midi.practiceMode</code>), which hand to
          practise (<code>yt2midi.practiceHand</code>), the “Auto speed-up” switch (<code>yt2midi.loopCoach</code>), the latency of this device’s keys and speakers measured
          by “Calibrate latency” in rhythm mode (a number of milliseconds, the spread, how many presses were used and the time of calibration,{' '}
          <code>yt2midi.pianoLatency</code>, separate from <code>yt2midi.chordLatency</code> for chords), how strictly rhythm mode judges (relaxed, standard or strict,{' '}
          <code>yt2midi.pianoRhythmLevel</code>) and its backing (one setting each for practising one hand and both hands: none, the other hand or everything,{' '}
          <code>yt2midi.pianoRhythmBacking</code>), rhythm-mode results (the song’s identifier and title, which hand was practised, the speed, the judging strictness, the
          time of completion, the numbers of on-time, early, late, missed and wrong-note groups, and the average deviation, <code>yt2midi.pianoRhythmScores</code>),
          section mastery (the song’s identifier, which hand was practised, wait or rhythm mode, where the song is divided into sections, and the accuracy or on-time rate
          of the last 3 runs of each section and when it was last practised, for up to 60 songs, <code>yt2midi.sectionMastery</code>), the input chosen on the piano
          practice page (a connected piano, the microphone or the screen keyboard, stored when you choose it the first time you press “Learn” or “Test” or change it by
          clicking the input status light, <code>yt2midi.pianoInput</code>), and the hand, Learn or Test, and speed last chosen for each song (the song’s identifier, these
          three settings and the time of the last change, for up to 60 songs, <code>yt2midi.pianoSongPrefs</code>). These are all stored in localStorage; only the
          rhythm-mode results and section mastery sync to your account when you are signed in (see section 2). They are different data from the “play-along scores” (piano
          wait mode) stored on the server and described in section 2. The tab that the piano practice page used to remember (<code>yt2midi.midiTab</code>) is no longer
          read; if it is still in the browser, it is not sent to the server.
        </li>
        <li id="string-wait-scores">
          <strong>Guitar and ukulele play-along data on this device</strong>: the mode chosen in “TAB fingerstyle” (/tab) (wait or rhythm,{' '}
          <code>yt2midi.stringPracticeMode</code>, separate from the piano’s), how strictly rhythm mode judges (<code>yt2midi.stringRhythmLevel</code>) and its backing (none
          or everything, <code>yt2midi.stringRhythmBacking</code>); the microphone latency in rhythm mode shares <code>yt2midi.chordLatency</code> with chord play-along.
          Rhythm-mode results are stored in the same <code>yt2midi.pianoRhythmScores</code> as the piano’s, with the instrument and the method (melody, chords or as
          written) recorded as well. The result of finishing a run in <strong>wait mode</strong> (the song’s identifier and title, the instrument, the method, the time of
          completion, the accuracy, the numbers of correct and wrong notes, how many groups were practised and how many of them were right first time, which group you
          started from and how many groups the whole song has, and the time taken) is stored under <code>yt2midi.stringWaitScores</code>. Both kinds of result can be seen
          only in “Practice history” (/practice) when it is switched to that instrument. While you are not signed in, they are not sent to the server, and you do not need
          to agree to this policy first; when you are signed in, they sync to your account (see section 2). TAB and MIDI files opened recently (the file’s content, name,
          size and selected track, and the times it was added and last opened) are stored in IndexedDB (database <code>arpeglow-tab-files</code>), up to 20 of them; beyond
          that, the one not opened for the longest time is deleted first. The practice page (/chords) reads this list, “My songs” and the practice results
          described above to arrange on the screen the songs to carry on with and how well you know them; it does not store this separately or upload it. Positions you changed with “Edit
          fingering” (the song’s identifier, the instrument and tuning, the method and transposition, the time and pitch of the note, which string and fret it was moved
          to, and the time of the last change) are stored in localStorage under <code>yt2midi.tabPlaces</code>, for up to 60 songs and 6,000 notes in total; beyond that,
          those not changed for the longest time are deleted first. They are only on this device and do not sync even when you are signed in; pressing “Reset all”
          deletes that set. Which lessons of the starter course you have completed (the lesson’s code, the time it was first completed, the best score and the practice
          mode) is stored in localStorage under <code>yt2midi.courseProgress</code>, in the same way for all three instruments; it is only on this device and does not sync
          even when you are signed in. The chord sheets, TAB files and lessons you pin on the song chooser (the code and the time it was pinned, up to 200 entries) are stored
          under <code>yt2midi.shelfPins</code>, also only on this device and not synced. When rhythm mode listens to you through the microphone, the sound is only analysed live on this device; it is not recorded to a
          file, stored or uploaded.
        </li>
        <li>
          <strong>Daily goal and what to practise today</strong>: the daily practice time used by the practice history page (/practice) (the date, and for each instrument
          the seconds practised, the runs completed and that day’s goal, for up to 400 days, <code>yt2midi.practiceDays</code>), the daily goal for each instrument (
          <code>yt2midi.practiceGoal</code>), and weak spots in guitar and ukulele practice (the identifier of the chord sheet or demo song, the chord names and positions
          of the changes, how many times they were judged and how many times they were off; the identifier of the TAB song, the method, the mode and the latest result for
          each section; and the time of the last practice, up to 60 entries each, <code>yt2midi.weakSpots</code>) are stored in localStorage. They are only on this device
          and do not sync even when you are signed in.
        </li>
        <li>
          <strong>Mini drills (/drills) data on this device</strong>: the best result for each drill and each level (the score, the average answer time, the time of
          completion, whether a connected instrument or the screen keyboard was used, and the speed chosen), the last 60 results, and the notes you do not know well yet
          are stored in localStorage under <code>yt2midi.drills</code>. They are only on this device, do not sync even when you are signed in, and are not sent to the
          server. Mini drills do not use the microphone.
        </li>
        <li>
          <strong>Limits on the number of results</strong>: for rhythm-mode results (<code>yt2midi.pianoRhythmScores</code>) and guitar and ukulele wait-mode results (
          <code>yt2midi.stringWaitScores</code>), each device keeps the latest 100 for each instrument (when you are signed in, the account keeps the latest 5,000 of each
          of the two kinds, and the latest 1,000 sets of section mastery). Piano, guitar and ukulele are counted separately, and beyond the limit only the oldest result
          for that instrument is deleted; old results without an instrument count as piano.
        </li>
        <li>
          <strong>Settings no longer used</strong>: the “practice instrument” once chosen on the piano practice page (<code>yt2midi.practiceInstrument</code>) is no longer
          used. If it says guitar or ukulele, the piano practice page reads it once and shows the notice “Guitar (or ukulele) practice has moved to guitar (ukulele)
          mode”; when you press the switch button or “Got it”, it is deleted from the browser. If it says piano, this site no longer reads it and does not delete it
          either.
        </li>
        <li>
          Apart from the anonymous visitor ID, the players, and their usage records and scores on the server (see section 2; for how to delete them, see section 7), all the
          data above is only on this device while you are not signed in, and is not uploaded to the server (for what syncs after you sign in, see the start of this
          section). You can delete it all at once by clearing the site data in your browser. This site does not use cookies for visitors who are not signed in. When you
          sign in, this site uses the cookies needed to keep you signed in (<code>arpeglow_session</code>; during sign-in there is also an{' '}
          <code>arpeglow_login</code> that lasts up to 10 minutes). They are used only for signing in, not for tracking or advertising. When an administrator signs in to
          the admin area, the cookies needed to keep them signed in are also used.
        </li>
        <li id="history">
          <strong>“Recently viewed” (browsing history)</strong>: the YouTube videos (video ID and title), chord sheets, demo songs, “My songs” and TAB files (their
          identifiers and names) you have opened on this site, and when you opened them. It is used only to list “Recently viewed” (on the “Find songs” page for piano, and
          on the home page for guitar and ukulele), so that you can get back to what you were just looking at. It is different data from the “usage records” in section 2,
          and this site does not use it for statistics or analysis. It is on by default and stored in the browser’s IndexedDB (database <code>arpeglow-history</code>), up to
          500 entries, with only the latest one kept for the same item. While you are not signed in, it is only on this device and is not uploaded to the server; only after
          you sign in does it sync privately to your account (see section 2), where only you can see it. Entries for videos are deleted automatically after 30 days, and
          videos that YouTube marks as “made for kids” are not recorded. You can clear it here at any time, or turn the feature off: turning it off clears all entries, and
          nothing more is recorded afterwards (the switch is stored in localStorage under <code>yt2midi.history</code>, only on this device). When you are signed in,
          clearing it or turning it off also deletes the browsing history in your account and on your other devices.
          <HistorySettings />
        </li>
        <li>
          The YouTube player embedded in this site uses privacy-enhanced mode (youtube-nocookie.com) and does not play automatically. When you play a video, YouTube may
          access or set data such as cookies in your browser; this is governed by the Google Privacy Policy. Opening the transcription page for “recording the sound of a
          YouTube video” (<code>/transcribe?yt=…</code>) also loads the same embedded YouTube player (a third-party service, likewise governed by the Google Privacy
          Policy); the video starts playing, from the beginning, only after you press record.
        </li>
      </ul>
      <h2>4. Third-party content</h2>
      <p>
        Video content is provided by YouTube. This site carries no advertising, and does not sell your data or share it with third parties; the only exception is the note
        data or chord data that is sent when you yourself choose to use “AI correction” (see below). Links in video descriptions take you to third-party sites, whose
        privacy practices are not governed by this policy.
      </p>
      <p>
        <strong>Sign-in service</strong>: when you choose to sign in, you are taken to the page of the sign-in service (for example, Google) to do so, and that service will
        know that you signed in to this site; this is governed by that service’s privacy policy. This site does not provide your data to the sign-in service.
      </p>
      <p>
        <strong>AI correction</strong>: when you choose on the transcription page to correct with an API key and press “Start correction”, your browser sends the transcribed
        notes (pitch, time, length and detection strength), the instrument and the tempo, together with your API key, directly to the one AI service you chose, without
        going through this site’s server. Recordings, file names and song titles are not sent. Of the services you can choose, those operated by companies in the United
        States are {aiServicesIn('us')}; those operated by companies in mainland China are {aiServicesIn('cn')}. The data goes to that company, may be processed somewhere
        other than where you are, and is kept and used according to its privacy policy; some services use data sent under a free quota to improve their products.
        OpenRouter and Alibaba Cloud Model Studio (Bailian) also offer models from other companies, and OpenRouter passes the data on to the provider of the model you
        chose.
      </p>
      <p>
        <strong>AI correction for chord sheets</strong>: when you press “Start correction” on the chord sheet editor page, the following is sent in the same way to the AI
        service you chose: the chords and their order, how many syllables are sung on each chord (numbers only), the beats, the bars, the section names (only common ones
        such as intro, verse and chorus), the key, the capo, the tempo, the time signature and the instrument, together with your API key. Lyrics, the song title, the
        artist, comments, and words in square brackets that do not look like chords are not sent. “Check” on the editor page does not use AI; it runs entirely in your
        browser and sends no data.
      </p>
      <p>
        <strong>Link safety check</strong>: when you click a link, the browser sends the address of that link to this site’s server to be checked. If it is a short URL, this
        site’s server connects to that URL-shortening service (such as bit.ly) to read where it redirects to; this connection is made by this site’s server and does not
        carry your IP address or any personal data. The result of the check is held only in the server’s memory for about 10 minutes and is not written to the database.
        Only when you actually go there does your browser connect directly to the destination site.
      </p>
      <h2>5. Videos directed at children</h2>
      <p>For videos that YouTube marks as “made for kids”, this site does not record any interaction related to them.</p>
      <h2>6. Retention periods</h2>
      <ul>
        <li>Usage records are deleted automatically after {config.eventsRetentionDays} days.</li>
        <li>
          Play-along scores (while not signed in): if a player does not practise again within 365 days of their last practice, the player and all of their scores are
          deleted automatically.
        </li>
        <li>
          The account and synced data (including players moved to the account): kept until you delete the account. At present,{' '}
          <strong>accounts are not deleted automatically because of long inactivity</strong>: this site does not have your email address and could not notify you before
          deleting, so it does not delete automatically. If you no longer use the account, please delete it yourself. For an item you delete on one device, the server
          keeps a deletion marker without the content (for up to 400 days), so that it is also deleted on your other devices.
        </li>
        <li>Sign-in state (session): expires after 90 days of inactivity or 1 year after it was created; deleted immediately when you sign out.</li>
        <li>
          Accounts terminated for repeat infringement: the synced data and practice records are deleted, but the account ID, the identifier given by the sign-in service and
          the notification records are kept, to prevent the same identity from signing in again.
        </li>
        <li>
          Backups: once sign-in is available, the server’s database is backed up once a day to avoid data loss. Backups are kept in cloud storage outside the server and
          deleted automatically after 7 days. Data you delete may therefore remain in backups for up to 7 more days; it is not used during that time unless it is necessary
          to restore from a backup.
        </li>
        <li>
          Data obtained from YouTube (search results, video information) is kept for at most 30 days, during which it is refreshed or deleted; cached search results are
          kept for {config.searchCacheHours} hours. Video IDs and links in usage records, and video entries in “Recently viewed”, are also cleared after 30 days; search
          keywords and the recorded instrument are kept, like other usage records, until the end of the retention period above.
        </li>
        <li>To handle reports and takedowns, the report records and the blocklist keep the video IDs and links concerned.</li>
        <li>Contact details in a report are cleared one year after the case is closed.</li>
      </ul>
      <h2>7. Viewing and deleting your data</h2>
      {vid ? (
        <>
          <p>
            Your anonymous visitor ID on this site: <code>{vid}</code>
          </p>
          <p>
            <DeleteButton onClick={onDelete} /> immediately deletes the anonymous usage records on the server related to this ID, including players, nicknames and scores from
            play-along practice while signed out (for data stored only on your device, such as chord play-along practice history, delete it as described in section 3).{' '}
            <strong>It does not delete the data of a signed-in account</strong> (including players already moved to the account); to delete account data, use “Delete
            account” below. You can also write to <Contact config={config} /> and include the ID above, and we will delete the data within 7 days.
          </p>
        </>
      ) : (
        <p>This browser currently has no anonymous visitor ID, and this site has no usage records related to it.</p>
      )}
      {note && <p className="note">{note}</p>}
      <p>
        <strong>Data in a signed-in account</strong>: after signing in, on the account page you can
      </p>
      <ul>
        <li>
          <strong>Export</strong>: download all the synced data and play-along scores in the account (as one file) and keep it yourself;
        </li>
        <li>
          <strong>Delete account</strong>: immediately delete the account, its sign-in methods, the sign-in state on all devices, the synced data, and the players and scores
          moved to the account. This cannot be undone (for backups, see section 6). The data on this device is not deleted by this; you can choose to clear it as well when
          you sign out.
        </li>
      </ul>
      <p>
        Because this site does not have your email address, it cannot confirm by email that you are the owner of the account, so please sign in to export or delete account
        data yourself.
      </p>
      <h2>8. Contact us</h2>
      <p>
        Operator: <Operator config={config} />; contact email: <Contact config={config} />
      </p>
      <h2>9. Changes to this policy</h2>
      <p>
        When this policy changes, the effective date is updated. If a change is material, you will be asked to agree again the next time you use the site.
      </p>
    </Page>
  );
}

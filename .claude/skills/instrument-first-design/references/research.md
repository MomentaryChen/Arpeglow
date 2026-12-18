# Practice-app research (December 2026)

Web research by three parallel agents (piano, guitar, ukulele). Several help centres
(Yousician, Fender, Justin Guitar, Skoove) block automated fetching, so some details come from
App Store pages and reviews; items marked *(review)* or *(unverified)* are second-hand.

## Cross-instrument conclusion

Piano research says "don't block the start with device questions"; guitar research says "set up
the mic early". Both point to the same moment: **the first time the user presses Start on a
song**. Before that, ask at most 2–3 questions; after it, keep a small input status light.

## Piano

| App | Onboarding | Input setup | Practice screen / IA |
|---|---|---|---|
| Simply Piano | Instrument → level/goal → first lesson in minutes | MIDI auto-detected on plug-in ("connected"); Bluetooth MIDI in settings; mic prompt when playing *(unverified)*; Touch mode as trial | Staff + cursor + backing; blue/red notes; auto "Practice Mode" (slower + metronome) after repeated mistakes; speeds 60/80/100% only. Learning path + Song Library (unlocked after Basics) |
| Flowkey | Level → MIDI or acoustic → first lesson | Mic or USB/BT MIDI under the gear menu; Chrome recommended on web | Hand video on top, interactive sheet below; L/R/both, 50/75/100%, Wait mode, drag-to-loop. Songs (4 difficulty levels) and Courses. Falls back to lenient "Just Play" when mic is unreliable |
| Skoove (web-first) | Wizard: headphones? which keyboard? calibrate — readers found it confusing | Cable / Bluetooth / Mic | One staff line at a time; Listen → Learn (no timing) → Play (timed) |
| Playground Sessions | Sign up → trial → download | MIDI required, no mic | Dashboard / Bootcamp / Songs / Courses; green/red notes; 80% to advance; control with piano keys (C restart, D next) |
| Synthesia | Pick song → song settings → play | "My Keyboard" range shown when a piano is detected | Per-song settings: each part = left / right / background / hidden, remembered per song; falling notes + keyboard; Melody Practice waits |
| Piano Marvel | SASR placement test | MIDI for assessment | Prepare (wait) → Practice (chunks, speed) → Play (scored); drag markers to narrow bars |
| Yousician piano | — | Mic suggested; a key press that arrives as MIDI asks "use MIDI?"; **calibration appears only the first time Practice/Play is pressed** (press keys, each ticks) | Practice vs Play buttons on the song start screen and in pause menu; speed, auto speed, loop, metronome, mute backing; 3 notation styles |
| Web tools (KeyMistry, Sightread, Soundslice) | Load .mid | Web MIDI depends on browser/OS and needs permission | Falling notes + wait mode (Sightread: wait needs MIDI; Soundslice: wait is paid) |

Patterns: 2–3 questions then play; set up input at first Start; always a fallback; learn vs test
as two big buttons; per-song start/settings page; hands/speed/loop/wait on the practice screen;
adaptive help after repeated errors; colour feedback + section score; control with the keys.

Anti-patterns: many device questions first (Skoove); MIDI-only (Playground); fixed speeds, no
hands split; unclear "follow backing or cursor" (Simply); key features hidden or paid; Safari /
iOS lacking Web MIDI not explained.

## Guitar

| App | Onboarding | Mic / input | IA and practice screen |
|---|---|---|---|
| Yousician | Instrument → level/goal/genre → tune → first lesson | Permission at first lesson; input activity light; latency calibration; electric: amp at low volume or USB interface; headphones, ~50% volume | TAB highway; Practice (speed, Wait-to-Play, auto speed 25–125%, loop by dragging) vs Play |
| GuitarTuna | Value → instrument → **mic pre-permission screen** → system prompt → paywall → straight into tuner | Tuning is the first action | — |
| Fender Play | Account → plan → instrument/genre → path | Mic at first Feedback Mode | Practice Mode (scrolling TAB, metronome, 50/75%, backing) and Feedback Mode merged into one "Practice Session" (beta) |
| Simply Guitar | Experience/goal; first lesson = holding + tuning *(review)* | Help for denied permission; quiet room; electric via amp | Chord library unlocked after first chord |
| Justin Guitar | Path, daily 10 minutes, song player, one-minute changes, tuner | Community complains the mic does not hear them; no setup help | — |
| Rocksmith+ | Handedness, guitar type → connection (cable / phone mic / tuner app) → acoustic or electric (amp) → **noise calibration** | Only product with audio setup as a mandatory first step | Tuner: beginner preset vs chromatic |
| Ultimate Guitar | — | — | "Practice" is a button at the bottom of a tab/chords page (one entry for both); track, section, speed, TAB/staff, repeats, 4-second count-in; results: accuracy + rhythm %, error marks, replay, retry |
| Songsterr | — | No mic judging | The TAB is the song page; speed, bar loop, solo/mute, count-in |
| Chordify | — | No mic judging | Chord diagrams synced to audio; transpose, capo, slow down, loop |
| Gibson App | Short intro; Rhythm and Lead paths | Mic misses quiet notes *(review)*; iRig suggested | Tools (tuner, metronome, amp) grouped |

Patterns: one practice entry for chords and TAB; pre-permission explanation; a Rocksmith-style
prepare card (acoustic/electric → allow mic → play a string and see the light → calibrate →
headphones); tuning inside the prepare step; persistent input light; practice vs play modes;
controls in one row; results screen; remember setup; tuner reachable from practice in one tap.

Anti-patterns: mic setup hidden or late; no path when permission is denied; long questionnaires
(and paywalls mid-flow); no electric-guitar hint; chords and TAB of the same activity split into
two entries.

## Ukulele

- Yousician supports soprano/concert in high-G (GCEA) only; tenor must use high-G strings;
  baritone not mentioned. Simply Guitar explicitly does not support ukulele.
- Soprano, concert and tenor are GCEA; **baritone is DGBE** — the same shape is a different chord
  (C shape = G). The Kala app tuner has 3 modes plus baritone tuning; tools such as GTK and
  UkeLib let users choose Standard / Low G / D / Baritone and redraw chord diagrams.
- Beginners are told to keep factory high-G; low-G TABs often sound wrong on high-G, so TABs
  should state their tuning.
- Roadie and Kala put tuning before playing (Kala uses the tuner as its free entry). Nylon
  strings are quiet and new strings stretch, so tuning every session is worth prompting
  *(inference)*.
- Content is chords, strumming and songs: Fender Play's ukulele path is a simplified guitar path
  (Chord Challenge, strum patterns, songs labelled with chord count and two strums). Kala
  simplifies songs to about 4 chords with lyrics and backing. Island strum and chunk/slap are
  ukulele-specific must-learn strums. Fingerpicking/TAB is secondary.
- Kala's play-along is a songbook (chords + lyrics + backing). Roadie assigns one strum per song
  and speeds up stepwise with live scoring. Chordify: search → instrument → play along, with
  animated 4-string diagrams.
- Audience: school music (from about grade 3), casual players, kids; reviews complain the first
  songs are too hard and there are too few songs.

Implications: ask high-G/low-G (default high-G); tuner doubles as mic test, quick tune each
session; home centred on strum-and-sing, TAB secondary; strumming as its own practice; chord-set
unlocks ("learn C/Am/F/G → N songs"); a sing-along mode that turns off or loosens mic judging;
label TABs by tuning; fewer terms, shorter sessions, first song with 1–2 chords.

## Sources

Piano: musicradar.com/reviews/simply-piano-review · piano-help.hellosimply.com/en/articles/12647864 ·
/8147838 · /2791126 · musicradar.com/reviews/flowkey-review · help.flowkey.com/en/articles/412925 ·
pianodreamers.com/skoove-review · skoove.com/en/ios-faq · musicradar.com/reviews/playground-sessions-review ·
playgroundsessions.com/about/keyboard · synthesiagame.com/support/guide/firstSong · /songSetup ·
pianomarvel.com/feature/sasr · /article/what-is-practice-mode · /feature/play-mode ·
support.yousician.com/hc/en-us/articles/115005198305 · /204799551 · /204796991 · keymistry.pages.dev ·
toptenreviews.com/flowkey-review · news.ycombinator.com/item?id=50699112

Guitar: support.yousician.com/hc/en-us/articles/360000488098 · /201558362 · /203751452 · /46277332028817 ·
screensdesign.com/apps/guitartuna-tune-play-guitar · play-support.fender.com/hc/en-us/articles/52721676934299 ·
/44539064045723 · support.fender.com/hc/en-us/articles/42912866607131 · guitar-help.hellosimply.com/en/articles/4035931 ·
/5135082 · americansongwriter.com/simply-guitar-review · community.justinguitar.com/t/410160 ·
ubisoft-mobile.helpshift.com/hc/en/55-rocksmith-tuner/faq/1845 · /1847 · musicradar.com/reviews/ubisoft-rocksmith-review ·
help.ultimate-guitar.com/en/articles/14588372 · mu.se/post/ultimate-guitar-launches-practice-mode · songsterr.com/plus · guitarchalk.com/full-songsterr-review · chordify.net/llms.txt · apps.apple.com/app/id1073624757 (Chordify) ·
apps.apple.com/app/id1176125504 (Justin Guitar) ·
guitarworld.com (Gibson app review) · guitarplayer.com (Gibson app review)

Ukulele: support.yousician.com/hc/en-us/articles/206620989 · help.joytunes.com/en/articles/6087918 ·
yousician.com/blog/tuning-your-ukulele · apps.apple.com/us/app/kala-ukulele-tuner-learn-uke/id1064893690 · apps.apple.com/app/id6785108945 (GTK-type chord tool) ·
miniwebtool.com/ukulele-chord-chart · apps.apple.com/us/app/id1585618286 (Yousician uke reviews) · udemy.com/course/beginner-ukulele-lift-off · roadiemusic.com/ukulele-app ·
kalabrand.com/blogs/home/the-new-improved-kala-ukulele-app · ukutabs.com/ukulele-guides/low-g-vs-high-g-ukulele ·
fender.com/play/ukulele/skills · musicradar.com (Fender Play ukulele) · ukuleletricks.com/strumming-tricks ·
nafme.org/blog/why-try-the-ukulele-in-schools · hub.yamaha.com/music-educators/instruments/strings-instruments/why-you-need-ukuleles

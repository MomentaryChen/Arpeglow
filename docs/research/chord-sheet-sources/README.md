# Can YouTube give us chord sheets for guitar and ukulele mode?

A measurement done before building it, on 2026-12-10.

The idea: in guitar/ukulele mode, search YouTube for tutorial videos (like the piano MIDI search
does), then pull a chord progression out of the description or the top comments, or a link to a
chord-sheet site, so the user can import it as a chord sheet with one click.

**Result in one line:** YouTube is a good place to find tutorial *videos* for these songs, but a
poor source of *chord sheets*. Only 1 to 7 songs out of 10, depending on language and instrument,
had a usable progression in the top 10 relevant results. Links to third-party chord sites
(91pu, Ultimate Guitar and the like) are rare. Most "get the chords" links go to the teacher's
Patreon, shop, or own site. **Recommendation: show tutorial videos with their sheet links. Do not
build one-click import from YouTube as the main path.** Details are under
[Recommendation](#recommendation).

A follow-up ranks each video by how easily a sheet can be obtained from it. With that ranking,
31 of 40 searches have a free sheet or importable chords in the top 10, and the first one is at a
median position of 5. See [Follow-up: ranking videos by sheet tier](#follow-up-ranking-videos-by-sheet-tier).

## Method

### Songs and queries

There were 20 songs, each searched for guitar and for ukulele, so 40 searches in total.

| id | Song | Artist | id | Song | Artist |
|----|------|--------|----|------|--------|
| zh01 | 晴天 | 周杰倫 | en01 | Wonderwall | Oasis |
| zh02 | 倔強 | 五月天 | en02 | Let It Be | The Beatles |
| zh03 | 愛人錯過 | 告五人 | en03 | Perfect | Ed Sheeran |
| zh04 | 旅行的意義 | 陳綺貞 | en04 | Riptide | Vance Joy |
| zh05 | 魚仔 | 盧廣仲 | en05 | Hallelujah | Leonard Cohen |
| zh06 | 小幸運 | 田馥甄 | en06 | Stand By Me | Ben E. King |
| zh07 | 再見 | 張震嶽 | en07 | Knockin' on Heaven's Door | Bob Dylan |
| zh08 | 小情歌 | 蘇打綠 | en08 | Someone Like You | Adele |
| zh09 | 光年之外 | 鄧紫棋 | en09 | I'm Yours | Jason Mraz |
| zh10 | 起風了 | 吳青峰 | en10 | Hey There Delilah | Plain White T's |

Queries were `<title> <artist> 吉他 和弦` and `<title> <artist> 烏克麗麗 和弦` (吉他 = guitar,
烏克麗麗 = ukulele, 和弦 = chords) for Mandarin songs, and `<title> <artist> guitar chords` and
`<title> <artist> ukulele chords` for English songs. The full list is in [`songs.ts`](songs.ts).

`search.list` used the same parameters as `server/src/youtube.ts` (`type=video`,
`videoEmbeddable=true`, `safeSearch=moderate`, `maxResults=50`). It also added
`regionCode=TW` and `relevanceLanguage=zh-Hant` for Mandarin, and `regionCode=US` and
`relevanceLanguage=en` for English. The descriptions came from `videos.list`, and
`commentThreads.list` (`order=relevance`, `maxResults=20`, `textFormat=plainText`) was called for
the first 5 relevant videos of each search.

### Quota

The study used **4,240 units**: 40 × `search.list` (4,000), 40 × `videos.list` (40) and
200 × `commentThreads.list` (200). Every response was cached outside the repository, so rerunning
`analyze.ts` costs nothing. Raw API data is never committed. Descriptions often contain song
lyrics, and the YouTube API terms limit storing their data.

### What was measured

All figures are for the **top 10 relevant results** of each search (YouTube's order, after
dropping videos the relevance check rejects), unless a row says otherwise. Comments were checked
only for the top 5.

- **Relevance:** the video's title mentions the song (or its description mentions the song and
  the artist). The title or description must name the instrument, and the title must not name
  only the other instrument.
- **Chords:** each line is tested with the chord core (`isChordName` / `normalizeChord` from
  `packages/midi-core/src/chords.ts`). Timestamps, section labels (`Verse:`, `副歌：` (chorus)), repeat
  marks (`x2`), separators (`| - → ,`) and full-width characters are handled first. A line counts
  as a chord line when at least 75% of its tokens are chords and it has two different chords.
  Tuning lines and string names are not chords. ChordPro `[C]` lines are recognised too. Each
  text gets one class:
  - `sheet_lyrics`: at least 3 chord-over-lyrics pairs, or 3 inline ChordPro lines with lyrics;
  - `progression`: at least 2 chord lines and 6 chords (or a bar line `| C | G |`), not just a
    "chords used" line;
  - `list`: one chord line, typically "Chords: G C D Em";
  - `none`.

  "Importable" means `sheet_lyrics` or `progression`.
- **Links:** found with `extractLinks` from `server/src/links.ts`, then sorted by host:
  - chord library (91pu, Ultimate Guitar, Songsterr, Chordify, ukutabs and the like);
  - paid (Patreon, Musicnotes, Gumroad, course platforms, shops);
  - file (Google Drive or Docs, PDF);
  - shortener (bit.ly, reurl.cc, linktr.ee and so on; these cannot be resolved without fetching);
  - creator site (everything else).

  A link is "sheet-labelled" when its text or URL path says chord, tab, sheet, PDF, 譜 (sheet)
  or 和弦 (chords). Third-party sites were not fetched.
- **Hand checks:** see [`hand-labels.json`](hand-labels.json). It holds video IDs and short notes
  only.

### Files

| File | What it does |
|------|--------------|
| `songs.ts` | Song set, query builder, extra search parameters |
| `detect.ts` | Relevance check, chord-line detection and classification, link classes |
| `fetch.ts` | Calls the API with a persistent unit ledger and a disk cache |
| `analyze.ts` | Builds `results.json` and prints the tables, offline, from the cache |
| `hand-labels.json` | Hand labels for relevance, chord quality and sheet links |
| `results.json` | Aggregate counts (no titles, descriptions or comments) |
| `tiers.ts` | Follow-up: sorts each link and video into sheet tiers 1–4 |
| `coverage.ts` | Follow-up: coverage by tier, link precision, query sensitivity; writes `coverage-results.json` |
| `hand-labels-tiers.json` | Follow-up: blind hand labels for 47 links (video ID, URL hash, host, tier) |
| `coverage-results.json` | Follow-up: aggregate counts only |

```bash
# Needs YOUTUBE_API_KEY in ENV_FILE (default: server/.env of this checkout); the key is never printed.
# CACHE_DIR is required and must be outside the repository.
export CACHE_DIR=/path/outside/repo/chord-sources-raw ENV_FILE=/path/to/server/.env
npx tsx docs/research/chord-sheet-sources/fetch.ts            # cache only: checks the cache, fails on a miss
npx tsx docs/research/chord-sheet-sources/fetch.ts --allow-network   # fetches what is missing; stops before 4,500 units
npx tsx docs/research/chord-sheet-sources/analyze.ts          # offline, writes results.json
npx tsx docs/research/chord-sheet-sources/analyze.ts --dump <dir-outside-repo>   # per-video detail for hand checks
npx tsx docs/research/chord-sheet-sources/coverage.ts         # offline, writes coverage-results.json
npx tsx docs/research/chord-sheet-sources/coverage.ts --sample <dir-outside-repo>  # blind link sample for hand labels
```

The scripts never call the API unless `fetch.ts` gets `--allow-network`. Without it, a cache
miss stops the run before the API key is read. `analyze.ts` and `coverage.ts` stop if a search or
a `videos.list` entry is missing from the cache.

## Results

### Relevance

| | zh guitar | zh ukulele | en guitar | en ukulele |
|---|---|---|---|---|
| Relevant, of all 50 results | 76.5% | 54.0% | 86.6% | 80.2% |
| Relevant, of YouTube's raw top 10 | 87% | 79% | 92% | 100% |
| Relevant top-10 videos (of 100) | 99 | 95 | 100 | 100 |
| Shorts among relevant top-10 videos | 14 | 22 | 18 | 15 |

Unlike "guitar midi", the search itself works: most results are tutorials or covers of the right
song. Mandarin ukulele is the weakest. There, many results are other songs by the same artist, a
publisher's catalogue of short sheet previews, or guitar videos.

**Hand check.** 48 videos were drawn by a seeded random sample, 12 per scenario, from all ranks,
and labelled before looking at the heuristic. The heuristic got 39 true positives, 1 false
positive (the label's official clip, whose blurb mentions the singer's guitar) and 0 misses, with
8 true negatives. That is **97.5% precision and 100% recall**. With only 9 negatives in the
sample, treat the recall figure as rough.

### Chords in descriptions and comments

| Relevant top-10 videos | zh guitar | zh ukulele | en guitar | en ukulele |
|---|---|---|---|---|
| Description importable (sheet or progression) | 3.0% | 1.1% | 5.0% | 6.0% |
| Description has a chord list only | 0% | 1.1% | 4.0% | 16.0% |
| Description has any chord content | 3.0% | 2.1% | 9.0% | 22.0% |
| Top comments importable (top 5 per search, 50 videos) | 0% | 0% (3 had comments off) | 2% | 8% |
| ... of those written by the video's creator | 0 | 0 | 0 | 0 |
| Capo stated, among videos with chord content | 3/3 | 0/2 | 8/9 | 6/22 |

Over the whole study, only **19 of 394** relevant top-10 videos (4.8%) had an importable
progression. That is about **223 quota units per importable video**.

Every importable comment was written by a viewer, not by the creator. One was popular (about
950 likes), but nothing tells us which version a viewer's sheet follows or whether it is right.
One of the five was only two section summaries, not the whole song.

**Quality hand check.** We read 28 extractions: every heuristic "importable" one, plus a few
lists and false positives.

| Hand class | Count |
|---|---|
| Full sheet with lyrics (chords above lyrics) | 14 |
| Full progression without lyrics (per section, repeat counts) | 6 |
| Chord list only | 5 |
| Wrong or noise | 3 |

19 of the 20 heuristic "importable" items were confirmed as a full, correct-looking progression
(95%). The one miss was a viewer comment with only two section summaries. All
3 noise cases were tuning or string names (`E A D G B`, `G C E A`); the detector now ignores
these. A capo or key was stated in 10 of the 28. Correctness was judged against the commonly
taught progression for the English songs. For the Mandarin songs it was judged by structure and
plausibility only, not by ear.

### Links

| Relevant top-10 videos | zh guitar | zh ukulele | en guitar | en ukulele |
|---|---|---|---|---|
| Links to a third-party chord library | 2.0% | 0% | 3.0% | 2.0% |
| Links to a paid source (Patreon, store, course) | 14.1% | 13.7% | 27.0% | 28.0% |
| Has any sheet-labelled link | 34.3% | 15.8% | 46.0% | 24.0% |
| ... sheet-labelled link behind a shortener | 12.1% | 0% | 7.0% | 7.0% |
| Song-specific sheet link (hand-read) | 10.1% | 6.3% | 13.0% | 5.0% |

Third-party chord libraries were almost never linked. We found 91pu on 2 videos, Ultimate
Guitar on 1, and Songsterr on 2 (and Songsterr is tabs, not chords). For ukulele, a few videos
linked ukutabs, ukulele-tabs, doctoruke and a club songbook, but only their home pages.
Chongchong, Chordify, e-chords and chordu never appeared.

Most sheet-labelled links are the teacher's own funnel: a free e-book in exchange for an
e-mail, a tab-editor affiliate link, a "full version" play-along site, a Patreon, or a shop.
In Taiwan these are often Shopee, PressPlay, zeczec or book stores. We read every sheet-labelled
free-looking link in the relevant top 10 (74 videos) from its label and URL path only, without
fetching. 34 of them point at a page or file for *this* song: a teacher's chord-chart page,
a Google Drive file, a 91pu page, a gtp.tw page. 7 of those 34 look paid or gated.

### Bottom line per scenario

Share of songs (out of 10) where the top 10 relevant results of one search give...

| | zh guitar | zh ukulele | en guitar | en ukulele |
|---|---|---|---|---|
| **An importable progression** (description or top-5 comments, hand-verified) | **30%** | **10%** | **50%** | **70%** |
| A song-specific link to a third-party chord library (hand-read) | 20% | 0% | 20%¹ | 0%² |
| A song-specific sheet link (hand-read, any price) | 60% | 50% | 80% | 40% |
| A free-looking, song-specific sheet link | 60% | 50% | 50% | 40% |
| An importable progression **or** a free song-specific sheet link | 70% | 50% | 80% | 90% |
| Any paid link | 60% | 70% | 100% | 90% |

¹ One of the two is a Songsterr tab, not a chord sheet. ² Two videos linked ukutabs,
ukulele-tabs, doctoruke and a club songbook, but only home pages or song lists.

Looking past the top 10 to all 50 results (descriptions only, heuristic, not hand-checked), the
number of songs with an importable description rises to 4, 4, 7 and 8 out of 10. The extra cost
is nothing, since `videos.list` already returns all 50 descriptions. The user, though, would be
picking from results ranked 11 to 50.

## Observations that matter for the product

- **A few channels write all the sheets.** The 15 importable descriptions in the top 10 came
  from 9 channels, and 5 of them appear in two or three searches. Examples are 米米與金萬の師徒養成計劃
  and 米米Mimi (Mandarin guitar), 5 Minute Guitar - Kurt Berg and for3v3rfaithful (English
  guitar), and Ricky Somborn, Easy 2 Play Music and Uke at Home (ukulele). Most popular
  tutorial channels put the chords on screen and sell or gate the sheet.
- **The usual format is chords above lyrics.** 14 of the 20 full extractions use it, and
  ChordPro inline `[C]` never appeared. `parseChordSheet` does not support chords above lyrics
  today, so import would need a converter. Mandarin sheets align chords with full-width spaces
  (U+3000) mixed with ASCII spaces, so the exact column a chord falls on is unreliable. Other
  shapes seen:
  - per-section lines (`Intro: Em7 G Dsus4 A7sus4 (x2)`);
  - dash-separated runs with repeat bars (`||: D - F#m - D - F#m`);
  - strum slashes (`C // Am //`);
  - attached repeat counts (`Amx3`).

  Numeric notation (`1645`, `I V vi IV`) was almost absent (1 line).
- **Lyrics.** 14 of the 20 full extractions carry the song's lyrics. Because of copyright we
  would import chords only. That leaves a per-section progression and drops which chord falls
  on which word. The sheet loses most of its value for singing along, though it still works for
  strumming practice.
- **Noise to filter:**
  - tuning lines and string names;
  - "chords used" lists (16% of English ukulele descriptions);
  - other songs by the same artist;
  - publisher catalogues of 15–20 second Shorts (about a quarter of all results are Shorts);
  - guitar videos in ukulele searches and the reverse;
  - one link to a different song's chord page.
- **Capo matters.** Most guitar sheets say "Capo 2" or "capo on 1st". An import would have to
  carry that into `meta.capo`, or the chords sound in the wrong key against the video.
- **Comments are not worth the quota.** 67 of the 200 checked videos had a top comment by
  their own channel (49 of 100 English, 18 of 100 Mandarin). In 30 of them it carries a
  sheet-labelled link, often the same Patreon or shop link as the description. None held a
  progression. The usable comment sheets were by viewers, and the API cannot tell us which
  comment is pinned. Comment replies were not checked.
- **Quota.** One guitar search costs 101 units (search plus descriptions), the same as a piano
  search. With comments for 5 videos it costs 106. For the English songs that buys an
  importable progression about half the time. For Mandarin songs it is roughly 1 in 3 for
  guitar and 1 in 10 for ukulele.

## Recommendation

**Show tutorial videos with their sheet links. Do not build one-click import from YouTube as
the main path.**

1. Guitar/ukulele search on YouTube is worth having *for the videos*. Relevance is 79–100% in
   the top 10, unlike "guitar midi".
2. Under each video, show the links the creator labels as chords, tabs, sheets or 譜, and mark
   paid hosts (Patreon, shops, courses) as such. That gives a free-looking, song-specific sheet
   for 40–60% of songs. Do not promise a chord-site link: a song-specific third-party chord
   library link appears for at most 2 songs in 10, and for none of the Mandarin ukulele or
   English ukulele songs.
3. Make the import path "paste a chord sheet". The user copies text from 91pu, Ultimate Guitar,
   a teacher's page or a description, and we parse it. That path needs the chords-above-lyrics
   converter anyway (with full-width spaces, section labels, repeat marks and capo lines), and
   it works whatever the source.
4. Optionally, once that converter exists, add an "import chords from this description" button
   when a description passes the `sheet_lyrics` or `progression` check. It would light up for
   about 1 to 6 videos in 100, so it is a bonus, not a feature to advertise. Skip comments: no
   creator comments carried a sheet, and nobody vouches for a viewer's sheet.

## Caveats

- **The queries include the artist name, and the extra `regionCode` / `relevanceLanguage`
  parameters are not sent by the product today.** Both push relevance up, so a real user typing
  just the title would likely see somewhat lower relevance.
- These are 20 well-known songs. Less popular songs will have fewer tutorials and fewer sheets.
- This is one snapshot (2026-12-10). YouTube ranking changes over time.
- One person labelled everything, and the quality labels were not blind (they came after the
  heuristic). "Correct-looking" for the Mandarin songs means the structure is plausible. Nobody
  checked those chords by ear.
- Free or paid, and song-specific or not, was judged from link text and URL path, without
  opening the third-party pages. A free-looking link may still lead to an e-mail gate.
- Comments: only the top 5 relevant videos per search, the top 20 threads by relevance, and no
  replies. The API does not mark pinned comments, so the "creator" figures mean comments written
  by the video's channel.

## Follow-up: ranking videos by sheet tier

Done on 2026-12-10 from the same cache, with **no new API calls**. The product question changed.
In guitar/ukulele mode, the YouTube search should help users *find a sheet*, the way piano mode
finds MIDI. So each video is ranked by how easily a sheet can be obtained from it:

| Tier | Meaning | Examples |
|------|---------|----------|
| 1 | Chords importable from the description | `sheet_lyrics` or `progression` (see [What was measured](#what-was-measured)) |
| 2 | A free chord sheet for this song | 91pu, Ultimate Guitar, a teacher's chord-chart page, a blog post, a PDF, Google Drive / Docs, Dropbox, Box, Notion |
| 3 | A free TAB or Guitar Pro file for this song | Songsterr, gtp.tw, `.gp` / `.gpx` / `.gp5` files, links labelled only "TAB" |
| 4 | A paid or gated sheet, shown with a 「付費」 (paid) label and ranked last | Patreon, Musicnotes, mymusic5, paidtabs, shops, courses, memberships, "buy", e-mail sign-ups |

This does not reverse the [Recommendation](#recommendation) above. It is the same product, made
concrete: the search shows tutorial videos, puts the ones with an obtainable sheet first, and
labels paid ones. One-click import stays a bonus for tier 1, which covers 15 of 40 searches.

### How a link gets a tier

[`tiers.ts`](tiers.ts) looks at each link's URL and its label (the description line it sits on).
It never opens the link. The rules run in this order:

1. **Not a sheet.** Social, streaming, gear and affiliate hosts, tip jars and tab-editor
   affiliates (`guitar-pro.com`) are dropped. So is a link with no sheet signal. A sheet signal
   is a chord or TAB host, a sheet store, a `.pdf` / `.gp*` file, or a word in the label or path:
   chord, 和弦 (chords), 譜 (sheet), sheet, chart, PDF, print, tab, acordes.
2. **Paid or gated → tier 4.** This covers paid hosts and paid words in the label or path:
   付費 / 購買 / 買譜 (paid / buy / buy the sheet), 會員 (member), 課程 (course), 賣場 (shop),
   buy, shop, store, course, membership, premium, Patreon, `/products/`, 🛒. It also covers
   e-mail gates ("enter your email", newsletter, 寄出 (sent by mail)) and funnel subdomains
   such as `go.` and `get.`.
3. **Song-specific, or nothing.** Home pages, list and catalogue pages, e-books, course pages
   and English paths that name a different song are dropped. So is a URL that appears under two
   or more different songs: it is a funnel, not this song's sheet. A shortened link (bit.ly,
   reurl.cc and so on) hides its path, so it counts only if its label names the song or says
   "this song", 完整樂譜 (full sheet), "here" or 下載 (download). Catalogue words ("songbook",
   中文歌 (Mandarin songs)) rule it out.
4. **TAB or chords.** TAB hosts, `.gp*` files, and labels that say TAB with no chord word
   (chord, 和弦, chart, lyrics) give tier 3. Everything else gives tier 2. A Mandarin link
   labelled 曲譜TAB (sheet, TAB) is therefore tier 3, and one labelled only 吉他譜 (guitar
   sheet) is tier 2.

A video takes its best link's tier, or tier 1 when its description is importable. Comments are
not used: the product would not fetch them.

### Coverage

Counts are searches (one song × one instrument, 10 per scenario). The top 10 relevant results
are counted, in YouTube's order.

| Searches (of 10) | zh guitar | zh ukulele | en guitar | en ukulele | All (of 40) |
|---|---|---|---|---|---|
| **At least one tier 1–3 video** | **9** | **5** | **8** | **9** | **31** |
| ... counting no shortened links | 7 | 5 | 8 | 9 | 29 |
| ... without the cross-song URL rule² | 9 | 5 | 9 | 9 | 32 |
| Best tier is 1 (importable description) | 3 | 1 | 5 | 6 | 15 |
| Best tier is 2 (free chord sheet) | 6 | 3 | 3 | 3 | 15 |
| Best tier is 3 (free TAB) | 0 | 1 | 0 | 0 | 1 |
| Only paid or gated (tier 4) | 0 | 2 | 2 | 1 | 5 |
| Nothing | 1 | 3 | 0 | 0 | 4 |
| Has any tier 2 video | 8 | 4 | 3 | 6 | 21 |
| Has any tier 4 video | 7 | 5 | 10 | 6 | 28 |
| Median position of the first tier 1–3 video¹ | 3 | 4 | 4.5 | 6 | 5 |
| First tier 1–3 video within the top 3 | 5 | 2 | 2 | 0 | 9 |
| No tier 1–3 video in the top 10 | 1 | 5 | 2 | 1 | 9 |
| Tier 1–3 videos per search (mean) | 1.9 | 0.7 | 1.1 | 1.4 | 1.3 |

¹ The median is over the searches that have one (9, 5, 8, 9 and 31). Counting YouTube's raw
positions (with irrelevant results) gives the same medians, because YouTube put those lower. Without shortened
links the medians are 4, 4, 4.5, 8 and 5.

² Rule 3 drops a free link whose URL appears under two or more songs in the study. One search in
the product cannot see that, so this row shows coverage without the rule. It adds one English
guitar song: the link there is a single "free chord and lyric chart" URL used under four songs.

Every one of the 20 songs is covered by at least one of its two searches (guitar or ukulele).

Among the 394 relevant top-10 videos, 15 are tier 1, 30 tier 2, 6 tier 3, 49 tier 4 and 294
have nothing. More videos offer only a paid or gated sheet (49) than a free one (36).

**So, without re-ranking, a user scrolls to about the 5th video before one offers a sheet. With
re-ranking, that video moves to the top in 31 of 40 searches.** Mandarin ukulele is the weak
spot: 5 of 10 searches have nothing free in the top 10.

**Agreement with the earlier hand read.** The [bottom line](#bottom-line-per-scenario) row
"importable progression or free song-specific sheet link" was 70 / 50 / 80 / 90%. That row used
hand-verified importables, including comments. The classifier, without shortened links, agrees
with it on every one of the 40 searches: 29 covered by both and 11 by neither. The gap in Mandarin
guitar (9 with shortened links) comes from one teacher's 完整樂譜 (full sheet) links. They go
through reurl.cc, and their destination is unknown: it may be a free 91pu page or the teacher's
shop. On the 74 videos whose links were hand-read earlier, the classifier agrees on 72. One of
the other two is a "cheat sheet for this song" on a `go.` funnel page, which the earlier note
already called "probably e-mail gated". The other is a shortened "Download the I'M YOURS chord
chart" link, which the earlier read skipped because it looked at unshortened links only.

### Classifier precision

47 links were drawn by a seeded sample from relevant videos ranked 11–50. The rules were written
while reading the top-10 links, so the top 10 were left out of the sample. The sample was
stratified by predicted tier and labelled by hand from URL and label only, before looking at the
predictions. The labels are in [`hand-labels-tiers.json`](hand-labels-tiers.json).

| Predicted | Links | Hand label agrees |
|---|---|---|
| Tier 2 (free chord sheet) | 14 | 11 |
| Tier 3 (free TAB) | 5 | 3 |
| Tier 4 (paid or gated) | 14 | 13 |
| Not a sheet | 14 | 14 |

The figure that drives coverage is the free links: **14 of the 19 links predicted tier 2 or 3
are free sheets for the song by hand (74%)**. Of the other five, two were really paid and three
were not a sheet for this song. Paid links are right in 13 of 14. Overall the predicted and hand
tier agree on 41 of 47, but the sample is stratified and includes 14 negatives, so 87% is not a
precision for any one tier. None of the 14 hand-labelled free sheets were missed, but that is not
a recall figure either. The frame excludes social, gear and similar hosts. Even so, 788 of its
987 links are predicted "not a sheet", mostly support, lesson, merchandise and home-page links.

The six errors:
- a funnel link on a chord-site host whose label is only a tutorial blurb (predicted tier 2);
- a Japanese membership club, and a Japanese store whose label says 購入 (purchase) in Japanese
  wording that the rules miss (predicted tiers 2 and 3, really tier 4);
- a generic "Free Chord book" page (predicted tier 2);
- a free TAB for a different song, whose one-word path the other-song check cannot read
  (predicted tier 3);
- a course page that mentions chords (predicted tier 4, not a sheet).

A few sampled URLs also appear in the top 10 of other searches (the same teachers reuse links),
so the sample is not fully independent of the rules.

### How the study's queries differ from the product's

The study sent `<title> <artist> 吉他 和弦` with `regionCode` and `relevanceLanguage`. The
product would send only what the user types plus the instrument words. From the cache:

| Relevant top-10 videos | zh guitar | zh ukulele | en guitar | en ukulele |
|---|---|---|---|---|
| Relevant videos | 99 | 95 | 100 | 100 |
| Song title in the video title | 99 | 95 | 100 | 100 |
| Artist in the video title | 74 | 66 | 91 | 81 |
| Song title but no artist in the video title | 25 | 29 | 9 | 19 |
| Tier 1–3 videos | 19 | 7 | 11 | 14 |
| ... with the artist in the title | 18 | 6 | 8 | 11 |
| Raw top 10: artist but not the song in the title | 7 | 6 | 0 | 0 |

- Every relevant result names the song in its title, so a title-only relevance check does not
  need the artist.
- But 79% of relevant titles also name the artist, and so do 43 of the 51 tier 1–3 videos (84%).
  The artist word very likely helped them rank. Songs with common titles would suffer most
  without it: Perfect, Hallelujah, Let It Be, Stand By Me, 晴天 (sunny day), 再見 (goodbye).
  The results would mix in other songs with the same title.
- The artist word also costs a little. In the Mandarin searches, 7 and 6 of the 100 raw top-10
  results (guitar and ukulele) name the artist but not the song: mostly other songs by the same
  artist.
- Without `relevanceLanguage=zh-Hant` and `regionCode=TW`, Mandarin results may lean more on
  Simplified-Chinese channels. The cache cannot show this.

**The cache cannot tell what would replace these results.** For title-only queries, the coverage
figures above are likely optimistic, but by an unmeasured amount and not certainly. Dropping the
artist would also drop the same-artist noise. Only new searches can settle it.

### Query templates

The cache holds exactly one template per language and instrument, so no template has been
compared with another. The only evidence is which *video-title* words go with a tier 1–3 video,
among all 1,476 relevant results (ranks 1–50):

| Title word | Mandarin videos | ... tier 1–3 | English videos | ... tier 1–3 |
|---|---|---|---|---|
| (all) | 642 | 68 (11%) | 834 | 110 (13%) |
| 譜 / 谱 (sheet) | 150 | 24 (16%) | | |
| 教學 (lesson) | 178 | 20 (11%) | | |
| 彈唱 (strum and sing) | 140 | 10 (7%) | | |
| tab | 64 | 5 (8%) | 73 | 4 (5%) |
| chords / 和弦 | 29 | 5 (17%) | 286 | 40 (14%) |
| easy / beginner / 簡單 | 97 | 8 (8%) | 311 | 50 (16%) |
| play along | | | 128 | 26 (20%) |

These are weak signals from titles, not from queries. Recommendations:

| Mode | Tested template (keep as the default) | Worth testing (untested) | Avoid |
|---|---|---|---|
| Mandarin guitar | `<input> 吉他 和弦` | `<input> 吉他譜` (guitar sheet): 譜 in a title goes with a sheet more often | `tab`, 指彈 (fingerstyle): fingerstyle TAB, rarely chords |
| Mandarin ukulele | `<input> 烏克麗麗 和弦` | `<input> 烏克麗麗 譜` | the same |
| English guitar | `<input> guitar chords` | `<input> easy guitar chords` | `tab`: 5% of TAB-titled videos have a free sheet |
| English ukulele | `<input> ukulele chords` | `<input> easy ukulele chords` | `tab` |

The language of the template could follow the input script (Han characters → Mandarin words).
That is also untested.

### Quota plan for a real check (not run)

`search.list` costs 100 units and `videos.list` 1 unit per 50 IDs, so a search costs 101.
Comments are not needed (tiers use descriptions only). The daily quota of 10,000 units is shared
with the piano search in production.

- **Minimal (4,040 units, one day).** 10 songs × 2 instruments × 2 templates = 40 searches.
  Each search sends only the title, with no artist and no region or language parameters.
  - Songs: the ambiguous titles 晴天, 再見, Perfect, Hallelujah, Let It Be and Stand By Me, and as
    controls 小幸運, 愛人錯過, 倔強 and Wonderwall.
  - Templates: the tested one, and the "worth testing" one above.
  - Compare with the cache: overlap of top-10 video IDs, relevance, coverage, and the position
    of the first tier 1–3 video.
- **Full (8,080 units, two days).** The same two templates for all 20 songs, run on two days so
  production keeps headroom.

Run it with `fetch.ts --allow-network --budget <n>` and a new query builder. Cache the results
in a separate folder so the two sets never mix.

### Caveats for this follow-up

- Tiers come from link text and URL only. A tier 2 link may still lead to an e-mail gate or a
  shop, and a shortened link may lead anywhere. The table shows both counts, with and without
  shortened links.
- The cross-song URL rule uses all 40 searches, which the product cannot do. Without it,
  coverage is 32 of 40 rather than 31.
- Tier 4 does not need to be song-specific: a channel's Patreon home page labelled "TABS" counts.
  So "only paid" means "the creator sells sheets", not "this song's sheet is for sale".
- Tier 1 is the heuristic from the first study, which was right in 19 of 20 hand checks. It was
  not hand-checked again here.
- One person labelled the precision sample, and n = 47. Japanese paid words and one-word paths
  are known gaps.
- The same 20 popular songs, one snapshot, and queries that included the artist (see above).

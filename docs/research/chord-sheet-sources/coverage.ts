/**
 * Sheet coverage by tier, from the cache only (no API calls; a missing cache entry stops the run).
 *
 *   pnpm exec tsx docs/research/chord-sheet-sources/coverage.ts                  # → coverage-results.json
 *   pnpm exec tsx docs/research/chord-sheet-sources/coverage.ts --debug <dir>    # per-link tiers (outside the repo)
 *   pnpm exec tsx docs/research/chord-sheet-sources/coverage.ts --sample <dir>   # blind link sample for hand labels
 *
 * Tiers are defined in tiers.ts. coverage-results.json holds counts only (no titles, URLs or text).
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { INSTRUMENTS, SONGS, type Instrument, type Lang, type Song } from './songs';
import { relevance } from './detect';
import { cachedVideos, requireCached, searchArgs } from './fetch';
import { extractLinks } from '../../../server/src/links.js';
import { videoTier, type LinkTier, type Tier } from './tiers';

const HERE = dirname(fileURLToPath(import.meta.url));
const TOP = 10;
const arg = (n: string) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : undefined);
const DEBUG = arg('--debug');
const SAMPLE = arg('--sample');

interface Row {
  tag: string; lang: Lang; inst: Instrument; song: Song; rank: number; relRank: number | null; id: string;
  title: string; description: string; tier: Tier | null; tierNoShortener: Tier | null; tierNoSharedRule: Tier | null; links: LinkTier[];
  relevant: boolean; songInTitle: boolean; artistInTitle: boolean;
}

// URLs that appear under two or more different songs (catalogues, funnels, generic charts)
const urlSongs = new Map<string, Set<string>>();
for (const song of SONGS) for (const inst of INSTRUMENTS) {
  const ids: string[] = (requireCached('search', searchArgs(song, inst)).items ?? []).map((it: any) => it.id?.videoId).filter(Boolean);
  for (const v of cachedVideos(ids, true).values()) for (const l of extractLinks(v.snippet?.description ?? '')) {
    if (!urlSongs.has(l.url)) urlSongs.set(l.url, new Set());
    urlSongs.get(l.url)!.add(song.id);
  }
}
const sharedUrls = new Set([...urlSongs].filter(([, s]) => s.size >= 2).map(([u]) => u));

const squash = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const rows: Row[] = [];
for (const song of SONGS) {
  for (const inst of INSTRUMENTS) {
    const tag = `${song.id}-${inst}`;
    const search = requireCached('search', searchArgs(song, inst));
    const ids: string[] = (search.items ?? []).map((it: any) => it.id?.videoId).filter(Boolean);
    const details = cachedVideos(ids, true);
    let rel = 0;
    ids.forEach((id, rank) => {
      const v = details.get(id);
      if (!v) return;
      const title = v.snippet?.title ?? '';
      const description = v.snippet?.description ?? '';
      const r = relevance(song, inst, title, description);
      const vt = videoTier(song, description, sharedUrls);
      rows.push({
        tag, lang: song.lang, inst, song, rank, relRank: r.relevant ? rel++ : null, id, title, description,
        tier: vt.tier, tierNoShortener: vt.tierNoShortener, tierNoSharedRule: videoTier(song, description).tier, links: vt.links,
        relevant: r.relevant, songInTitle: r.songInTitle, artistInTitle: squash(title).includes(squash(song.artist)),
      });
    });
  }
}

const urlKey = (r: Row, url: string) => `${r.tag}:${r.id}:${createHash('sha1').update(url).digest('hex').slice(0, 10)}`;

if (DEBUG) {
  mkdirSync(DEBUG, { recursive: true });
  const lines = rows
    .filter((r) => r.relRank != null && r.relRank < TOP)
    .flatMap((r) => r.links.filter((l) => l.tier != null || l.why !== 'not-a-sheet host').map((l) => `${r.tag}\t${r.relRank}\t${r.id}\tT${l.tier ?? '-'}\t${l.why}\t${l.host}\t${l.url.replace(/^https?:\/\/[^/]+/, '').slice(0, 60)}\t${l.label.slice(0, 50)}`));
  writeFileSync(join(DEBUG, 'top10-links.tsv'), lines.join('\n'));
  console.log(`debug: ${lines.length} links`);
}

if (SAMPLE) {
  // Out-of-sample frame: links of relevant videos ranked 11+ (the top 10 were read while building the rules).
  // Stratified by predicted tier with a seeded shuffle; the blind file has no predictions.
  let seed = 20261210;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const frame = rows
    .filter((r) => r.relRank != null && r.relRank >= TOP)
    .flatMap((r) => r.links.filter((l) => l.why !== 'not-a-sheet host').map((l) => ({ r, l })));
  const seen = new Set<string>();
  const uniq = frame.filter(({ l }) => (seen.has(l.url) ? false : (seen.add(l.url), true)));
  const shuffle = <T,>(a: T[]) => a.map((x) => [rnd(), x] as const).sort((p, q) => p[0] - q[0]).map(([, x]) => x);
  const want: Record<string, number> = { '2': 14, '3': 8, '4': 14, '-': 14 };
  const picked = Object.entries(want).flatMap(([t, n]) => shuffle(uniq.filter(({ l }) => String(l.tier ?? '-') === t)).slice(0, n));
  const blind = shuffle(picked);
  mkdirSync(SAMPLE, { recursive: true });
  writeFileSync(join(SAMPLE, 'blind.tsv'), blind.map(({ r, l }) => `${urlKey(r, l.url)}\t${r.song.title} / ${r.inst}\t${l.url}\t${l.label}`).join('\n'));
  writeFileSync(join(SAMPLE, 'predicted.json'), JSON.stringify(Object.fromEntries(blind.map(({ r, l }) => [urlKey(r, l.url), { tier: l.tier, why: l.why, host: l.host }])), null, 1));
  console.log(`sample: ${blind.length} of ${uniq.length} links in the frame; by predicted tier ${JSON.stringify(Object.fromEntries(Object.keys(want).map((t) => [t, uniq.filter(({ l }) => String(l.tier ?? '-') === t).length])))}`);
}

// ---------------------------------------------------------------- coverage

type Best = 1 | 2 | 3 | 4 | null;
/** tier: main result; tierNoShortener: shortened links ignored; tierNoSharedRule: without the cross-song URL rule (which one search cannot apply) */
type Field = 'tier' | 'tierNoShortener' | 'tierNoSharedRule';
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const usable = (t: Best) => t != null && t <= 3;

function searchSummary(tag: string, field: Field) {
  const mine = rows.filter((r) => r.tag === tag);
  const top = mine.filter((r) => r.relRank != null && r.relRank < TOP);
  const tiers = top.map((r) => r[field]);
  const has = (k: number) => tiers.some((t) => t === k);
  const best: Best = tiers.reduce<Best>((b, t) => (t != null && (b == null || t < b) ? t : b), null);
  const first = top.find((r) => usable(r[field]));
  return {
    best,
    has1: has(1), has2: has(2), has3: has(3), has4: has(4),
    usableVideos: tiers.filter(usable).length,
    // 1-based: position among relevant results, and YouTube's own position among all 50
    firstUsableRelRank: first ? first.relRank! + 1 : null,
    firstUsableRawRank: first ? first.rank + 1 : null,
  };
}

function cell(lang: Lang | null, inst: Instrument | null, field: Field) {
  const tags = SONGS.filter((s) => !lang || s.lang === lang).flatMap((s) => INSTRUMENTS.filter((i) => !inst || i === inst).map((i) => `${s.id}-${i}`));
  const ss = tags.map((t) => ({ tag: t, ...searchSummary(t, field) }));
  const n = ss.length;
  const count = (f: (s: (typeof ss)[number]) => boolean) => ss.filter(f).length;
  return {
    searches: n,
    covered: count((s) => usable(s.best)),
    hasTier: { 1: count((s) => s.has1), 2: count((s) => s.has2), 3: count((s) => s.has3), 4: count((s) => s.has4) },
    cumulative: { tier1: count((s) => s.best === 1), upTo2: count((s) => s.best != null && s.best <= 2), upTo3: count((s) => usable(s.best)) },
    bestTier: { 1: count((s) => s.best === 1), 2: count((s) => s.best === 2), 3: count((s) => s.best === 3), paidOnly: count((s) => s.best === 4), nothing: count((s) => s.best == null) },
    medianFirstUsableRelRank: median(ss.map((s) => s.firstUsableRelRank).filter((x): x is number => x != null)),
    medianFirstUsableRawRank: median(ss.map((s) => s.firstUsableRawRank).filter((x): x is number => x != null)),
    firstUsableInTop3: count((s) => s.firstUsableRelRank != null && s.firstUsableRelRank <= 3),
    noUsableInTop10: count((s) => s.firstUsableRelRank == null),
    meanUsableVideosPerSearch: Math.round((10 * ss.reduce((a, s) => a + s.usableVideos, 0)) / n) / 10,
    perSearch: Object.fromEntries(ss.map((s) => [s.tag, { best: s.best, firstRel: s.firstUsableRelRank, firstRaw: s.firstUsableRawRank }])),
  };
}

const cells = (field: Field) => ({
  all: cell(null, null, field),
  'zh-guitar': cell('zh', 'guitar', field),
  'zh-ukulele': cell('zh', 'ukulele', field),
  'en-guitar': cell('en', 'guitar', field),
  'en-ukulele': cell('en', 'ukulele', field),
});

// Per song, either instrument: does at least one of the two searches cover it?
const perSong = SONGS.map((s) => {
  const g = searchSummary(`${s.id}-guitar`, 'tier');
  const u = searchSummary(`${s.id}-ukulele`, 'tier');
  return { song: s.id, guitar: g.best, ukulele: u.best };
});

// Video-level share of tiers among relevant top-10 videos
const relTop = rows.filter((r) => r.relRank != null && r.relRank < TOP);
const videoShare = Object.fromEntries(
  (['zh-guitar', 'zh-ukulele', 'en-guitar', 'en-ukulele'] as const).map((sc) => {
    const rs = relTop.filter((r) => `${r.lang}-${r.inst}` === sc);
    const c = (t: Best) => rs.filter((r) => r.tier === t).length;
    return [sc, { videos: rs.length, tier1: c(1), tier2: c(2), tier3: c(3), tier4: c(4), none: c(null) }];
  }),
);

// ---------------------------------------------------------------- consistency with the earlier hand-read links

const oldLabels = JSON.parse(readFileSync(join(HERE, 'hand-labels.json'), 'utf8'));
const consistency = { agree: 0, classifierOnly: 0, handOnly: 0, neither: 0, disagreements: [] as string[] };
for (const [k, l] of Object.entries<any>(oldLabels.links)) {
  const [tag, id] = k.split(':');
  const r = rows.find((x) => x.tag === tag && x.id === id);
  if (!r) continue;
  // the hand label: a free-looking page or file for this song; the classifier: a tier-2/3 link
  const hand = l.songSpecific && !l.likelyPaid;
  const auto = r.links.some((x) => x.tier === 2 || x.tier === 3);
  if (hand && auto) consistency.agree++;
  else if (!hand && !auto) consistency.neither++;
  else {
    if (auto) consistency.classifierOnly++;
    else consistency.handOnly++;
    consistency.disagreements.push(`${k} hand=${hand} auto=${auto}`);
  }
}

// ---------------------------------------------------------------- precision on the blind sample

const tierLabelsPath = join(HERE, 'hand-labels-tiers.json');
let precision: any = null;
if (existsSync(tierLabelsPath)) {
  const hl: Record<string, { host: string; tier: 2 | 3 | 4 | null; note?: string }> = JSON.parse(readFileSync(tierLabelsPath, 'utf8')).links;
  const byKey = new Map<string, LinkTier>();
  for (const r of rows) for (const l of r.links) byKey.set(urlKey(r, l.url), l);
  const per: Record<string, { predicted: number; correct: number }> = {};
  const confusion: Record<string, number> = {};
  let labelled = 0, correct = 0, missedSheets = 0, handSheets = 0;
  for (const [k, h] of Object.entries(hl)) {
    const l = byKey.get(k);
    if (!l) throw new Error(`hand label for an unknown link: ${k}`);
    const p = String(l.tier ?? '-');
    const t = String(h.tier ?? '-');
    labelled++;
    per[p] ??= { predicted: 0, correct: 0 };
    per[p].predicted++;
    if (p === t) { per[p].correct++; correct++; }
    confusion[`${p}->${t}`] = (confusion[`${p}->${t}`] ?? 0) + 1;
    if (h.tier != null && h.tier <= 3) { handSheets++; if (l.tier == null || l.tier > 3) missedSheets++; }
  }
  const usablePred = Object.entries(hl).filter(([k]) => { const t = byKey.get(k)!.tier; return t === 2 || t === 3; });
  const usableOk = usablePred.filter(([, h]) => h.tier === 2 || h.tier === 3).length;
  precision = {
    labelled, exactTierAgreement: correct, perPredictedTier: per,
    usable: { predicted: usablePred.length, handUsable: usableOk },
    handUsableMissed: { handUsable: handSheets, missed: missedSheets },
    confusion,
  };
}

// ---------------------------------------------------------------- query sensitivity (proxy, cache only)

function sensitivity(sc: string) {
  const rs = rows.filter((r) => `${r.lang}-${r.inst}` === sc);
  const top = rs.filter((r) => r.relRank != null && r.relRank < TOP);
  const raw10 = rs.filter((r) => r.rank < TOP);
  return {
    relevantTop10: top.length,
    songInTitle: top.filter((r) => r.songInTitle).length,
    artistInTitle: top.filter((r) => r.artistInTitle).length,
    songInTitleWithoutArtist: top.filter((r) => r.songInTitle && !r.artistInTitle).length,
    // matched only through the description (song + artist there), so they lean on the artist term
    matchedOnlyViaDescription: top.filter((r) => !r.songInTitle).length,
    usableTop10: top.filter((r) => usable(r.tier)).length,
    usableWithArtistInTitle: top.filter((r) => usable(r.tier) && r.artistInTitle).length,
    // raw top 10: titles that name the artist but not the song (pulled in by the artist term)
    rawTop10ArtistNotSong: raw10.filter((r) => r.artistInTitle && !r.songInTitle).length,
    rawTop10: raw10.length,
  };
}
const querySensitivity = Object.fromEntries(['zh-guitar', 'zh-ukulele', 'en-guitar', 'en-ukulele'].map((sc) => [sc, sensitivity(sc)]));

// ---------------------------------------------------------------- title words vs usable sheets (all 50 results, relevant only)

const WORDS: [string, RegExp][] = [
  ['譜/谱 (sheet)', /譜|谱/],
  ['和弦 (chords)', /和弦/],
  ['教學/教学 (lesson)', /教學|教学/],
  ['彈唱/弹唱 (strum and sing)', /彈唱|弹唱/],
  ['指彈/fingerstyle', /指彈|指弹|fingerstyle/i],
  ['cover', /cover|翻唱/i],
  ['chords', /chords?\b/i],
  ['tab', /\btabs?\b/i],
  ['lesson/tutorial', /lesson|tutorial/i],
  ['easy/beginner/簡單', /easy|beginner|簡單|简单|入門|入门|初學|初学/i],
  ['play along', /play[\s-]?along/i],
];
const relAll = rows.filter((r) => r.relevant);
function wordTable(lang: Lang) {
  const rs = relAll.filter((r) => r.lang === lang);
  const base = { videos: rs.length, usable: rs.filter((r) => usable(r.tier)).length };
  return {
    base,
    words: Object.fromEntries(
      WORDS.map(([name, re]) => {
        const w = rs.filter((r) => re.test(r.title));
        return [name, { videos: w.length, usable: w.filter((r) => usable(r.tier)).length, tier1: w.filter((r) => r.tier === 1).length }];
      }).filter(([, v]) => (v as any).videos >= 5),
    ),
  };
}

// Per search: the earlier hand-read bottom line (hand-verified importable description or comment, or a free
// song-specific link read by hand) against this classifier with shortened links ignored
const earlier = JSON.parse(readFileSync(join(HERE, 'results.json'), 'utf8'));
const perSongVsEarlierHandRead = { both: 0, earlierOnly: [] as string[], classifierOnly: [] as string[], neither: 0 };
for (const sc of earlier.scenarios) {
  const inst = sc.scenario.split('-')[1];
  for (const ps of sc.perSong) {
    const tag = `${ps.song}-${inst}`;
    const old = ps.importableVerified || ps.freeSongSheetLink;
    const now = usable(searchSummary(tag, 'tierNoShortener').best);
    if (old && now) perSongVsEarlierHandRead.both++;
    else if (!old && !now) perSongVsEarlierHandRead.neither++;
    else (old ? perSongVsEarlierHandRead.earlierOnly : perSongVsEarlierHandRead.classifierOnly).push(tag);
  }
}

// ---------------------------------------------------------------- output

const out = {
  generatedFromCache: true,
  note: 'Tiers from the description only (comments not used). Counts are searches (one song x one instrument) unless named videos.',
  coverage: cells('tier'),
  coverageIgnoringShorteners: cells('tierNoShortener'),
  coverageWithoutCrossSongUrlRule: cells('tierNoSharedRule'),
  perSongVsEarlierHandRead,
  perSong,
  songsCoveredByEitherInstrument: perSong.filter((s) => usable(s.guitar) || usable(s.ukulele)).length,
  videoShareTop10: videoShare,
  consistencyWithEarlierHandReadLinks: { ...consistency, disagreements: consistency.disagreements.length },
  precision,
  querySensitivity,
  titleWords: { zh: wordTable('zh'), en: wordTable('en') },
};
writeFileSync(join(HERE, 'coverage-results.json'), JSON.stringify(out, null, 2) + '\n');

for (const [k, c] of Object.entries(out.coverage)) {
  const n = (out.coverageIgnoringShorteners as any)[k];
  const x = (out.coverageWithoutCrossSongUrlRule as any)[k];
  console.log(`${k.padEnd(11)} covered ${c.covered}/${c.searches} (no shorteners ${n.covered}, no shared rule ${x.covered} best ${JSON.stringify(x.bestTier)} med ${x.medianFirstUsableRelRank}) best ${JSON.stringify(c.bestTier)} has ${JSON.stringify(c.hasTier)} firstRel ${c.medianFirstUsableRelRank} firstRaw ${c.medianFirstUsableRawRank} top3 ${c.firstUsableInTop3} none ${c.noUsableInTop10}`);
}
console.log('songs covered by either instrument', out.songsCoveredByEitherInstrument);
console.log('vs earlier hand read', JSON.stringify(perSongVsEarlierHandRead));
console.log('videos', JSON.stringify(videoShare));
console.log('consistency', JSON.stringify(out.consistencyWithEarlierHandReadLinks));
for (const d of consistency.disagreements) console.log('  ', d);
console.log('precision', JSON.stringify(precision));
console.log('sensitivity', JSON.stringify(querySensitivity, null, 1));
console.log('words', JSON.stringify(out.titleWords, null, 1));

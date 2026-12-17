/**
 * Analysis step: reads only the on-disk cache written by fetch.ts (no API calls, no quota).
 *
 *   pnpm exec tsx docs/research/chord-sheet-sources/analyze.ts                 # aggregate tables → results.json
 *   pnpm exec tsx docs/research/chord-sheet-sources/analyze.ts --dump <dir>    # per-video detail for hand checks
 *
 * The --dump output contains description excerpts (possibly lyrics) and must stay outside the repo.
 * results.json holds only counts, video IDs and chord-name heads (no description text).
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { INSTRUMENTS, SONGS, type Instrument, type Lang, type Song } from './songs';
import { analyzeChords, classifyLinks, importable, isShort, isoSeconds, relevance, SITE_MENTION_RE, type ChordReport, type LinkInfo } from './detect';
import { CACHE_DIR, cachedVideos, commentArgs, readCached, requireCached, searchArgs } from './fetch';

/** Link classes that may hold a free sheet (not paid, not an opaque shortener) */
const FREE = ['chord_library', 'file', 'creator_site'];
const HERE = dirname(fileURLToPath(import.meta.url));
const TOP = 10;
const dumpIdx = process.argv.indexOf('--dump');
const DUMP = dumpIdx >= 0 ? process.argv[dumpIdx + 1] : undefined;

interface CommentResult { fetched: boolean; disabled: boolean; best: ChordReport | null; bestByCreator: boolean; creatorComments: number }

interface VideoRow {
  tag: string; lang: Lang; inst: Instrument; song: string; rank: number; id: string; title: string; channel: string; channelId: string;
  short: boolean; relevant: boolean; desc: ChordReport; links: LinkInfo[]; siteMention: boolean; comments: CommentResult | null; relRank: number | null;
}

function commentResult(v: any): CommentResult | null {
  const body = readCached('commentThreads', commentArgs(v.id));
  if (body === undefined) return null;
  const reason = body?.error?.errors?.[0]?.reason;
  if (reason) return { fetched: true, disabled: reason === 'commentsDisabled', best: null, bestByCreator: false, creatorComments: 0 };
  let best: ChordReport | null = null;
  let bestByCreator = false;
  let creatorComments = 0;
  const rankCls = (r: ChordReport | null) => (r ? ['none', 'list', 'progression', 'sheet_lyrics'].indexOf(r.cls) * 1000 + r.chordTokens : -1);
  for (const t of body.items ?? []) {
    const s = t.snippet?.topLevelComment?.snippet ?? {};
    const byCreator = s.authorChannelId?.value === v.snippet?.channelId;
    if (byCreator) creatorComments++;
    const r = analyzeChords(s.textOriginal ?? s.textDisplay ?? '');
    if (rankCls(r) > rankCls(best)) { best = r; bestByCreator = byCreator; }
  }
  return { fetched: true, disabled: false, best, bestByCreator, creatorComments };
}

const rows: VideoRow[] = [];
const dump: string[] = [];
for (const song of SONGS) {
  for (const inst of INSTRUMENTS) {
    const tag = `${song.id}-${inst}`;
    // never fetch: a missing search or videos entry stops the run (comments are optional beyond the top 5)
    const search = requireCached('search', searchArgs(song, inst));
    const ids: string[] = (search.items ?? []).map((it: any) => it.id?.videoId).filter(Boolean);
    const details = cachedVideos(ids, true);
    let relRank = 0;
    ids.forEach((id, rank) => {
      const v = details.get(id);
      if (!v) return;
      const title = v.snippet?.title ?? '';
      const description = v.snippet?.description ?? '';
      const rel = relevance(song, inst, title, description);
      const row: VideoRow = {
        tag, lang: song.lang, inst, song: song.id, rank, id, title, channel: v.snippet?.channelTitle ?? '', channelId: v.snippet?.channelId ?? '',
        short: isShort(title, description, isoSeconds(v.contentDetails?.duration)), relevant: rel.relevant,
        desc: analyzeChords(description), links: classifyLinks(description), siteMention: SITE_MENTION_RE.test(description),
        comments: commentResult(v), relRank: rel.relevant ? relRank++ : null,
      };
      rows.push(row);
      if (DUMP) {
        const lines = description.split(/\r?\n/);
        const chordLines = row.desc.lineIdx.slice(0, 12).map((i) => `    | ${lines[i]}${lines[i + 1] !== undefined ? `\n    > ${lines[i + 1]}` : ''}`);
        dump.push(
          `### ${tag} #${rank} ${id} rel=${row.relevant} relRank=${row.relRank} short=${row.short}\n  T: ${title}\n  C: ${row.channel}\n  D: ${description.slice(0, 220).replace(/\s+/g, ' ')}\n` +
          `  desc=${row.desc.cls} fmt=${row.desc.formats.join(',')} head=${row.desc.head.join(' ')} capo=${row.desc.capo} key=${row.desc.key} numeric=${row.desc.numericLines}\n` +
          (chordLines.length ? chordLines.join('\n') + '\n' : '') +
          `  links=${row.links.map((l) => `${l.cls}:${l.host}`).join(' ')}\n  comments=${row.comments ? `${row.comments.best?.cls ?? '-'} creator=${row.comments.bestByCreator} head=${row.comments.best?.head.join(' ') ?? ''}` : 'n/a'}\n`,
        );
      }
    });
  }
}

if (DUMP) {
  mkdirSync(DUMP, { recursive: true });
  writeFileSync(join(DUMP, 'videos.txt'), dump.join('\n'));
  writeFileSync(join(DUMP, 'rows.json'), JSON.stringify(rows, null, 1));
}

// ---------------------------------------------------------------- hand labels

interface Labels {
  relevance: Record<string, { tag: string; relevant: boolean; note?: string }>;
  quality: Record<string, { source: 'desc' | 'comment'; cls: 'sheet_lyrics' | 'progression' | 'list' | 'wrong'; correctLooking: boolean; capoOrKey: boolean; note?: string }>;
  /** every relevant top-10 video with a sheet-labelled free-looking link, read by hand (label + URL path only) */
  links: Record<string, { songSpecific: boolean; likelyPaid: boolean; note?: string }>;
}
const labelsPath = join(HERE, 'hand-labels.json');
const labels: Labels | null = existsSync(labelsPath) ? JSON.parse(readFileSync(labelsPath, 'utf8')) : null;

// ---------------------------------------------------------------- aggregate

const pct = (a: number, b: number) => (b ? Math.round((1000 * a) / b) / 10 : 0);
const key = (r: { tag: string; id: string }) => `${r.tag}:${r.id}`;

function scenario(lang: Lang, inst: Instrument) {
  const rs = rows.filter((r) => r.lang === lang && r.inst === inst);
  const top10raw = rs.filter((r) => r.rank < TOP);
  const relTop = rs.filter((r) => r.relRank != null && r.relRank < TOP);
  const withComments = relTop.filter((r) => r.comments?.fetched);
  const chordDesc = relTop.filter((r) => r.desc.cls !== 'none');
  const songs = SONGS.filter((s) => s.lang === lang);
  const has = (r: VideoRow, c: string) => r.links.some((l) => l.cls === c);
  const perSong = songs.map((s) => {
    const mine = relTop.filter((r) => r.song === s.id);
    const descYes = mine.filter((r) => importable(r.desc.cls));
    const commentYes = mine.filter((r) => r.comments?.best && importable(r.comments.best.cls));
    // hand-verified: a heuristic "yes" counts only if the hand label is a full sheet or progression that looks right
    const verified = (r: VideoRow, src: 'desc' | 'comment') => {
      const l = labels?.quality[`${key(r)}:${src}`];
      return l ? (l.cls === 'sheet_lyrics' || l.cls === 'progression') && l.correctLooking : null;
    };
    return {
      song: s.id,
      relevantInTop50: rs.filter((r) => r.song === s.id && r.relevant).length,
      relevantInTop10Raw: top10raw.filter((r) => r.song === s.id && r.relevant).length,
      importableDesc: descYes.length,
      importableComment: commentYes.length,
      importableAny: descYes.length + commentYes.length > 0,
      importableVerified: [...descYes.map((r) => verified(r, 'desc')), ...commentYes.map((r) => verified(r, 'comment'))].some((x) => x === true),
      chordLibraryLink: mine.some((r) => has(r, 'chord_library')),
      // a library link that points at this song (not the site's home page or a song list), read by hand
      songChordLibraryLink: mine.some((r) => has(r, 'chord_library') && labels?.links[key(r)]?.songSpecific),
      sheetLink: mine.some((r) => r.links.some((l) => l.sheet)),
      freeSheetLink: mine.some((r) => r.links.some((l) => l.sheet && FREE.includes(l.cls))),
      paidLink: mine.some((r) => has(r, 'paid')),
      songSheetLink: mine.some((r) => labels?.links[key(r)]?.songSpecific),
      freeSongSheetLink: mine.some((r) => labels?.links[key(r)]?.songSpecific && !labels?.links[key(r)]?.likelyPaid),
    };
  });
  const fmt: Record<string, number> = {};
  for (const r of chordDesc) for (const f of r.desc.formats) fmt[f] = (fmt[f] ?? 0) + 1;
  const hosts: Record<string, number> = {};
  for (const r of relTop) for (const h of new Set(r.links.filter((l) => l.cls === 'chord_library' || l.cls === 'paid' || l.cls === 'file').map((l) => `${l.cls}:${l.host}`))) hosts[h] = (hosts[h] ?? 0) + 1;
  return {
    scenario: `${lang}-${inst}`,
    searches: songs.length,
    results: rs.length,
    relevantShareOfAll: pct(rs.filter((r) => r.relevant).length, rs.length),
    relevantShareOfRawTop10: pct(top10raw.filter((r) => r.relevant).length, top10raw.length),
    shortsShareOfAll: pct(rs.filter((r) => r.short).length, rs.length),
    relevantTop10Videos: relTop.length,
    desc: {
      importable: pct(relTop.filter((r) => importable(r.desc.cls)).length, relTop.length),
      sheetLyrics: pct(relTop.filter((r) => r.desc.cls === 'sheet_lyrics').length, relTop.length),
      progression: pct(relTop.filter((r) => r.desc.cls === 'progression').length, relTop.length),
      listOnly: pct(relTop.filter((r) => r.desc.cls === 'list').length, relTop.length),
      anyChords: pct(chordDesc.length, relTop.length),
      numericOnly: pct(relTop.filter((r) => r.desc.cls === 'none' && r.desc.numericLines > 0).length, relTop.length),
      capoStatedAmongChord: pct(chordDesc.filter((r) => r.desc.capo).length, chordDesc.length),
      keyStatedAmongChord: pct(chordDesc.filter((r) => r.desc.key).length, chordDesc.length),
      formats: fmt,
    },
    comments: {
      videosChecked: withComments.length,
      disabled: withComments.filter((r) => r.comments?.disabled).length,
      importable: pct(withComments.filter((r) => r.comments?.best && importable(r.comments.best.cls)).length, withComments.length),
      importableByCreator: pct(withComments.filter((r) => r.comments?.bestByCreator && r.comments.best && importable(r.comments.best.cls)).length, withComments.length),
      anyChords: pct(withComments.filter((r) => r.comments?.best && r.comments.best.cls !== 'none').length, withComments.length),
      withCreatorComment: pct(withComments.filter((r) => (r.comments?.creatorComments ?? 0) > 0).length, withComments.length),
    },
    links: {
      chordLibrary: pct(relTop.filter((r) => has(r, 'chord_library')).length, relTop.length),
      paid: pct(relTop.filter((r) => has(r, 'paid')).length, relTop.length),
      file: pct(relTop.filter((r) => has(r, 'file')).length, relTop.length),
      shortener: pct(relTop.filter((r) => has(r, 'shortener')).length, relTop.length),
      sheetLabelledAny: pct(relTop.filter((r) => r.links.some((l) => l.sheet)).length, relTop.length),
      sheetLabelledPaid: pct(relTop.filter((r) => r.links.some((l) => l.sheet && l.cls === 'paid')).length, relTop.length),
      sheetLabelledFreeLooking: pct(relTop.filter((r) => r.links.some((l) => l.sheet && FREE.includes(l.cls))).length, relTop.length),
      sheetLabelledShortener: pct(relTop.filter((r) => r.links.some((l) => l.sheet && l.cls === 'shortener')).length, relTop.length),
      siteNamedWithoutLink: pct(relTop.filter((r) => r.siteMention && !has(r, 'chord_library')).length, relTop.length),
      hosts: Object.fromEntries(Object.entries(hosts).sort((a, b) => b[1] - a[1])),
    },
    bottomLine: {
      songsWithImportable: pct(perSong.filter((s) => s.importableAny).length, songs.length),
      songsWithImportableVerified: labels ? pct(perSong.filter((s) => s.importableVerified).length, songs.length) : null,
      songsWithChordLibraryLink: pct(perSong.filter((s) => s.chordLibraryLink).length, songs.length),
      songsWithSongSpecificChordLibraryLinkHand: pct(perSong.filter((s) => s.songChordLibraryLink).length, songs.length),
      songsWithSheetLabelledLink: pct(perSong.filter((s) => s.sheetLink).length, songs.length),
      songsWithFreeLookingSheetLink: pct(perSong.filter((s) => s.freeSheetLink).length, songs.length),
      songsWithPaidLink: pct(perSong.filter((s) => s.paidLink).length, songs.length),
      songsWithSongSpecificSheetLinkHand: pct(perSong.filter((s) => s.songSheetLink).length, songs.length),
      songsWithFreeSongSpecificSheetLinkHand: pct(perSong.filter((s) => s.freeSongSheetLink).length, songs.length),
      songsWithImportableOrFreeSheetLink: pct(perSong.filter((s) => s.importableVerified || s.freeSongSheetLink).length, songs.length),
    },
    relevantVideosWithSongSpecificSheetLinkHand: pct(relTop.filter((r) => labels?.links[key(r)]?.songSpecific).length, relTop.length),
    perSong,
  };
}

const scenarios = (['zh', 'en'] as Lang[]).flatMap((lang) => INSTRUMENTS.map((inst) => scenario(lang, inst)));

// Heuristic relevance vs hand labels
let handCheck: any = null;
if (labels) {
  const entries = Object.entries(labels.relevance);
  let tp = 0, fp = 0, fn = 0, tn = 0;
  for (const [k, l] of entries) {
    const r = rows.find((x) => key(x) === k);
    if (!r) continue;
    if (r.relevant && l.relevant) tp++; else if (r.relevant) fp++; else if (l.relevant) fn++; else tn++;
  }
  const q = Object.entries(labels.quality);
  const qPos = q.filter(([, l]) => true);
  const autoClass = (k: string) => {
    const [tag, id, src] = k.split(':');
    const r = rows.find((x) => x.tag === tag && x.id === id);
    return src === 'desc' ? r?.desc.cls : r?.comments?.best?.cls;
  };
  handCheck = {
    relevance: { labelled: tp + fp + fn + tn, tp, fp, fn, tn, precision: pct(tp, tp + fp), recall: pct(tp, tp + fn) },
    quality: {
      labelled: qPos.length,
      byHandClass: q.reduce<Record<string, number>>((m, [, l]) => ((m[l.cls] = (m[l.cls] ?? 0) + 1), m), {}),
      autoImportableConfirmed: q.filter(([k, l]) => importable(autoClass(k) as any) && (l.cls === 'sheet_lyrics' || l.cls === 'progression') && l.correctLooking).length,
      autoImportable: q.filter(([k]) => importable(autoClass(k) as any)).length,
      capoOrKey: q.filter(([, l]) => l.capoOrKey).length,
    },
  };
}

const descImportable = rows.filter((r) => r.relRank != null && r.relRank < TOP && importable(r.desc.cls));
const descChannels = new Set(descImportable.map((r) => r.channelId)).size;
const importableVideos = rows.filter((r) => r.relRank != null && r.relRank < TOP && (importable(r.desc.cls) || (r.comments?.best && importable(r.comments.best.cls))));
const channelCounts: Record<string, number> = {};
for (const r of importableVideos) channelCounts[r.channelId] = (channelCounts[r.channelId] ?? 0) + 1;
const repeatChannels = Object.values(channelCounts).filter((n) => n >= 2).length;

const ledgerFile = join(CACHE_DIR, 'ledger.json');
const quotaUsed = existsSync(ledgerFile) ? JSON.parse(readFileSync(ledgerFile, 'utf8')).used : null;

const out = {
  generatedFromCache: true,
  quotaUsed,
  importableVideosTop10: importableVideos.length,
  quotaPerImportableVideo: quotaUsed && importableVideos.length ? Math.round(quotaUsed / importableVideos.length) : null,
  channelsWithImportable: Object.keys(channelCounts).length,
  channelsWithImportableInTwoOrMoreSearches: repeatChannels,
  importableDescriptionsTop10: descImportable.length,
  channelsWithImportableDescription: descChannels,
  handCheck,
  scenarios,
};
writeFileSync(join(HERE, 'results.json'), JSON.stringify(out, null, 2) + '\n');

for (const s of scenarios) {
  console.log(`\n== ${s.scenario}: relevant ${s.relevantShareOfAll}% of all, ${s.relevantShareOfRawTop10}% of raw top 10, shorts ${s.shortsShareOfAll}%`);
  console.log(`  desc: ${JSON.stringify(s.desc)}`);
  console.log(`  comments: ${JSON.stringify(s.comments)}`);
  console.log(`  links: ${JSON.stringify({ ...s.links, hosts: undefined })}`);
  console.log(`  hosts: ${JSON.stringify(s.links.hosts)}`);
  console.log(`  bottom: ${JSON.stringify(s.bottomLine)}`);
}
console.log(`\nquota ${quotaUsed}, importable (top10 relevant) ${importableVideos.length}, per-video ${out.quotaPerImportableVideo}, channels ${out.channelsWithImportable} (repeat ${repeatChannels})`);
if (handCheck) console.log(`hand check: ${JSON.stringify(handCheck)}`);

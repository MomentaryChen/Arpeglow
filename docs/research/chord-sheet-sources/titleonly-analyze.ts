/**
 * Analysis for the title-only follow-up (see titleonly.ts). Reads two caches, never the network:
 * the title-only searches (TITLEONLY_CACHE_DIR) and the earlier artist-included ones (CACHE_DIR).
 * Writes titleonly-results.json: counts and video IDs only.
 *
 * Song identity of a relevant video (does it teach *this* song?):
 *   other    hand label in hand-labels-titleonly.json: a different song with the same or a
 *            containing title (G.E.M.'s 再見, 再見的時候, Bamboo's Hallelujah, Oasis's Stand By Me...)
 *   unclear  hand label: cannot tell from title and channel
 *   target   otherwise, when the title, channel or description names the song's artist
 *            (or a well-known performer of the same song: Jeff Buckley for Hallelujah)
 *   unnamed  otherwise: no artist named, so very likely but not confirmed the target
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Instrument, Lang, Song } from './songs';
import { relevance } from './detect';
import { videoTier, type Tier } from './tiers';
import { searchArgs } from './fetch';
import { AMBIGUOUS, CONTROLS, INSTRUMENTS, JOBS, TEMPLATES, TITLE_CACHE, TITLE_SONGS, needCache, titleQuery, titleSearchArgs, videosFrom, type Template } from './titleonly';

const OLD_CACHE = process.env.CACHE_DIR ?? '';
const TOP = 10;
const arg = (n: string) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : undefined);

/** Names that identify the song: its artist, and famous performers of the same song */
const TARGET_NAMES: Record<string, string[]> = {
  zh01: ['周杰倫', '周杰伦', 'jay chou', 'jaychou', '周董'],
  zh07: ['張震嶽', '张震岳', 'a-yue', 'a yue', 'ayue', '阿嶽'],
  zh06: ['田馥甄', 'hebe', '我的少女時代', '我的少女时代', 'our times'],
  zh03: ['告五人', 'accusefive', 'accuse five'],
  zh02: ['五月天', 'mayday'],
  en03: ['ed sheeran', 'sheeran'],
  en05: ['leonard cohen', 'cohen', 'jeff buckley', 'buckley', 'rufus wainwright', 'wainwright', 'pentatonix', 'alexandra burke', 'john cale', 'k.d. lang', 'kd lang', 'kate voegele', 'shrek'],
  en02: ['beatles', 'mccartney'],
  en06: ['ben e. king', 'ben e king', 'ben e.king', 'ben king', 'john lennon'],
  en01: ['oasis'],
};

export type Identity = 'target' | 'unnamed' | 'other' | 'unclear';
const HAND = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'hand-labels-titleonly.json'), 'utf8')) as {
  labels: Record<string, Record<string, { label: 'other' | 'unclear'; note: string }>>;
};

function identity(song: Song, v: any): Identity {
  const h = HAND.labels[song.id]?.[v.id];
  if (h) return h.label;
  const text = `${v.snippet?.title ?? ''}\n${v.snippet?.channelTitle ?? ''}\n${(v.snippet?.description ?? '').slice(0, 1500)}`.normalize('NFKC').toLowerCase();
  return TARGET_NAMES[song.id].some((n) => text.includes(n)) ? 'target' : 'unnamed';
}

interface Row { id: string; rank: number; relRank: number | null; tier: Tier | null; identity: Identity }

function rowsOf(dir: string, args: Record<string, string>, song: Song, inst: Instrument): Row[] {
  const ids: string[] = (needCache(dir, 'search', args).items ?? []).map((it: any) => it.id?.videoId).filter(Boolean);
  const details = videosFrom(dir, ids);
  let rel = 0;
  const out: Row[] = [];
  ids.forEach((id, rank) => {
    const v = details.get(id);
    if (!v) return;
    const r = relevance(song, inst, v.snippet?.title ?? '', v.snippet?.description ?? '');
    // tiers without the cross-song URL rule: one product search cannot apply it
    out.push({ id, rank, relRank: r.relevant ? rel++ : null, tier: videoTier(song, v.snippet?.description ?? '').tier, identity: identity(song, v) });
  });
  return out;
}

const usable = (t: Tier | null) => t != null && t <= 3;
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

function summary(rows: Row[]) {
  const top = rows.filter((r) => r.relRank != null && r.relRank < TOP);
  const best = (rs: Row[]) => rs.reduce<Tier | null>((b, r) => (r.tier != null && (b == null || r.tier < b) ? r.tier : b), null);
  const first = (ok: (r: Row) => boolean) => {
    const f = top.find((r) => usable(r.tier) && ok(r));
    return f ? f.relRank! + 1 : null;
  };
  const notOther = (r: Row) => r.identity !== 'other' && r.identity !== 'unclear';
  const count = (k: Identity) => top.filter((r) => r.identity === k).length;
  return {
    results: rows.length,
    relevantTop10: top.length,
    relevantInRawTop10: rows.filter((r) => r.rank < TOP && r.relRank != null).length,
    // relevant and not hand-labelled as another song (the relevance check is a substring match)
    relevantRightInRawTop10: rows.filter((r) => r.rank < TOP && r.relRank != null && r.identity !== 'other' && r.identity !== 'unclear').length,
    identity: { target: count('target'), unnamed: count('unnamed'), other: count('other'), unclear: count('unclear') },
    best: best(top),
    bestRightSong: best(top.filter(notOther)),
    bestConfirmed: best(top.filter((r) => r.identity === 'target')),
    tierVideos: { 1: top.filter((r) => r.tier === 1).length, 2: top.filter((r) => r.tier === 2).length, 3: top.filter((r) => r.tier === 3).length, 4: top.filter((r) => r.tier === 4).length },
    usableVideos: top.filter((r) => usable(r.tier)).length,
    usableOtherSong: top.filter((r) => usable(r.tier) && !notOther(r)).length,
    firstUsable: first(() => true),
    firstUsableRightSong: first(notOther),
    top10Ids: top.map((r) => r.id),
  };
}
type Summary = ReturnType<typeof summary>;

const overlap = (a: string[], b: string[]) => a.filter((x) => b.includes(x)).length;

function cellStats(ss: Summary[]) {
  const c = (f: (s: Summary) => boolean) => ss.filter(f).length;
  return {
    searches: ss.length,
    covered: c((s) => usable(s.best)),
    coveredRightSong: c((s) => usable(s.bestRightSong)),
    coveredConfirmed: c((s) => usable(s.bestConfirmed)),
    bestTier: { 1: c((s) => s.best === 1), 2: c((s) => s.best === 2), 3: c((s) => s.best === 3), paidOnly: c((s) => s.best === 4), nothing: c((s) => s.best == null) },
    medianFirstUsable: median(ss.map((s) => s.firstUsable).filter((x): x is number => x != null)),
    firstUsableInTop3: c((s) => s.firstUsable != null && s.firstUsable <= 3),
    usableVideos: ss.reduce((a, s) => a + s.usableVideos, 0),
    relevantTop10: ss.reduce((a, s) => a + s.relevantTop10, 0),
    relevantInRawTop10: ss.reduce((a, s) => a + s.relevantInRawTop10, 0),
    relevantRightInRawTop10: ss.reduce((a, s) => a + s.relevantRightInRawTop10, 0),
    otherSong: ss.reduce((a, s) => a + s.identity.other, 0),
    unclear: ss.reduce((a, s) => a + s.identity.unclear, 0),
    unnamed: ss.reduce((a, s) => a + s.identity.unnamed, 0),
    target: ss.reduce((a, s) => a + s.identity.target, 0),
  };
}

export function analyze(here: string) {
  if (!OLD_CACHE) throw new Error('Set CACHE_DIR to the earlier study cache (read only)');
  const neu = new Map<string, Summary>();
  const old = new Map<string, Summary>();
  for (const j of JOBS) neu.set(j.tag, summary(rowsOf(TITLE_CACHE, titleSearchArgs(j.song, j.inst, j.t), j.song, j.inst)));
  for (const s of TITLE_SONGS) for (const inst of INSTRUMENTS) old.set(`${s.id}-${inst}`, summary(rowsOf(OLD_CACHE, searchArgs(s, inst), s, inst)));

  const modes = (['zh', 'en'] as Lang[]).flatMap((lang) => INSTRUMENTS.map((inst) => ({ lang, inst, key: `${lang}-${inst}` })));
  const songsOf = (lang: Lang | null, set?: string[]) => TITLE_SONGS.filter((s) => (!lang || s.lang === lang) && (!set || set.includes(s.id)));

  const perSearch = Object.fromEntries(
    TITLE_SONGS.flatMap((s) =>
      INSTRUMENTS.map((inst) => {
        const base = `${s.id}-${inst}`;
        const o = old.get(base)!;
        const a = neu.get(`${base}-A`)!;
        const b = neu.get(`${base}-B`)!;
        const strip = ({ top10Ids, ...rest }: Summary) => rest;
        return [base, {
          song: s.id, ambiguous: AMBIGUOUS.includes(s.id),
          queries: { A: titleQuery(s, inst, 'A'), B: titleQuery(s, inst, 'B') },
          earlier: strip(o), A: strip(a), B: strip(b),
          top10Overlap: { AvsEarlier: overlap(a.top10Ids, o.top10Ids), BvsEarlier: overlap(b.top10Ids, o.top10Ids), AvsB: overlap(a.top10Ids, b.top10Ids) },
          top10Ids: { earlier: o.top10Ids, A: a.top10Ids, B: b.top10Ids },
        }];
      }),
    ),
  );

  const byMode = Object.fromEntries(
    modes.map(({ lang, inst, key }) => {
      const ss = songsOf(lang);
      const pick = (src: 'earlier' | Template) => ss.map((s) => (src === 'earlier' ? old.get(`${s.id}-${inst}`)! : neu.get(`${s.id}-${inst}-${src}`)!));
      // per-song comparison of A and B: covered first, then first usable position, then usable count
      const h2h = { A: 0, B: 0, tie: 0, detail: {} as Record<string, string> };
      for (const s of ss) {
        const a = neu.get(`${s.id}-${inst}-A`)!;
        const b = neu.get(`${s.id}-${inst}-B`)!;
        const score = (x: Summary) => [usable(x.bestRightSong) ? 1 : 0, -(x.firstUsableRightSong ?? 99), x.usableVideos - x.usableOtherSong];
        const [sa, sb] = [score(a), score(b)];
        const i = sa.findIndex((v, k) => v !== sb[k]);
        const w = i < 0 ? 'tie' : sa[i] > sb[i] ? 'A' : 'B';
        h2h[w]++;
        h2h.detail[s.id] = w;
      }
      return [key, { earlier: cellStats(pick('earlier')), A: cellStats(pick('A')), B: cellStats(pick('B')), headToHead: h2h }];
    }),
  );

  const group = (ids: string[]) => {
    const ss = songsOf(null, ids);
    const take = (src: 'earlier' | Template) => ss.flatMap((s) => INSTRUMENTS.map((inst) => (src === 'earlier' ? old.get(`${s.id}-${inst}`)! : neu.get(`${s.id}-${inst}-${src}`)!)));
    return { earlier: cellStats(take('earlier')), A: cellStats(take('A')), B: cellStats(take('B')) };
  };

  const out = {
    generatedFromCache: true,
    note: 'Title-only queries (no artist, no regionCode/relevanceLanguage) vs the earlier artist-included queries for the same songs. Top 10 relevant results. Tiers without the cross-song URL rule. Counts and video IDs only.',
    quota: JSON.parse(readFileSync(join(TITLE_CACHE, 'ledger.json'), 'utf8')).used,
    templates: Object.fromEntries(modes.map(({ lang, inst, key }) => [key, { A: titleQuery({ title: '<title>', lang } as Song, inst, 'A'), B: titleQuery({ title: '<title>', lang } as Song, inst, 'B') }])),
    byMode,
    ambiguous: group(AMBIGUOUS),
    controls: group(CONTROLS),
    all: group([...AMBIGUOUS, ...CONTROLS]),
    perSearch,
  };
  writeFileSync(join(here, 'titleonly-results.json'), JSON.stringify(out, null, 2) + '\n');

  // console tables
  const line = (k: string, c: any) => `${k.padEnd(22)} cov ${c.covered}/${c.searches} right ${c.coveredRightSong} conf ${c.coveredConfirmed} best ${JSON.stringify(c.bestTier)} med ${c.medianFirstUsable} top3 ${c.firstUsableInTop3} usable ${c.usableVideos} rel ${c.relevantTop10} rawRel ${c.relevantInRawTop10} rawRight ${c.relevantRightInRawTop10} T/U/O/? ${c.target}/${c.unnamed}/${c.otherSong}/${c.unclear}`;
  for (const [k, m] of Object.entries<any>(byMode)) {
    for (const src of ['earlier', 'A', 'B']) console.log(line(`${k} ${src}`, m[src]));
    console.log(`   h2h A ${m.headToHead.A} B ${m.headToHead.B} tie ${m.headToHead.tie} ${JSON.stringify(m.headToHead.detail)}`);
  }
  for (const g of ['ambiguous', 'controls', 'all'] as const) for (const src of ['earlier', 'A', 'B']) console.log(line(`${g} ${src}`, (out as any)[g][src]));
  for (const [k, p] of Object.entries<any>(perSearch)) {
    const f = (x: any) => `b${x.best ?? '-'}/${x.bestRightSong ?? '-'} f${x.firstUsable ?? '-'} u${x.usableVideos} o${x.identity.other}${x.identity.unclear ? '?' + x.identity.unclear : ''} n${x.identity.unnamed}`;
    console.log(`${k.padEnd(13)} old ${f(p.earlier)} | A ${f(p.A)} | B ${f(p.B)} | ov A/old ${p.top10Overlap.AvsEarlier} B/old ${p.top10Overlap.BvsEarlier} A/B ${p.top10Overlap.AvsB}`);
  }

  const dump = arg('--dump');
  if (dump) {
    // titles for hand labelling, outside the repository
    mkdirSync(dump, { recursive: true });
    const lines: string[] = [];
    const add = (src: string, dir: string, args: Record<string, string>, song: Song, inst: Instrument) => {
      const ids: string[] = (needCache(dir, 'search', args).items ?? []).map((it: any) => it.id?.videoId).filter(Boolean);
      const d = videosFrom(dir, ids);
      for (const r of rowsOf(dir, args, song, inst)) if (r.relRank != null && r.relRank < TOP) {
        const v = d.get(r.id);
        lines.push(`${song.id}\t${inst}\t${src}\t${r.relRank + 1}\t${r.identity}\tT${r.tier ?? '-'}\t${r.id}\t${v.snippet.channelTitle}\t${v.snippet.title}`);
      }
    };
    for (const s of TITLE_SONGS) for (const inst of INSTRUMENTS) {
      add('old', OLD_CACHE, searchArgs(s, inst), s, inst);
      for (const t of TEMPLATES) add(t, TITLE_CACHE, titleSearchArgs(s, inst, t), s, inst);
    }
    writeFileSync(join(dump, 'top10.tsv'), lines.join('\n'));
    console.log(`dump: ${lines.length} rows`);
  }
}

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { detectLicense, extractLinks, mentionsMidi } from './links.js';

describe('extractLinks', () => {
  test('典型影片說明：分類 MIDI / 下載 / 其他，並依種類排序', () => {
    const desc = [
      'Piano tutorial of my favourite song!',
      '',
      'Follow me on Instagram: https://instagram.com/someone',
      'Sheet music: https://drive.google.com/file/d/abc123/view',
      'MIDI: https://www.mediafire.com/file/xyz/song.mid/file',
      'Support me → https://www.patreon.com/someone',
      'https://youtu.be/dQw4w9WgXcQ',
    ].join('\n');
    const links = extractLinks(desc);
    assert.deepEqual(
      links.map((l) => [l.host, l.kind]),
      [
        ['mediafire.com', 'midi'],
        ['drive.google.com', 'download'],
        ['patreon.com', 'download'],
        ['instagram.com', 'other'],
      ],
    );
    const midi = links[0];
    assert.equal(midi.url, 'https://www.mediafire.com/file/xyz/song.mid/file');
    assert.equal(midi.label, 'MIDI');
    assert.equal(midi.trusted, false);
  });

  test('YouTube 自己的連結不列入', () => {
    const links = extractLinks('https://www.youtube.com/watch?v=dQw4w9WgXcQ\nhttps://youtu.be/dQw4w9WgXcQ');
    assert.deepEqual(links, []);
  });

  test('MIDI 分享站與 .mid / .midi 結尾的網址視為 MIDI', () => {
    const links = extractLinks(
      ['https://musescore.com/user/1/scores/2', 'https://example.com/files/song.midi', 'https://cdn.example.com/a.mid?dl=1'].join('\n'),
    );
    assert.ok(links.every((l) => l.kind === 'midi'), JSON.stringify(links));
    assert.equal(links.length, 3);
  });

  test('子網域也比對得到（例如 xxx.bitmidi.com）', () => {
    const [l] = extractLinks('https://cdn.bitmidi.com/x');
    assert.equal(l.kind, 'midi');
  });

  test('「MIDI ↓」寫在上一行時，參考上一行判斷並當作 label', () => {
    const [l] = extractLinks('MIDI download ↓\nhttps://drive.google.com/file/d/abc/view');
    assert.equal(l.kind, 'midi');
    assert.equal(l.label, 'MIDI download');
  });

  test('這一行已有說明時，不受上一行的 MIDI 字眼影響', () => {
    const links = extractLinks('MIDI: https://bitmidi.com/song\nSHEET MUSIC: https://drive.google.com/file/d/abc/view');
    const sheet = links.find((l) => l.host === 'drive.google.com');
    assert.equal(sheet?.kind, 'download');
    assert.equal(sheet?.label, 'SHEET MUSIC');
  });

  test('上一行本身是連結時不拿來當 label', () => {
    const links = extractLinks('https://example.com/a\nhttps://example.com/b');
    assert.deepEqual(
      links.map((l) => l.label),
      ['', ''],
    );
  });

  test('去掉結尾標點、中文括號，並去除重複網址', () => {
    const links = extractLinks('下載（https://mega.nz/file/abc）。\n再一次：https://mega.nz/file/abc.\nhttps://example.com/x!');
    assert.deepEqual(
      links.map((l) => l.url),
      ['https://mega.nz/file/abc', 'https://example.com/x'],
    );
  });

  test('自由授權網站標示 trusted（與連結種類分開判斷）', () => {
    const links = extractLinks(
      ['MIDI: https://www.mutopiaproject.org/ftp/BachJS/BWV846/bwv846.mid', 'Score: https://imslp.org/wiki/Prelude'].join('\n'),
    );
    const mutopia = links.find((l) => l.host === 'mutopiaproject.org');
    const imslp = links.find((l) => l.host === 'imslp.org');
    assert.equal(mutopia?.trusted, true);
    assert.equal(mutopia?.kind, 'midi');
    assert.equal(imslp?.trusted, true);
    assert.equal(imslp?.kind, 'other');
  });

  test('支援 CRLF 換行，label 最多 80 字', () => {
    const long = 'x'.repeat(200);
    const [l] = extractLinks(`intro\r\n${long} https://example.com/a`);
    assert.equal(l.label.length, 80);
  });

  test('沒有連結時回傳空陣列', () => {
    assert.deepEqual(extractLinks(''), []);
    assert.deepEqual(extractLinks('no links here\nmidi in description'), []);
  });
});

describe('mentionsMidi', () => {
  test('偵測 MIDI 字眼', () => {
    for (const t of ['Free MIDI download', 'song.mid', 'midi', 'ミディ ファイル', 'Piano (MIDI)']) {
      assert.equal(mentionsMidi(t), true, t);
    }
  });
  test('不誤判包含 midi 字母的其他單字', () => {
    for (const t of ['amidimension', 'midified', 'middle C', 'pyramid', '']) {
      assert.equal(mentionsMidi(t), false, t);
    }
  });
});

describe('detectLicense', () => {
  test('公有領域', () => {
    for (const t of ['This arrangement is in the Public Domain.', 'public-domain', '本曲為公有領域', 'パブリックドメイン']) {
      assert.equal(detectLicense(t), 'public-domain', t);
    }
  });
  test('Creative Commons', () => {
    for (const t of ['Licensed under Creative Commons Attribution 4.0', 'CC BY 4.0', 'CC-BY-SA', 'CC0', 'released as cc0']) {
      assert.equal(detectLicense(t), 'creative-commons', t);
    }
  });
  test('可自由使用', () => {
    for (const t of ['Feel free to use this MIDI in your videos', 'royalty-free', '歡迎自由使用', '自由にお使いください']) {
      assert.equal(detectLicense(t), 'free-use', t);
    }
  });
  test('「免費下載」不算授權聲明', () => {
    for (const t of ['Free download!', 'free MIDI below', 'All rights reserved', 'ACCESS the file', '']) {
      assert.equal(detectLicense(t), null, t);
    }
  });
  test('同時出現多種時，依 公有領域 → CC → 自由使用 的優先順序', () => {
    assert.equal(detectLicense('Public domain melody, arrangement CC BY'), 'public-domain');
    assert.equal(detectLicense('CC BY — feel free to use'), 'creative-commons');
  });
});

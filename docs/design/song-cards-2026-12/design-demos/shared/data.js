/* Same content for all three directions. Titles are what a learner's own library looks like; nothing here is real user data.
   opening: the first bars, for a thumbnail. piano = [midiPitch, startBeat, lengthBeats, hand] ; tab = [string(1=highest), fret, startBeat];
   chords = chord names per bar. status: 'new' 還沒練 | 'learning' 練習中 | 'known' 熟了. source: 'file' | 'recording' | 'transcription' | 'lesson'.
   best: best accuracy 0-100 or null. sections: mastery per section 0-1 (null = never played). last: days since last practised (null = never). */
window.SONG_DATA = {
  labels: {
    source: { file: '檔案', recording: '錄音', transcription: '轉譜', lesson: '課程' },
    status: { new: '還沒練', learning: '練習中', known: '熟了' },
    kind: { chords: '和弦', tab: 'TAB' },
  },
  piano: {
    name: '鋼琴', page: '練習', actions: ['開 MIDI 檔', '接琴與錄音', '找曲子'],
    songs: [
      { id: 'p1', title: '卡農 Canon in D', source: 'file', status: 'learning', best: 82, last: 0, pinned: true, dur: '3:42', notes: 1204, at: '第 17 小節', sections: [1, .9, .8, .45, .3, .6, null, null],
        opening: [[74,0,2,'R'],[73,2,2,'R'],[71,4,2,'R'],[69,6,2,'R'],[50,0,1,'L'],[57,1,1,'L'],[45,2,1,'L'],[52,3,1,'L'],[47,4,1,'L'],[54,5,1,'L'],[42,6,1,'L'],[49,7,1,'L']] },
      { id: 'p2', title: '入門課程 4：歡樂頌（雙手）', source: 'lesson', status: 'learning', best: 64, last: 1, dur: '0:48', notes: 96, at: '下一課', sections: [.9, .7, .4, null],
        opening: [[64,0,1,'R'],[64,1,1,'R'],[65,2,1,'R'],[67,3,1,'R'],[67,4,1,'R'],[65,5,1,'R'],[64,6,1,'R'],[62,7,1,'R'],[48,0,4,'L'],[43,4,4,'L']] },
      { id: 'p3', title: '月光奏鳴曲 第一樂章', source: 'file', status: 'learning', best: 71, last: 2, dur: '5:58', notes: 2310, at: '第 5 小節', sections: [.8, .5, .2, null, null, null, null, null, null, null],
        opening: [[56,0,.33,'R'],[61,.33,.33,'R'],[64,.67,.33,'R'],[56,1,.33,'R'],[61,1.33,.33,'R'],[64,1.67,.33,'R'],[56,2,.33,'R'],[61,2.33,.33,'R'],[64,2.67,.33,'R'],[56,3,.33,'R'],[61,3.33,.33,'R'],[64,3.67,.33,'R'],[37,0,4,'L'],[49,0,4,'L']] },
      { id: 'p4', title: '小星星變奏曲 主題', source: 'file', status: 'known', best: 97, last: 6, dur: '1:05', notes: 148, sections: [1, 1, .95, 1],
        opening: [[60,0,1,'R'],[60,1,1,'R'],[67,2,1,'R'],[67,3,1,'R'],[69,4,1,'R'],[69,5,1,'R'],[67,6,2,'R'],[48,0,2,'L'],[52,2,2,'L'],[53,4,2,'L'],[52,6,2,'L']] },
      { id: 'p5', title: '我的錄音 12 月 20 日', source: 'recording', status: 'new', best: null, last: null, dur: '2:14', notes: 512, sections: [null, null, null, null],
        opening: [[67,0,1.5,'R'],[69,1.5,.5,'R'],[71,2,2,'R'],[72,4,1,'R'],[71,5,1,'R'],[69,6,2,'R'],[43,0,2,'L'],[50,2,2,'L'],[45,4,2,'L'],[50,6,2,'L']] },
      { id: 'p6', title: '告白氣球（YouTube 轉譜）', source: 'transcription', status: 'new', best: null, last: null, dur: '3:35', notes: 1876, sections: [null, null, null, null, null, null],
        opening: [[70,0,.5,'R'],[72,.5,.5,'R'],[74,1,1,'R'],[77,2,1,'R'],[74,3,1,'R'],[72,4,2,'R'],[70,6,2,'R'],[46,0,4,'L'],[41,4,4,'L']] },
      { id: 'p7', title: '夜曲 Op.9 No.2', source: 'file', status: 'learning', best: 58, last: 9, dur: '4:31', notes: 1942, at: '第 9 小節', sections: [.7, .5, .3, .2, null, null, null, null],
        opening: [[70,0,1,'R'],[79,1,2,'R'],[77,3,.5,'R'],[79,3.5,.5,'R'],[77,4,1.5,'R'],[75,5.5,1.5,'R'],[39,0,.5,'L'],[58,.5,.5,'L'],[55,1,.5,'L'],[39,1.5,.5,'L'],[58,2,.5,'L'],[55,2.5,.5,'L']] },
      { id: 'p8', title: '給愛麗絲', source: 'file', status: 'known', best: 93, last: 14, dur: '2:52', notes: 1102, sections: [1, .9, .9, .85, 1, .9],
        opening: [[76,0,.5,'R'],[75,.5,.5,'R'],[76,1,.5,'R'],[75,1.5,.5,'R'],[76,2,.5,'R'],[71,2.5,.5,'R'],[74,3,.5,'R'],[72,3.5,.5,'R'],[69,4,1,'R'],[45,4,.5,'L'],[52,4.5,.5,'L'],[57,5,.5,'L']] },
      { id: 'p9', title: '入門課程 5：小步舞曲', source: 'lesson', status: 'new', best: null, last: null, dur: '1:10', notes: 180, sections: [null, null, null, null],
        opening: [[74,0,1,'R'],[67,1,.5,'R'],[69,1.5,.5,'R'],[71,2,.5,'R'],[72,2.5,.5,'R'],[74,3,1,'R'],[67,4,1,'R'],[67,5,1,'R'],[55,0,3,'L'],[59,3,3,'L']] },
      { id: 'p10', title: '土耳其進行曲', source: 'file', status: 'new', best: null, last: null, dur: '3:28', notes: 2650, sections: [null, null, null, null, null, null, null],
        opening: [[71,0,.25,'R'],[69,.25,.25,'R'],[68,.5,.25,'R'],[69,.75,.25,'R'],[72,1,1,'R'],[74,2,.25,'R'],[72,2.25,.25,'R'],[71,2.5,.25,'R'],[72,2.75,.25,'R'],[76,3,1,'R'],[45,1,.5,'L'],[52,1.5,.5,'L'],[57,2,.5,'L'],[52,2.5,.5,'L']] },
      { id: 'p11', title: 'River Flows in You（轉譜）', source: 'transcription', status: 'learning', best: 49, last: 4, dur: '3:05', notes: 1530, at: '第 3 小節', sections: [.6, .4, .3, null, null, null],
        opening: [[81,0,.5,'R'],[80,.5,.5,'R'],[81,1,.5,'R'],[80,1.5,.5,'R'],[81,2,.5,'R'],[76,2.5,.5,'R'],[81,3,.5,'R'],[74,3.5,.5,'R'],[42,0,1,'L'],[49,1,1,'L'],[54,2,2,'L']] },
    ],
  },
  guitar: {
    name: '吉他', page: '練習', actions: ['貼上和弦譜', '開 TAB 檔', '找譜'],
    songs: [
      { id: 'g1', title: '小幸運', kind: 'chords', source: 'file', status: 'learning', best: 74, last: 0, pinned: true, key: 'G', capo: 0, bpm: 76, at: '副歌換和弦', sections: [.9, .8, .4, .7], chords: ['G', 'D', 'Em', 'C', 'G', 'D', 'C', 'D'], weak: 'Em → C' },
      { id: 'g2', title: '入門課程 2：Em 與 Am', kind: 'chords', source: 'lesson', status: 'learning', best: 68, last: 1, key: 'Em', capo: 0, bpm: 70, at: '下一課', sections: [.8, .6], chords: ['Em', 'Em', 'Am', 'Am', 'Em', 'Am', 'Em', 'Em'], weak: 'Am → Em' },
      { id: 'g3', title: '愛的羅曼史', kind: 'tab', source: 'file', status: 'learning', best: 61, last: 3, dur: '2:20', at: '第 9 小節', sections: [.9, .7, .3, .2, null, null], opening: [[1,7,0],[2,0,.33],[3,0,.67],[1,7,1],[2,0,1.33],[3,0,1.67],[1,7,2],[2,0,2.33],[3,0,2.67],[6,0,0],[1,5,3],[2,0,3.33],[3,0,3.67],[1,3,4],[2,0,4.33],[3,0,4.67]] },
      { id: 'g4', title: '歡樂頌（示範）', kind: 'tab', source: 'lesson', status: 'known', best: 95, last: 8, dur: '0:40', sections: [1, 1, .9, 1], opening: [[2,0,0],[2,0,1],[2,1,2],[2,3,3],[2,3,4],[2,1,5],[2,0,6],[3,2,7]] },
      { id: 'g5', title: '月亮代表我的心', kind: 'chords', source: 'file', status: 'known', best: 91, last: 12, key: 'C', capo: 0, bpm: 68, sections: [1, .9, .9], chords: ['C', 'Em', 'F', 'G', 'C', 'Am', 'F', 'G'] },
      { id: 'g6', title: '卡農（YouTube 轉譜）', kind: 'tab', source: 'transcription', status: 'new', best: null, last: null, dur: '3:10', sections: [null, null, null, null, null], opening: [[1,2,0],[1,0,2],[2,3,4],[2,2,6],[5,5,0],[6,5,2],[5,2,4],[6,2,6]] },
      { id: 'g7', title: '童話', kind: 'chords', source: 'file', status: 'new', best: null, last: null, key: 'F', capo: 3, bpm: 72, sections: [null, null, null, null], chords: ['D', 'A', 'Bm', 'G', 'D', 'A', 'G', 'A'] },
      { id: 'g8', title: '入門課程 3：G、C、D', kind: 'chords', source: 'lesson', status: 'new', best: null, last: null, key: 'G', capo: 0, bpm: 72, sections: [null, null], chords: ['G', 'G', 'C', 'C', 'D', 'D', 'G', 'G'] },
      { id: 'g9', title: '淚（Lágrima）', kind: 'tab', source: 'file', status: 'new', best: null, last: null, dur: '2:05', sections: [null, null, null, null], opening: [[1,4,0],[2,5,.5],[1,4,1],[1,7,2],[2,9,2.5],[1,7,3],[6,0,0],[4,2,2]] },
    ],
  },
  ukulele: {
    name: '烏克麗麗', page: '練習', actions: ['貼上和弦譜', '開 TAB 檔', '找譜'],
    songs: [
      { id: 'u1', title: '小星星', kind: 'chords', source: 'lesson', status: 'learning', best: 80, last: 0, pinned: true, key: 'C', capo: 0, bpm: 90, at: '第二段', sections: [.9, .6, .8], chords: ['C', 'C', 'F', 'C', 'F', 'C', 'G7', 'C'], lyric: '一閃一閃亮晶晶', weak: 'F → C' },
      { id: 'u2', title: '入門課程 2：C、Am、F', kind: 'chords', source: 'lesson', status: 'learning', best: 66, last: 1, key: 'C', capo: 0, bpm: 80, at: '下一課', sections: [.7, .5], chords: ['C', 'Am', 'F', 'C', 'C', 'Am', 'F', 'C'], weak: 'Am → F' },
      { id: 'u3', title: '茉莉花', kind: 'chords', source: 'file', status: 'known', best: 94, last: 5, key: 'C', capo: 0, bpm: 72, sections: [1, .9, 1], chords: ['C', 'Am', 'C', 'G7', 'C', 'F', 'G7', 'C'], lyric: '好一朵美麗的茉莉花' },
      { id: 'u4', title: '望春風', kind: 'chords', source: 'file', status: 'learning', best: 59, last: 7, key: 'F', capo: 0, bpm: 66, at: '第一段', sections: [.6, .4, null], chords: ['F', 'Dm', 'Bb', 'C7', 'F', 'Dm', 'C7', 'F'], weak: 'Dm → Bb' },
      { id: 'u5', title: '歡樂頌（低音 G）', kind: 'tab', source: 'lesson', status: 'new', best: null, last: null, dur: '0:40', sections: [null, null, null, null], opening: [[1,2,0],[1,2,1],[1,3,2],[1,5,3],[1,5,4],[1,3,5],[1,2,6],[1,0,7]] },
      { id: 'u6', title: '送別', kind: 'chords', source: 'file', status: 'new', best: null, last: null, key: 'C', capo: 0, bpm: 70, sections: [null, null, null], chords: ['C', 'F', 'C', 'G7', 'C', 'F', 'G7', 'C'], lyric: '長亭外 古道邊' },
      { id: 'u7', title: '我的錄音（轉譜）', kind: 'tab', source: 'transcription', status: 'new', best: null, last: null, dur: '1:12', sections: [null, null, null], opening: [[1,0,0],[2,3,1],[2,1,2],[3,2,3],[1,3,4],[1,2,5],[2,3,6]] },
    ],
  },
};

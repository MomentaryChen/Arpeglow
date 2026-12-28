/**
 * 入門課程每一課的曲名、學什麼、曲子從哪裡來（key 是課的 id），與和弦譜的段落名稱。課的內容在 course*.ts。
 * 改這裡的曲名不影響成績：寫進 MIDI 檔、會影響雜湊的曲名另外放在 courseFileTitles.ts。
 */
export default {
  /** 和弦譜裡的段落標籤 */
  verse: '主歌',
  chorus: '副歌',
  lessons: {
    'piano-hot-cross-buns': {
      title: '熱十字麵包 Hot Cross Buns',
      teaches: '右手三個音：Do、Re、Mi，用大拇指、食指、中指',
      source: '英國傳統童謠（18 世紀街頭叫賣歌）',
    },
    'piano-mary': {
      title: '瑪莉有隻小綿羊 Mary Had a Little Lamb',
      teaches: '右手五指位置：手不動，小指彈到 Sol',
      source: '美國傳統童謠（19 世紀）',
    },
    'piano-lightly-row': {
      title: '小蜜蜂 Lightly Row',
      teaches: '換左手：五根手指各管一個音，從小指 Do 到大拇指 Sol',
      source: '德國傳統民謠〈Hänschen klein〉的曲調',
    },
    'piano-frere-jacques': {
      title: '兩隻老虎 Frère Jacques',
      teaches: '兩手輪流：右手彈一句，左手低八度回一句',
      source: '法國傳統輪唱曲（18 世紀）',
    },
    'piano-jingle-bells': {
      title: '聖誕鈴聲 Jingle Bells（副歌）',
      teaches: '兩手一起：右手旋律，左手每小節只按一個長音',
      source: 'James Lord Pierpont（1822–1893），1857 年',
    },
    'piano-twinkle': {
      title: '小星星 Twinkle Twinkle Little Star',
      teaches: '左手換得更快：一小節兩個音；右手小指伸到 La',
      source: '法國傳統曲調〈Ah ! vous dirai-je, maman〉（1761 年刊行）',
    },
    'piano-london-bridge': {
      title: '倫敦鐵橋 London Bridge',
      teaches: '附點節奏，左手一次按兩個音',
      source: '英國傳統童謠（18 世紀）',
    },
    'piano-au-clair': {
      title: '在月光下 Au clair de la lune',
      teaches: 'G 大調的第一個黑鍵 Fa♯，左手把和弦拆開一個一個彈',
      source: '法國傳統民謠（18 世紀）',
    },
    'piano-augustin': {
      title: '當我們同在一起 O du lieber Augustin',
      teaches: '三拍子：左手「蹦、恰、恰」，右手要移位',
      source: '奧地利傳統民謠（17–18 世紀，維也納）',
    },
    'piano-minuet-g': {
      title: 'G 大調小步舞曲 Minuet in G（前半）',
      teaches: '第一首真正的古典小品：左手也有自己的旋律',
      source: 'Christian Petzold（1677–1733），收在《安娜・瑪格達萊娜・巴哈的音樂筆記》（1725 年）',
    },
    'guitar-drunken-sailor': {
      title: '醉水手 Drunken Sailor',
      teaches: '兩個和弦 Em、D，每拍往下刷一下，大多兩小節才換一次',
      source: '英國與愛爾蘭傳統水手歌（19 世紀初）',
    },
    'guitar-london-bridge': {
      title: '倫敦鐵橋 London Bridge',
      teaches: '新和弦 G，和 D 互換，每小節都可能要換',
      source: '英國傳統童謠（18 世紀）',
    },
    'guitar-silent-night': {
      title: '平安夜 Silent Night',
      teaches: '新和弦 C，三拍子慢慢刷',
      source: 'Franz Xaver Gruber（1787–1863）曲，1818 年；英文詞 John Freeman Young（1820–1885）',
    },
    'guitar-red-river-valley': {
      title: '紅河谷 Red River Valley',
      teaches: 'G、C、D 加上「民謠」刷法：下、下上、上下上',
      source: '北美傳統民謠（19 世紀）',
    },
    'guitar-wayfaring-stranger': {
      title: '流浪的異鄉人 Wayfaring Stranger',
      teaches: '新和弦 Am，五個和弦都用上，換成華爾滋刷法',
      source: '美國傳統民謠（19 世紀）',
    },
    'guitar-tab-frere-jacques': {
      title: '兩隻老虎 Frère Jacques',
      teaches: '第一首單音旋律：1 到 4 弦，前三格就夠',
      source: '法國傳統輪唱曲（18 世紀）',
    },
    'guitar-tab-brahms-lullaby': {
      title: '布拉姆斯搖籃曲 Wiegenlied',
      teaches: '三拍子的長旋律，跨到 1 弦第 3 格',
      source: 'Johannes Brahms（1833–1897），作品 49 之 4，1868 年',
    },
    'guitar-tab-greensleeves': {
      title: '綠袖子 Greensleeves',
      teaches: '附點節奏與小調的升記號，低到 4 弦第 2 格',
      source: '英國傳統民謠（16 世紀）',
    },
    'ukulele-mary': {
      title: '瑪莉有隻小綿羊 Mary Had a Little Lamb',
      teaches: '兩個和弦 C、G7，每拍往下刷一下，邊刷邊唱',
      source: '美國傳統童謠；詞 Sarah Josepha Hale（1788–1879），1830 年',
    },
    'ukulele-jingle-bells': {
      title: '聖誕鈴聲 Jingle Bells（副歌）',
      teaches: '新和弦 F，三個和弦唱完一整段副歌',
      source: 'James Lord Pierpont（1822–1893）詞曲，1857 年',
    },
    'ukulele-auld-lang-syne': {
      title: '友誼萬歲 Auld Lang Syne',
      teaches: '新和弦 Am，一小節裡換兩個和弦',
      source: '蘇格蘭傳統曲調；詞 Robert Burns（1759–1796）',
    },
    'ukulele-amazing-grace': {
      title: '奇異恩典 Amazing Grace',
      teaches: '三拍子的華爾滋刷法，把長音唱滿',
      source: '曲調〈New Britain〉（1829 年刊行）；詞 John Newton（1725–1807）',
    },
    'ukulele-mountain': {
      title: "她將翻山越嶺而來 She'll Be Coming 'Round the Mountain",
      teaches: '「民謠」刷法：下、下上、上下上，速度也快一點',
      source: '美國傳統民謠（19 世紀）',
    },
    'ukulele-tab-lightly-row': {
      title: '小蜜蜂 Lightly Row',
      teaches: '第一首單音旋律：只用 2、3 弦也彈得完',
      source: '德國傳統民謠〈Hänschen klein〉的曲調',
    },
    'ukulele-tab-auld-lang-syne': {
      title: '友誼萬歲 Auld Lang Syne',
      teaches: '會唱的歌改用旋律彈：附點節奏，到 1 弦第 5 格',
      source: '蘇格蘭傳統曲調（18 世紀）',
    },
  },
};

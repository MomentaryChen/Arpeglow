/** 使用 YouTube API 服務之前的同意：法律文字，修改時每種語言都要一起改 */
export default {
  terms: <T>(site: (text: string) => T, youtube: (text: string) => T) => ['本站', site('服務條款'), '，以及 ', youtube('YouTube 服務條款')],
  privacy: <T>(site: (text: string) => T, google: (text: string) => T) => ['本站', site('隱私權政策'), '，以及 ', google('Google 隱私權政策')],
  records: '本站會在你的瀏覽器儲存一組匿名 ID，並記錄搜尋與點擊，用於統計使用情況。這個選擇只需要做一次。',
};

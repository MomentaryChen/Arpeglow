export default {
  /** key 是 listenMic.ts 的 MicErrorCode */
  errors: {
    denied: '沒有麥克風權限。請在瀏覽器的網站設定允許麥克風，再按一次。',
    insecure: '開啟麥克風需要 HTTPS（或在本機 localhost）。',
    notFound: '找不到麥克風。',
    unsupported: '這個瀏覽器沒有麥克風輸入。',
    noAudio: '這個瀏覽器的音訊沒辦法啟動，聽不了你彈。',
    other: '無法開啟麥克風。',
  },
};

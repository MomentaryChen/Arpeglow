# 手機 app 版號

網站和手機 app 的版號分開。兩邊釋出的節奏不同，Android 的 `versionCode` 也必須只在 app 真的要換一包時才變大。

## 網站

- 版號在根目錄 `package.json` 的 `version`，變更記在 `CHANGELOG.md`。
- Git tag 是 `vX.Y.Z`（現在是 3.x）。
- 這個 tag **不會** 編 APK，也不要順便改 `mobile/package.json` 或 `mobile/app.json`。

## 手機 app

兩個欄位必須是同一個 `X.Y.Z`：

| 檔案 | 欄位 |
|---|---|
| `mobile/package.json` | `version` |
| `mobile/app.json` | `expo.version` |

現在是 `0.1.0`。功能還沒完成、還沒給人安裝時維持 `0.x`。第一個可以給人安裝的版本再進 `1.0.0`。

要發一包 APK 時：

1. 把上面兩個欄位改成新版號，而且必須比上一包的 `versionCode` 大。
2. 推 tag `mobile-vX.Y.Z`（例如 `mobile-v0.2.0`）。不要用 `v0.2.0`，那是網站的 tag。
3. tag 上的版號必須等於那兩個欄位，否則 `.github/workflows/android-release.yml` 會失敗。

APK 的 version name 就是這個 `X.Y.Z`。Android `versionCode` 是 `主版 × 10000 + 次版 × 100 + 修訂`，所以次版和修訂都要 ≤ 99。`0.1.0` → `100`，`0.2.0` → `200`，`1.0.0` → `10000`。同一個 application id 的 `versionCode` 只能變大。

檔名是 `mobile-X.Y.Z-arm64.apk`（目前只編 arm64-v8a），掛在 GitHub Release `mobile-vX.Y.Z` 上，不掛在網站的 `vX.Y.Z` Release。

**Actions → Android release → Run workflow** 只用 manifest 裡的版號做出 artifact，不發 Release。這個按鈕要等 workflow 檔在 `main` 上才會出現。

## 原生模組

`packages/expo-midi` 是函式庫，自己的 `version`，不跟網站或手機 app 綁在一起。只有模組的 API 變了才改它。

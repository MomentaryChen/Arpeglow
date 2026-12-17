# build context 必須是專案根目錄（pnpm workspaces + 根目錄的 pnpm-lock.yaml）
# docker build -f infra/Dockerfile .

# ---------- build ----------
FROM node:22-alpine AS build
# pnpm 版本跟根目錄 package.json 的 packageManager 一致
ARG PNPM_VERSION=11.22.0
RUN npm install -g pnpm@${PNPM_VERSION}
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/midi-core/package.json packages/midi-core/
COPY packages/expo-midi/package.json packages/expo-midi/
COPY server/package.json server/
COPY web/package.json web/
# lockfile 也列了 mobile（Expo / React Native app），--frozen-lockfile 需要它的 package.json。
# nodeLinker: hoisted 下 --filter 不會縮小安裝範圍，build 階段會裝整個 workspace；
# 這個階段不進最終 image，只影響 build 時間
COPY mobile/package.json mobile/
RUN pnpm install --frozen-lockfile
COPY packages packages
COPY server server
COPY web web
# 只建置 image 會用到的 workspace（expo-midi、mobile 是 App 用的）
RUN pnpm --filter ./packages/midi-core build && pnpm --filter ./server build && pnpm --filter ./web build
# 把後端的 production 相依套件單獨裝到 /prod/server（只有 fastify、pg 等，沒有其他 workspace 的套件）
RUN pnpm --filter ./server deploy --legacy --prod /prod/server

# ---------- runtime ----------
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production \
    PORT=8787 \
    HOST=0.0.0.0
# 只放後端的 production 相依套件（前端已經 build 成靜態檔），image 裡不需要 pnpm
COPY --from=build /prod/server/package.json server/package.json
COPY --from=build /prod/server/node_modules server/node_modules
# server/dist 與 web/dist 必須在同一層，後端會用 ../../web/dist 找前端
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/web/dist web/dist
# schema migration 檔案（app 啟動時自動套用，見 server/src/migrate.ts）
COPY server/migrations server/migrations
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8787/api/health > /dev/null || exit 1
CMD ["node", "server/dist/index.js"]

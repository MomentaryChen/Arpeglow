# build context 必須是專案根目錄（npm workspaces + 根目錄的 package-lock.json）
# docker build -f infra/Dockerfile .

# ---------- build ----------
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/midi-core/package.json packages/midi-core/
COPY packages/expo-midi/package.json packages/expo-midi/
COPY server/package.json server/
COPY web/package.json web/
# lockfile 也列了 mobile（Expo / React Native app），npm ci 需要它的 package.json；
# 但只安裝 image 用得到的 workspace，不裝 React Native、Expo 那一大串
COPY mobile/package.json mobile/
RUN npm ci --workspace packages/midi-core --workspace server --workspace web
COPY packages packages
COPY server server
COPY web web
# 只建置 image 會用到的 workspace（expo-midi、mobile 是 App 用的）
RUN npm run build -w packages/midi-core && npm run build -w server && npm run build -w web

# ---------- runtime ----------
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production \
    PORT=8787 \
    HOST=0.0.0.0
COPY package.json package-lock.json ./
# lockfile 列了所有 workspace，npm ci 需要每個 workspace 的 package.json
COPY packages/midi-core/package.json packages/midi-core/
COPY packages/expo-midi/package.json packages/expo-midi/
COPY server/package.json server/
COPY web/package.json web/
COPY mobile/package.json mobile/
# 只安裝後端的 production 相依套件（前端已經 build 成靜態檔）
RUN npm ci --omit=dev --workspace server && npm cache clean --force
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

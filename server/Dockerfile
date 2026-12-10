FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json src.ts validation.ts uploads.ts videoProcessor.ts videoWorker.ts ./
RUN npm run build && npm prune --omit=dev
FROM node:24-alpine
ENV NODE_ENV=production UPLOAD_DIR=/data/uploads
WORKDIR /app
RUN apk add --no-cache ffmpeg
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
RUN mkdir -p /data/uploads && chown -R node:node /data
USER node
EXPOSE 3001
CMD ["node","dist/src.js"]

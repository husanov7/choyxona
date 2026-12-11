# Bitta konteyner: backend API + yig'ilgan frontend
FROM node:22-alpine AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM node:22-alpine AS api
WORKDIR /api
COPY backend/package*.json ./
RUN npm ci
COPY backend/tsconfig.json ./
COPY backend/src ./src
RUN npm run build

FROM node:22-alpine
WORKDIR /app/backend
ENV NODE_ENV=production
COPY backend/package*.json ./
RUN npm ci --omit=dev
COPY --from=api /api/dist ./dist
COPY backend/migrations ./migrations
COPY --from=web /web/dist /app/frontend/dist
EXPOSE 4000
CMD ["node", "dist/index.js"]

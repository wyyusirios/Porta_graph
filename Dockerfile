# PortaGraph: one container for Render.com (API + built frontend on the same origin).
# Stage 1: build the frontend with Vite.
FROM node:24-bookworm-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# Stage 2: runtime. git is required to read public GitHub repositories.
FROM node:24-bookworm-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends git ca-certificates \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=10000 \
    STATIC_DIR=/app/frontend/dist \
    PORTAGRAPH_DATA_DIR=/app/backend/bd \
    TRUST_PROXY=true \
    COOKIE_SECURE=true \
    RUNNER_ENABLED=false
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY backend/ ./
COPY --from=frontend /app/frontend/dist /app/frontend/dist
RUN mkdir -p /app/backend/bd && chown -R node:node /app/backend/bd
USER node
EXPOSE 10000
CMD ["node", "--use-env-proxy", "server.js"]

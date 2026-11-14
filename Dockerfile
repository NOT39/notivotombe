FROM node:20-alpine AS base
WORKDIR /app
RUN apk add --no-cache python3 make g++ libc6-compat

FROM base AS deps
ENV NODE_ENV=development
COPY package.json package-lock.json* ./
COPY apps/web/package.json ./apps/web/
COPY apps/backend/package.json ./apps/backend/
RUN npm install --include=dev

FROM base AS builder
ARG INTERNAL_API_URL=http://backend:3001
ENV INTERNAL_API_URL=$INTERNAL_API_URL
ARG NEXT_PUBLIC_VIDEO_COMPRESSION_LEVEL=fast
ENV NEXT_PUBLIC_VIDEO_COMPRESSION_LEVEL=$NEXT_PUBLIC_VIDEO_COMPRESSION_LEVEL
ARG NEXT_PUBLIC_VIDEO_COMPRESSION_PRESET=ultrafast
ENV NEXT_PUBLIC_VIDEO_COMPRESSION_PRESET=$NEXT_PUBLIC_VIDEO_COMPRESSION_PRESET
ARG NEXT_PUBLIC_VIDEO_COMPRESSION_CRF=28
ENV NEXT_PUBLIC_VIDEO_COMPRESSION_CRF=$NEXT_PUBLIC_VIDEO_COMPRESSION_CRF
ARG NEXT_PUBLIC_VIDEO_MAX_SIDE=1920
ENV NEXT_PUBLIC_VIDEO_MAX_SIDE=$NEXT_PUBLIC_VIDEO_MAX_SIDE
ARG NEXT_PUBLIC_VIDEO_MAX_FPS=30
ENV NEXT_PUBLIC_VIDEO_MAX_FPS=$NEXT_PUBLIC_VIDEO_MAX_FPS
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NODE_ENV=production
RUN npm --workspace=apps/web run build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

# Hardening: cria diretórios de mídia e aplicação com permissões para o usuário non-root 'node'
RUN mkdir -p /data/media /app && chown -R node:node /data/media /app

USER node

COPY --chown=node:node --from=builder /app/apps/web/.next ./apps/web/.next
COPY --chown=node:node --from=builder /app/apps/web/public ./apps/web/public
COPY --chown=node:node --from=builder /app/node_modules ./node_modules
COPY --chown=node:node --from=builder /app/package.json ./package.json
COPY --chown=node:node --from=builder /app/apps/web/package.json ./apps/web/package.json
COPY --chown=node:node --from=builder /app/apps/backend/package.json ./apps/backend/package.json
COPY --chown=node:node --from=builder /app/scripts ./scripts
COPY --chown=node:node --from=builder /app/migrations ./migrations

EXPOSE 3000
CMD ["npm", "--workspace=apps/web", "run", "start"]

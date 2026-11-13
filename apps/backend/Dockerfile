# ==============================================================================
# Multi-stage Dockerfile para Notivotombe Backend (NestJS)
# ==============================================================================

# 1. Estágio de Build
FROM node:20-alpine AS builder

WORKDIR /app

# Força NODE_ENV como development no build para garantir que compiladores (tsc) sejam instalados
ENV NODE_ENV=development

# Instala ferramentas necessárias para dependências nativas se houver
RUN apk add --no-cache python3 make g++

# Copia manifestos de dependência
COPY package*.json tsconfig.json ./

# Instala dependências (incluindo devDependencies necessárias para compilação)
RUN NODE_ENV=development npm install --include=dev

# Copia código fonte
COPY src ./src

# Compila o TypeScript para a pasta dist
RUN NODE_ENV=development npm run build

# Remove pacotes de desenvolvimento
RUN NODE_ENV=production npm prune --production

# 2. Estágio de Produção (Runner com usuário não-privilegiado)
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3001

# Cria diretórios de app e mídia com permissões adequadas para o usuário non-root 'node'
RUN mkdir -p /data/media /app && chown -R node:node /data/media /app

# Usuário de sistema sem privilégios de root (Alpine Node image default UID 1000)
USER node

# Copia artefatos estritamente necessários do estágio de build
COPY --chown=node:node --from=builder /app/package*.json ./
COPY --chown=node:node --from=builder /app/node_modules ./node_modules
COPY --chown=node:node --from=builder /app/dist ./dist

EXPOSE 3001

# Healthcheck embutido
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3001/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/main.js"]

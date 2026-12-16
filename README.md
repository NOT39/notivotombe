# Notivotombe

[![CI Pipeline](https://github.com/NOT39/notivotombe/actions/workflows/ci.yml/badge.svg)](https://github.com/NOT39/notivotombe/actions/workflows/ci.yml)

Aplicação web full-stack para salas colaborativas de desafios em tempo real, pensada para festas, eventos e dinâmicas em grupo. Participantes entram em uma sala por código, escolhem desafios divididos por categoria e enviam fotos ou vídeos como comprovação para avaliação dos moderadores.

O foco técnico do projeto está em concorrência segura no banco de dados, upload e streaming eficiente de mídia, atualizações em tempo real sem WebSockets dedicados e deploy self-hosted com containers enxutos.

---

## Como funciona na prática

1. Um organizador cria uma sala e recebe um código de acesso (com papéis distintos para administrador, moderador e participante).
2. Os desafios ficam disponíveis em lista, com suporte a desafios individuais ou abertos a múltiplos participantes.
3. Ao assumir um desafio individual, o sistema garante via transação no PostgreSQL que apenas uma pessoa consiga reservá-lo por vez.
4. O participante envia foto ou vídeo pelo navegador (com compressão prévia no cliente antes do upload).
5. Moderadores acompanham a fila de envios em tempo real, aprovam ou rejeitam as provas e podem baixar as mídias da sala em pacote ZIP.
6. Após 24 horas, salas expiradas e seus arquivos em disco são removidos automaticamente.

---

## Decisões técnicas e arquitetura

### Monorepo e stack

```text
notivotombe/
├── apps/
│   ├── web/            # Next.js 14 (App Router), React 18, Tailwind CSS, Lucide Icons
│   └── backend/        # NestJS 12 (REST API, SSE, agendador de limpeza, Auth, DB)
├── migrations/         # Migrations SQL puras (001_initial_schema.sql, 002_challenge_rejections.sql)
├── scripts/            # Utilitários operacionais (migrate.mjs)
├── tests/              # Suíte de testes de integração, unidade e infraestrutura (node:assert)
├── docker-compose.yml  # Stack completa (db, backend, web) com labels Traefik para Coolify
├── Dockerfile          # Build multi-stage do frontend Next.js
└── COOLIFY.md          # Passo a passo de deploy no Coolify
```

### Principais escolhas de engenharia

- **Controle de concorrência (`SELECT ... FOR UPDATE`):** a reserva de desafios individuais roda dentro de transação no PostgreSQL, evitando race conditions quando dois participantes tentam pegar o mesmo desafio simultaneamente.
- **Tempo real via SSE (Server-Sent Events):** em vez de manter um servidor WebSocket separado, o backend NestJS expõe um stream SSE por sala para notificar mudanças de estado, presença e fila de avaliação. No frontend, um proxy em runtime (`/api/[...path]`) encaminha as requisições e o stream para o backend dentro da rede Docker.
- **Pipeline de mídia e validação binária:**
  - Compressão de fotos e vídeos no navegador antes do upload.
  - Tetos configuráveis por ambiente (`MAX_PHOTO_MB=10` e `MAX_VIDEO_MB=100` por padrão, aceitando de 1 a 1024 MB).
  - Inspeção dos magic bytes do arquivo no servidor com `file-type` (extensão e `Content-Type` enviados pelo cliente não são confiáveis).
  - Armazenamento em volume local particionado por sala (`/data/media/rooms/<room_id>/<uuid>.<ext>`), descartando o nome original para evitar path traversal.
  - Streaming de vídeo com suporte a `Accept-Ranges` e resposta `206 Partial Content`.
- **Autenticação e permissões (RBAC):** hash de senhas com `argon2` (Argon2id), tokens JWT assinados com `jose` em cookies `HttpOnly` e controle de acesso por papel (`admin`, `mod`, `player`).
- **Expurgo automático sem sobreposição:** o serviço de limpeza roda em loop controlado a cada `PURGE_INTERVAL_MINUTES` (padrão de 15 minutos) para apagar salas com mais de 24h e seus diretórios de mídia.
- **Testes sem framework pesado na raiz:** os testes em `tests/` usam apenas `node:assert` nativo do Node.js 20, cobrindo schema, autenticação, concorrência, upload, streaming/download e auditoria de infraestrutura (Dockerfiles, non-root, Compose e Traefik).

---

## Pré-requisitos

- Node.js >= 20
- npm >= 10
- Docker e Docker Compose

---

## Rodando o projeto

### Com Docker Compose (ambiente completo)

1. Clone o repositório e crie o arquivo de ambiente:

```bash
git clone https://github.com/NOT39/notivotombe.git
cd notivotombe
cp .env.example .env
```

2. Edite o `.env` definindo pelo menos `POSTGRES_PASSWORD` e um `AUTH_SECRET` forte (ex.: `openssl rand -hex 32`).

3. Suba os containers:

```bash
docker compose up -d --build
```

4. Acesse:
- Frontend: `http://localhost:3000`
- Healthcheck da API: `http://localhost:3001/api/health`

### Desenvolvimento local (hot-reload)

1. Instale as dependências dos workspaces:

```bash
npm ci
```

2. Suba apenas o PostgreSQL pelo Compose:

```bash
docker compose up -d db
```

3. Aplique as migrations:

```bash
export DATABASE_URL="postgres://notivotombe:altere_esta_senha_para_algo_seguro_e_longo@localhost:5432/notivotombe"
npm run db:migrate
```

4. Inicie backend e frontend em terminais separados:

```bash
npm run dev:backend
npm run dev:web
```

---

## Testes e validações

Antes de rodar a suíte de integração completa, é necessário ter um PostgreSQL acessível (com `DATABASE_URL` apontando para ele), rodar as migrations e compilar o backend:

```bash
npm run db:migrate
npm run build:backend
npm run test:all
```

Comandos disponíveis:

```bash
# Auditoria de infraestrutura (Dockerfiles, Compose, Traefik, .env.example, estrutura)
npm run test:infra

# Testes unitários que não dependem de banco de dados
npm run test:purge-interval
npm run test:media-limits
npm run test:compress-media

# Suíte de integração completa (requer PostgreSQL + build do backend)
npm run test:integration

# Lint e build dos workspaces
npm --workspace=apps/web run lint
npm run build:backend
npm run build:web
```

---

## Variáveis de ambiente

As principais variáveis configuradas no `.env.example`:

| Variável | Descrição | Padrão |
| :--- | :--- | :--- |
| `DOMAIN` | Domínio público configurado no Traefik/Coolify | `localhost` |
| `PORT_WEB` | Porta do frontend no host | `3000` |
| `PORT_BACKEND` | Porta do backend no host | `3001` |
| `DATABASE_URL` | String de conexão do PostgreSQL | `postgres://notivotombe:...@db:5432/notivotombe` |
| `AUTH_SECRET` | Chave para assinatura JWT (mínimo 32 caracteres) | — |
| `MEDIA_DIR` | Diretório de armazenamento das mídias | `/data/media` |
| `INTERNAL_API_URL` | URL interna usada pelo proxy do Next.js para falar com o backend | `http://backend:3001` |
| `MAX_PHOTO_MB` | Limite máximo de upload para fotos em MB (1–1024) | `10` |
| `MAX_VIDEO_MB` | Limite máximo de upload para vídeos em MB (1–1024) | `100` |
| `PURGE_INTERVAL_MINUTES` | Intervalo do job de limpeza em minutos (1–1440) | `15` |

---

## Deploy em produção (Coolify)

O `docker-compose.yml` já vem preparado para deploy no Coolify com Traefik nativo, renovação SSL via Let's Encrypt, headers de segurança e isolamento de aliases DNS por `COOLIFY_RESOURCE_UUID` (permitindo rodar produção e staging na mesma VPS sem colisão).

As instruções detalhadas estão em [COOLIFY.md](./COOLIFY.md) e as regras do repositório em [AGENTS.md](./AGENTS.md).

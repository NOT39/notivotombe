# 🕯️ Notivotombe — O Ritual de Provações e Sacrifícios

[![CI Pipeline](https://github.com/NOT39/notivotombe/actions/workflows/ci.yml/badge.svg)](https://github.com/NOT39/notivotombe/actions/workflows/ci.yml)
![Node.js](https://img.shields.io/badge/node.js-20+-68a063?logo=node.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5.4+-3178c6?logo=typescript)
![Next.js](https://img.shields.io/badge/Next.js-14-black?logo=next.js)
![NestJS](https://img.shields.io/badge/NestJS-12-e0234e?logo=nestjs)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-336791?logo=postgresql)
![Docker](https://img.shields.io/badge/Docker-Coolify%20Ready-2496ed?logo=docker)

> *"A câmara foi aberta. O Mestre aguarda o seu tributo, e o altar anseia pelo seu sacrifício."*

**Notivotombe** é uma aplicação web em tempo real desenvolvida para festas e eventos imersivos. O jogo coloca os participantes em uma atmosfera ritualística e sombria, onde realizam desafios físicos e sociais divididos em seções temáticas, submetem provas multimídia e aguardam o veredito dos mestres e moderadores na **Mesa de Sacrifícios**.

---

## ⚡ Destaques do Projeto

- **Atmosfera Visual & Sonora Imersiva:** Design visceral com estética de papel rasgado, marcas de sangue, tipografia ritualística (*Cinzel Decorative* e *Syne*), efeitos sonoros ambientes e transições táteis.
- **Concorrência Atômica com Travas Transacionais:** Desafios individuais contam com travas estritas no PostgreSQL (`SELECT ... FOR UPDATE`), garantindo que apenas um jogador assuma a provação simultaneamente sem risco de *race conditions*.
- **Tempo Real Nativo via WebSockets:** Atualização instantânea de estado da câmara, fila de julgamento, presença de jogadores e encerramento de provações via Socket.IO integrado ao NestJS.
- **Validação Rigorosa de Mídias (Magic Bytes):** Upload seguro de fotos (padrão 10 MB, `MAX_PHOTO_MB`) e vídeos (padrão 100 MB, `MAX_VIDEO_MB`). O navegador comprime a mídia antes do envio. O backend inspeciona o cabeçalho binário (`file-type`), faz streaming com `Accept-Ranges` (HTTP 206) e grava nomes randomizados via `UUIDv4`.
- **Retenção Efêmera & Privacidade:** Expurgo automático de salas, mídias e registros em banco após 24 horas de inatividade através de rotinas agendadas (`@nestjs/schedule`).
- **Arquitetura Self-Host Otimizada para Coolify:** Topologia simplificada com 3 contêineres (`db`, `backend`, `web`), execução estrita como usuário non-root (`node`) e roteamento reverso nativo pelo **Traefik**.

---

## 🏛️ Arquitetura do Sistema

O projeto é estruturado como um monorepo moderno no diretório `apps/`:

```
notivotombe/
├── apps/
│   ├── web/               # Frontend Next.js 14 (App Router, Tailwind CSS, Lucide, Socket.IO)
│   └── backend/           # Backend NestJS v12 (REST API, TombeGateway, PurgeScheduler, Auth, DB)
├── scripts/               # Suíte automatizada de testes (node:assert) e migrações SQL nativas
├── docker-compose.yml     # Orquestração para desenvolvimento e produção (Traefik/Coolify)
├── Dockerfile             # Multi-stage build otimizado para o frontend Next.js
├── COOLIFY.md             # Guia passo a passo de implantação no Coolify
└── AGENTS.md              # Diretrizes técnicas de desenvolvimento e arquitetura
```

### Tecnologias Utilizadas
- **Frontend (`apps/web`):** Next.js 14, React 18, Tailwind CSS, Framer Motion, Socket.IO Client.
- **Backend (`apps/backend`):** NestJS v12, Node.js 20, TypeScript, Socket.IO Gateway, `@nestjs/schedule`, Argon2id e JWT.
- **Banco de Dados:** PostgreSQL 16 Alpine com migrations puras SQL gerenciadas pelo `node-pg`.
- **Infraestrutura:** Docker, Docker Compose, Traefik (via Coolify).

---

## 🚀 Instalação e Execução

### Pré-requisitos
- **Node.js** >= 20.0.0
- **npm** >= 10.0.0
- **Docker** e **Docker Compose** (recomendado para banco e contêineres)

---

### Opção 1: Execução com Docker Compose (Recomendado)

Esta é a maneira mais simples de rodar todo o ambiente idêntico ao de produção:

1. **Clone o repositório:**
   ```bash
   git clone https://github.com/NOT39/notivotombe.git
   cd notivotombe
   ```

2. **Configure as variáveis de ambiente:**
   ```bash
   cp .env.example .env
   ```
   *Edite o `.env` e defina uma senha forte para o banco de dados (`POSTGRES_PASSWORD`) e um segredo aleatório para `AUTH_SECRET`.*

3. **Suba todos os serviços com o Docker Compose:**
   ```bash
   docker compose up -d --build
   ```

4. **Acesse a aplicação:**
   - **Frontend:** [http://localhost:3000](http://localhost:3000)
   - **Backend API:** [http://localhost:3001/api/health](http://localhost:3001/api/health)

---

### Opção 2: Desenvolvimento Local (Workspaces)

Para desenvolver com *hot-reload* em ambos os serviços:

1. **Instale as dependências raiz e dos workspaces:**
   ```bash
   npm ci
   ```

2. **Suba apenas o banco PostgreSQL:**
   ```bash
   docker compose up -d db
   ```

3. **Execute as migrações do banco de dados:**
   ```bash
   export DATABASE_URL="postgres://notivotombe:altere_esta_senha_para_algo_seguro_e_longo@localhost:5432/notivotombe"
   npm run db:migrate
   ```

4. **Inicie os serviços em terminais separados:**
   - **Backend (NestJS v12):**
     ```bash
     npm run dev:backend
     ```
   - **Frontend (Next.js 14):**
     ```bash
     npm run dev:web
     ```

---

## 🧪 Testes e Validação de Infraestrutura

O projeto adota uma política de **zero dependências pesadas de testes na raiz**, utilizando o módulo nativo `node:assert` para execuções ultrarrápidas (< 2 minutos no CI):

```bash
# Executa a auditoria completa de infraestrutura, Dockerfiles e Traefik
npm run test:infra

# Executa os testes de integração (Postgres, NestJS, uploads e concorrência)
npm run test:integration

# Executa todos os testes do projeto
npm run test:all
```

---

## 🔒 Variáveis de Ambiente Principais

| Variável | Descrição | Padrão |
| :--- | :--- | :--- |
| `DOMAIN` | Domínio público gerenciado pelo Coolify/Traefik | `localhost` |
| `PORT_WEB` | Porta do frontend Next.js | `3000` |
| `PORT_BACKEND` | Porta da API NestJS | `3001` |
| `DATABASE_URL` | String de conexão do PostgreSQL | `postgres://user:pass@db:5432/notivotombe` |
| `AUTH_SECRET` | Chave criptográfica para tokens e sessões | *(32+ caracteres)* |
| `MEDIA_DIR` | Diretório no volume Docker para salvar fotos/vídeos | `/data/media` |
| `INTERNAL_API_URL`| URL interna entre contêineres na rede Docker | `http://backend:3001` |

---

## 🌐 Deploy em Produção com Coolify

O Notivotombe foi projetado para deploy com 1 clique no **Coolify** utilizando Traefik nativo:
- Não requer proxies adicionais (Caddy foi descontinuado).
- Possui renovação automática de certificados SSL (Let's Encrypt).
- Suporta reconexão estável e balanceamento de WebSockets via HTTP Upgrade.

Consulte o guia completo em [COOLIFY.md](./COOLIFY.md).

---

## 📜 Diretrizes de Desenvolvimento

Para colaborar com o projeto ou entender as regras de código, concorrência atômica e commits, consulte o [AGENTS.md](./AGENTS.md).

---

## ⚖️ Licença

Projeto privado desenvolvido sob medida para celebrações e rituais temáticos. Todos os direitos reservados.

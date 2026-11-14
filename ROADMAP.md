# Roadmap de Implementação e Backlog Atômico — Notivotombe

## Visão Geral da Arquitetura
Baseado em `pesquisa/evidencias/2026-11-12-arquitetura-selfhost.md` e decisões aprovadas D-01 a D-12:
- **Stack**: Next.js (App Router, Standalone Node runtime) + NestJS v12 (`backend/` com REST API, stream SSE da sala e agendador `PurgeScheduler`) + PostgreSQL 16 + Coolify (Traefik reverse proxy nativo).
- **Monorepo / Estrutura**:
  - `web/`: Aplicação Next.js (Frontend React, Tailwind CSS e proxy rewrites para o backend).
  - `backend/`: Serviço modular NestJS v12 (REST endpoints, autenticação Argon2id, módulos de câmaras, usuários, seções, desafios com trava atômica `FOR UPDATE`, upload/streaming de mídia, SSE da sala e expurgo agendado de 24h).
  - `docker-compose.yml`: Topologia com 3 serviços essenciais (`db`, `backend`, `web`), volumes persistentes (`pgdata`, `media`) e labels Traefik configuradas para deploy no Coolify.
  - `scripts/`: Scripts operacionais e migrações SQL nativas (`migrate.mjs`).
  - `tests/`: Suíte automatizada de testes de integração, infraestrutura e conformidade (`node:assert`).

---

## Backlog Atômico de Tarefas

### Fase 1: Fundação & Scaffolding
- [x] **BE-01**: Scaffolding do projeto backend/monorepo, Docker Compose base (Postgres 16 + redes), configuração de variáveis de ambiente (`.env.example`) e script de healthcheck.
- [x] **FE-01**: Scaffolding da aplicação Next.js (Tailwind CSS, TypeScript, estrutura base de diretórios `web/` com layout e theme).

### Fase 2: Banco de Dados & Autenticação
- [x] **BE-02**: Estrutura do Banco de Dados PostgreSQL (Migrations com Drizzle ou Prisma / pg puro): Tabelas de `rooms`, `users`/`players`, `sections`, `challenges`, `requests`, `media`.
- [x] **BE-03**: Módulo de Autenticação & Sessão (JWT / Cookies `httpOnly` seguros com Argon2id para Admin e identificação de Jogadores conforme D-01).
- [x] **FE-02**: Telas de Entrada: Criar Sala (Admin) e Entrar na Sala (Jogador por código/link) com avisos de termos/idade (D-04).

### Fase 3: Tempo Real & Presença
- [x] **BE-04**: Presença da sala em tempo real. O transporte atual é o stream SSE do NestJS (`GET /api/rooms/:code/events`), no lugar do antigo serviço Socket.IO.
- [x] **FE-03**: Cliente de presença no frontend, com lista de quem está online e status da conexão SSE.

### Fase 4: Gestão da Sala & Desafios
- [x] **BE-05**: Endpoints de Gestão da Sala (Criação de seções, desafios, tipos de desafio, recompensas em texto livre conforme D-09).
- [x] **FE-04**: Painel do Administrador (Criação e edição de seções, desafios, promoção de moderadores).
- [x] **FE-05**: Visão do Jogador (Mural de desafios agrupados por seção, status de disponibilidade).

### Fase 5: Conclusão, Mídia e Moderação
- [x] **BE-06**: Fluxo de Requisição de Desafio e Reserva Atômica (D-02: primeiro que pede bloqueia individualmente; concorrência transacional).
- [x] **BE-07**: Endpoint de Upload de Mídia com validação de bytes mágicos (`file-type`), limites (5MB foto / 50MB vídeo - D-05) e armazenamento em volume local.
- [x] **FE-06**: Modal de Envio de Prova (Upload com progresso e preview / solicitação presencial).
- [x] **FE-07**: Fila de Moderação (Aprovação/Rejeição para Admin e Moderadores; liberação de bloqueio conforme D-03).
- [x] **BE-08**: Ações de Julgamento (Aprovação, Rejeição com bloqueio por sala D-07, Liberação pelo Admin).

### Fase 6: Ciclo de Vida, Expurgo & Fechamento
- [x] **BE-09**: Worker de expurgo (`scripts/expire.mjs`) para limpeza de salas e mídias órfãs após inatividade de 24h (D-06).
- [x] **FE-08**: Tela de Encerramento da Sala e Polimento Final de UX Mobile.
- [x] **BE-10**: Configuração final do Caddyfile, limites de payload (55MB) e auditoria de segurança self-host.
- [x] **BE-11**: Atualização em tempo real do estado da câmara. O cliente não retransmite mais `room:state_change`; os endpoints publicam eventos SSE e a página busca de novo o GET correspondente.
- [x] **FE-09**: Bloqueio de participação em desafios para Mestre e Moderador (`canContest` restrito a `player`).
- [x] **FE-10**: Layout 1:1 dual-column com `SacrificeTablePanel` in-page e formulário colapsável inline.
- [x] **BE-12**: Trava atômica direta na submissão de desafios individuais e desativação de reserva prévia isolada.
- [x] **FE-12**: Unificação de modal único de comprovação, prévia de mídia instantânea e fluxo direto de realização.

---

### Fase 7: Migração para NestJS e Ambiente Coolify (Deploy Nativo Traefik)
- [x] **BE-13**: Scaffolding do serviço NestJS v12 (`backend/`), Dockerfile, integração com PostgreSQL 16 existente e configuração no Docker Compose.
- [x] **BE-14**: Módulo de Autenticação, Gestão de Câmaras e Usuários (`AuthModule`, `RoomsModule`, `UsersModule`) com Argon2id, JWT cookies/bearer e `RolesGuard`.
- [x] **BE-15**: Módulo de Seções, Desafios e Trava Atômica (`ChallengesModule`) com transações atômicas de concorrência (`FOR UPDATE`) e regras de papéis.
- [x] **BE-16**: Módulo de Submissões, Upload de Mídia e Julgamento (`SubmissionsModule`, `MediaModule`) com validação de magic bytes, limites de 5MB/50MB e regras de rejeição/bloqueio.
- [x] **BE-17**: Tempo real da sala e expurgo agendado no NestJS. O transporte atual é SSE (`GET /api/rooms/:code/events`), com isolamento de salas e rotina de expurgo.
- [x] **FE-13**: Integração do Frontend Next.js (`web/`) com o backend NestJS (variáveis de ambiente, rewrites e cliente SSE da sala) e limpeza de rotas legadas.
- [x] **DEVOPS-01**: Hardening e padronização do `docker-compose.yml` para deploy nativo no Coolify (Traefik, labels, volumes de mídia e healthchecks).

---

### Fase 8: Reestruturação do Monorepo (apps/)
- [x] **REORG-01**: Reestruturação das aplicações para o diretório `apps/` (`apps/web` e `apps/backend`), atualização de workspaces no `package.json`, adaptação de Dockerfiles, `docker-compose.yml`, scripts de teste e documentação.
- [x] **DEVOPS-02**: Correção do pipeline de CI/CD (.github/workflows/ci.yml) para a estrutura monorepo apps/
- [x] **REORG-02**: Segregação de testes automatizados na pasta tests/ e preservação de scripts operacionais em scripts/

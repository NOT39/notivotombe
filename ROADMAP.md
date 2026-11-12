# Roadmap de Implementação e Backlog Atômico — Notivotombe

## Visão Geral da Arquitetura
Baseado em `pesquisa/evidencias/2026-11-12-arquitetura-selfhost.md` e decisões aprovadas D-01 a D-12:
- **Stack**: Next.js (App Router, Node runtime) + PostgreSQL 16 + Socket.IO (processo realtime isolado) + Caddy (proxy TLS/upload) + Expirer job.
- **Monorepo / Estrutura**:
  - `web/`: Aplicação Next.js (Frontend React + API Route Handlers REST/Uploads).
  - `realtime/`: Servidor Node.js dedicado com Socket.IO para presença e broadcasts.
  - `scripts/`: Scripts utilitários e rotina de expurgo cron (`expire.mjs`).
  - `docker-compose.yml` e `Caddyfile`: Orquestração de contêineres e proxy reverso.

---

## Backlog Atômico de Tarefas

### Fase 1: Fundação & Scaffolding
- [ ] **BE-01**: Scaffolding do projeto backend/monorepo, Docker Compose base (Postgres 16 + redes), configuração de variáveis de ambiente (`.env.example`) e script de healthcheck.
- [ ] **FE-01**: Scaffolding da aplicação Next.js (Tailwind CSS, TypeScript, estrutura base de diretórios `web/` com layout e theme).

### Fase 2: Banco de Dados & Autenticação
- [ ] **BE-02**: Estrutura do Banco de Dados PostgreSQL (Migrations com Drizzle ou Prisma / pg puro): Tabelas de `rooms`, `users`/`players`, `sections`, `challenges`, `requests`, `media`.
- [ ] **BE-03**: Módulo de Autenticação & Sessão (JWT / Cookies `httpOnly` seguros com Argon2id para Admin e identificação de Jogadores conforme D-01).
- [ ] **FE-02**: Telas de Entrada: Criar Sala (Admin) e Entrar na Sala (Jogador por código/link) com avisos de termos/idade (D-04).

### Fase 3: Tempo Real & Presença
- [ ] **BE-04**: Servidor Realtime (`realtime/` com Socket.IO) conectado ao banco/sessão para salas e presença em tempo real.
- [ ] **FE-03**: Integração do Cliente Socket.IO no Frontend com listagem de jogadores online e status de conexão.

### Fase 4: Gestão da Sala & Desafios
- [ ] **BE-05**: Endpoints de Gestão da Sala (Criação de seções, desafios, tipos de desafio, recompensas em texto livre conforme D-09).
- [ ] **FE-04**: Painel do Administrador (Criação e edição de seções, desafios, promoção de moderadores).
- [ ] **FE-05**: Visão do Jogador (Mural de desafios agrupados por seção, status de disponibilidade).

### Fase 5: Conclusão, Mídia e Moderação
- [ ] **BE-06**: Fluxo de Requisição de Desafio e Reserva Atômica (D-02: primeiro que pede bloqueia individualmente; concorrência transacional).
- [ ] **BE-07**: Endpoint de Upload de Mídia com validação de bytes mágicos (`file-type`), limites (5MB foto / 50MB vídeo - D-05) e armazenamento em volume local.
- [ ] **FE-06**: Modal de Envio de Prova (Upload com progresso e preview / solicitação presencial).
- [ ] **FE-07**: Fila de Moderação (Aprovação/Rejeição para Admin e Moderadores; liberação de bloqueio conforme D-03).
- [ ] **BE-08**: Ações de Julgamento (Aprovação, Rejeição com bloqueio por sala D-07, Liberação pelo Admin).

### Fase 6: Ciclo de Vida, Expurgo & Fechamento
- [ ] **BE-09**: Worker de expurgo (`scripts/expire.mjs`) para limpeza de salas e mídias órfãs após inatividade de 24h (D-06).
- [ ] **FE-08**: Tela de Encerramento da Sala e Polimento Final de UX Mobile.
- [ ] **BE-10**: Configuração final do Caddyfile, limites de payload (55MB) e auditoria de segurança self-host.

# Diretrizes de Desenvolvimento e Regras do Projeto — Notivotombe

Repositório Oficial: `/home/pye/Projetos/notivotombe`

---

## 1. Estrutura do Monorepo e Aplicações (`apps/`)

- Todo código executável das aplicações reside obrigatoriamente dentro do diretório `apps/`:
  - `apps/web/`: Frontend Next.js 14 (App Router, Tailwind CSS, Lucide Icons, Socket.IO client).
  - `apps/backend/`: Backend NestJS v12 (REST API, `TombeGateway` para WebSockets, `PurgeScheduler` com `@nestjs/schedule`, PostgreSQL via `pg`).
- O `package.json` raiz gerencia os workspaces: `["apps/web", "apps/backend"]`.
- Comandos npm com workspace devem utilizar o caminho completo:
  - `npm --workspace=apps/web run lint`
  - `npm --workspace=apps/backend run build`
  - `npm --workspace=apps/web run build`

---

## 2. Topologia de Infraestrutura & Deploy no Coolify

- **Deploy Nativo via Traefik:** O roteamento reverso de HTTP (`/api`) e WebSockets (`/socket.io`) é gerenciado nativamente pelo Traefik do Coolify por meio de labels no `docker-compose.yml`. O Caddy e o arquivo `Caddyfile` foram permanentemente removidos.
- **Topologia de 3 Serviços:**
  - `db`: PostgreSQL 16 Alpine com volume persistente `pgdata`.
  - `backend`: NestJS v12 na porta interna `3001` (com labels Traefik para `/api` e `/socket.io`).
  - `web`: Next.js 14 na porta interna `3000` (com label Traefik para `/`).
- **Eliminação de Serviços Redundantes:** Microsserviços legados externos (`realtime` e `expirer`) foram absorvidos pelo NestJS e não devem ser reintroduzidos.
- **Hardening de Contêineres:** Todo Dockerfile multi-stage deve rodar obrigatoriamente sob usuário não-root (`USER node`) e possuir healthcheck ativo.

---

## 3. Regras de Negócio e Segurança

### 3.1 Concorrência e Travas Atômicas
- Desafios individuais exigem trava atômica transacional no PostgreSQL (`SELECT ... FOR UPDATE`).
- Jamais permitir race conditions em requisições concorrentes de desafios individuais.
- Mestres e Moderadores têm papel de julgamento e criação; a participação em desafios é restrita a `player` (`canContest = false` para admin/mod).

### 3.2 Gestão de Mídias e Armazenamento Efêmero
- **Volume Local:** Arquivos de mídia ficam em volume Docker local dedicado (`media:/data/media`), particionados por sala: `/data/media/rooms/<room_id>/<uuid>.<ext>`.
- **Nomenclatura Defensiva:** O nome original do arquivo é descartado; salva-se apenas com `UUIDv4`, prevenindo directory traversal e colisão.
- **Limites de Upload (variáveis de ambiente):**
  - Fotos: `MAX_PHOTO_MB`, padrão **10 MB**.
  - Vídeos: `MAX_VIDEO_MB`, padrão **100 MB** (streaming com suporte a `Accept-Ranges` e código HTTP 206).
  - O navegador comprime a foto para JPEG e transcodifica todo vídeo para MP4 antes do envio. O backend aplica o teto sobre o arquivo já comprimido.
- **Validação de Magic Bytes:** Obrigatório validar os bytes mágicos do cabeçalho binário via biblioteca `file-type`. Extensões e MIME types enviados pelo cliente são considerados não-confiáveis.
- **Expurgo Automático de 24h:** O `PurgeScheduler` roda a cada hora expurgando fisicamente as pastas de mídia e registros de salas inativas após 24h.

---

## 4. Padrões de Testes e Qualidade

### 4.1 Uso Exclusivo de `node:assert` no Diretório `tests/`
- **Sem Jest/Vitest na Raiz:** Os testes de integração e infraestrutura residem exclusivamente em `tests/` e utilizam scripts `.mjs` nativos com o módulo `node:assert` embutido no Node.js 20+.
- **Segregação de Scripts:** O diretório `scripts/` é reservado exclusivamente para utilitários operacionais (como `migrate.mjs`), enquanto `tests/` abriga todas as suítes de teste automatizado.
- **Motivo:** Zero dependências externas, execução instantânea no CI (< 2 minutos) e ausência de conflitos entre ESM e CommonJS no monorepo.
- **Suítes de Teste Obrigatórias:**
  - `npm run test:infra`: Auditoria de Dockerfiles, docker-compose, Traefik, segregação `tests/`, variáveis e higiene de repositório.
  - `npm run test:integration`: Inicialização do NestJS, conexão Postgres, healthcheck e encerramento gracioso.

---

## 5. Padrões de Git, Commits e CI/CD

1. **Trabalho Exclusivo em Branches:** Desenvolver sempre em branches de feature (`feature/<nome-tarefa>` ou `docs/<nome-tarefa>`), nunca diretamente na `master`.
2. **Trailer Obrigatório em Todos os Commits:**
   ```
   Co-authored-by: OpenBot <335604065+openbotgit[bot]@users.noreply.github.com>
   ```
3. **Pipeline de CI/CD Verde:** Todo PR deve ser aprovado com 100% de sucesso nos 4 jobs do GitHub Actions:
   - `Lint & Code Style`
   - `Infrastructure Audit`
   - `Build Verification`
   - `Integration & Unit Tests`
4. **Proibição Estrita de Merge Automático:** Nenhum agente deve executar o merge de Pull Requests no GitHub (`gh pr merge` é vedado). O ciclo de automação encerra-se na abertura do PR e validação do CI verde. A aprovação e o merge na branch principal são prerrogativas exclusivas do usuário.
5. **Destino Obrigatório de Pull Requests para a Branch `dev`:** Todo e qualquer Pull Request deve ser aberto tendo como branch base/destino a `dev` (nunca diretamente na `master`). A branch `master` é reservada para o ambiente de produção e só recebe alterações promovidas a partir de `dev` sob aprovação expressa do usuário. Cada PR aberto contra `dev` gera automaticamente seu ambiente efêmero de preview no Coolify (`https://pr-{{pr_id}}.preview...`).

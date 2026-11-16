# Guia de Deploy Nativo no Coolify — Notivotombe

Este guia documenta o procedimento completo e padronizado para implantar o **Notivotombe** em qualquer instância do [Coolify](https://coolify.io) utilizando o `docker-compose.yml` nativo com proxy reverso gerenciado via Traefik.

---

## 1. Arquitetura no Coolify

O deploy é composto pelos seguintes containers na rede interna `default` isolada por stack do Docker Compose (sem rede customizada compartilhada, com aliases DNS isolados por `COOLIFY_RESOURCE_UUID`):

1. **`web` (Next.js 14 — `apps/web`):**
   - Roda como usuário sem privilégios (`node`).
   - Escuta na porta interna `3000`.
   - Traefik roteia o tráfego HTTP padrão (`Host: seu-dominio.com`) para este serviço.
   - Aplica migrações idempotentes no startup (`scripts/migrate.mjs`).

2. **`backend` (NestJS 12 — `apps/backend`):**
   - Roda como usuário sem privilégios (`node`).
   - Contexto de build em `./apps/backend`.
   - Escuta na porta interna `3001`.
   - Traefik roteia tráfego com `PathPrefix(/api)` — incluindo o stream SSE — com prioridade elevada (`priority=100`) diretamente para o backend.
   - Persiste fotos e vídeos de desafios no volume Docker nomeado `media`.

3. **`db` (PostgreSQL 16 Alpine):**
   - Banco relacional com persistência no volume Docker `pgdata`.
   - Inicialização com scripts de schema e migrations via `/docker-entrypoint-initdb.d`.
   - Healthcheck ativo com `pg_isready`.

4. **Consolidação Total (Realtime & Expurgo no Backend):**
   - Os antigos serviços `realtime` e `expirer` foram completamente removidos da base de código.
   - O stream SSE da sala e o expurgo agendado (`PurgeScheduler`) operam nativamente dentro do NestJS no serviço `backend`.

---

## 2. Passo a Passo de Deploy no Painel do Coolify

### Passo 1: Criar uma Nova Aplicação
1. Acesse o painel da sua instância Coolify.
2. Navegue até o seu **Project** e selecione o **Environment** desejado (ex.: `Production`).
3. Clique em **+ New Resource** e selecione **Docker Compose**.
4. Conecte o repositório Git do projeto (`notivotombe`) e selecione a branch desejada (ex.: `master` ou `main`).

### Passo 2: Configuração do Compose e Base Directory
1. Em **Base Directory**, configure `/` (raiz do repositório).
2. Em **Docker Compose Location**, mantenha `/docker-compose.yml`.

### Passo 3: Configurar Variáveis de Ambiente (.env)
No painel de **Environment Variables** da aplicação no Coolify, defina as seguintes chaves obrigatórias:

```env
# Identificador único do projeto Docker Compose (opcional; útil em execução local)
# No Coolify, o isolamento de DNS e Traefik usa COOLIFY_RESOURCE_UUID (injetado automaticamente).
COMPOSE_PROJECT_NAME=notivotombe-prod

# Domínio público apontado para o seu servidor Coolify
DOMAIN=tombe.seu-dominio.com

# Segredo de autenticação JWT e criptografia de sessões (mínimo 32 caracteres)
# Pode ser gerado com: openssl rand -hex 32
AUTH_SECRET=sua_chave_secreta_super_segura_com_mais_de_32_caracteres

# Credenciais do banco PostgreSQL
POSTGRES_USER=notivotombe
POSTGRES_DB=notivotombe
POSTGRES_PASSWORD=defina_uma_senha_forte_para_o_postgres

# Diretório e volume de mídias
MEDIA_DIR=/data/media

# Modo de execução (marcar como "Runtime only" na UI do Coolify)
NODE_ENV=production

# Portas no host (em Prod + Staging na mesma VPS, use 0 para porta aleatória ou portas distintas)
PORT_WEB=0
PORT_BACKEND=0

# NÃO defina DATABASE_URL com @db nem INTERNAL_API_URL / BACKEND_URL com http://backend:3001 na UI.
# O docker-compose.yml gera automaticamente os endereços isolados via ${COOLIFY_RESOURCE_UUID:-notivotombe}-db
# e ${COOLIFY_RESOURCE_UUID:-notivotombe}-backend.

# Intervalo do expurgo agendado de câmaras e mídias expiradas, em minutos inteiros (1–1440; padrão: 15)
# Em VPS pequena, aumente para 30 ou 60 para reduzir o consumo de recursos
PURGE_INTERVAL_MINUTES=15

# Tetos de upload de foto e vídeo na comprovação, em MB inteiros (1–1024; padrões: 10 e 100)
MAX_PHOTO_MB=10
MAX_VIDEO_MB=100
```

> **Variável descontinuada:** `PURGE_CRON_INTERVAL` (expressão cron do expurgo) foi substituída por `PURGE_INTERVAL_MINUTES` e é **ignorada** pelo backend. Se ela ainda estiver definida no painel, remova-a e use `PURGE_INTERVAL_MINUTES` com um número inteiro de minutos (1–1440, padrão 15).

### Passo 4: Checklist Obrigatório na UI do Coolify (Rede, Domínio e Isolamento DNS/Traefik)
Para eliminar `504 Gateway Timeout` no primeiro deploy e evitar **round-robin** entre Produção e Staging na mesma VPS, valide estes 4 itens na UI do Coolify antes de clicar em Deploy:
1. **"Connect To Predefined Network" habilitado:** anexa `web` e `backend` à rede `coolify` referenciada por `traefik.docker.network=${COOLIFY_NETWORK:-coolify}`, permitindo que o `coolify-proxy` alcance os containers sem topologia multi-rede customizada.
2. **"Escape special characters in labels?" desabilitado:** obrigatório para que `${COOLIFY_RESOURCE_UUID:-notivotombe}`, `${DOMAIN:-localhost}` e `${COOLIFY_NETWORK:-coolify}` sejam expandidos nas labels do Traefik em vez de ficarem literais (o que causa `504` imediato no primeiro deploy).
3. **Campo "Domains" da UI vazio:** deixe o campo **Domains** do serviço `web` vazio na UI e defina `DOMAIN` apenas nas **Environment Variables** (`DOMAIN=tombe.seu-dominio.com` em Produção; `DOMAIN=staging.seu-dominio.com` em Staging). Isso evita routers concorrentes (`http-0-*` / `https-0-*`) sobre as labels do `docker-compose.yml`.
4. **Sem `DATABASE_URL` / `INTERNAL_API_URL` / `BACKEND_URL` hardcoded com `db`/`backend` na UI e portas isoladas (`PORT_WEB=0` / `PORT_BACKEND=0`):**
   - Remova da UI qualquer `DATABASE_URL` apontando para `@db` e qualquer `INTERNAL_API_URL`/`BACKEND_URL` apontando para `http://backend:3001`. Quando "Connect To Predefined Network" está ativo, nomes genéricos `db` e `backend` colidem no DNS embutido do Docker (`127.0.0.11`) entre Produção e Staging. O `docker-compose.yml` usa aliases isolados `${COOLIFY_RESOURCE_UUID:-notivotombe}-db` e `${COOLIFY_RESOURCE_UUID:-notivotombe}-backend`, além de services/routers/middlewares Traefik prefixados por `COOLIFY_RESOURCE_UUID` (com `.service=` e `loadbalancer.server.port` explícitos e `redirect-https` isolado por container).
   - Defina `PORT_WEB=0` e `PORT_BACKEND=0` (ou portas distintas como `3000`/`3001` vs `3002`/`3003`) para evitar colisão de portas no host.
5. Como as labels de Traefik já estão declaradas no `docker-compose.yml`:
   - O Coolify emitirá e renovará automaticamente certificados SSL via Let's Encrypt.
   - Todas as requisições para `https://tombe.seu-dominio.com/api/*` serão encaminhadas para o `backend` (`priority=100`).
   - O restante da aplicação será entregue pelo `web` (Next.js).

### Passo 5: Deploy
1. Clique em **Deploy**.
2. Acompanhe os logs da build e inicialização.
3. O healthcheck garantirá que o serviço `web` só receba tráfego após o `backend` e o `db` estarem totalmente saudáveis e operacionais.

---

## 3. Verificação Pós-Deploy

Para confirmar a saúde da implantação:

1. **Healthcheck do Backend:**
   ```bash
   curl -i https://tombe.seu-dominio.com/api/health
   # Retorno esperado: HTTP 200 {"status":"ok","database":"connected",...}
   ```

2. **Acesso Web:**
   Acesse `https://tombe.seu-dominio.com` no navegador e verifique a renderização da tela de entrada / criação de sala.

3. **Conexão Realtime:**
   Ao entrar em uma sala de jogo, o badge de presença exibirá status **"Sincronizado"** (verde), indicando que o stream SSE em `/api/rooms/<code>/events` foi estabelecido através do Traefik.

---

## 4. Boas Práticas de Build e Troubleshooting no Coolify

### Configuração de `NODE_ENV` ("Runtime only")
- No painel de **Environment Variables** do Coolify, mantenha `NODE_ENV=production` marcado exclusivamente como **"Runtime only"** (desmarque **"Available at Buildtime"**).
- Quando marcado como build-time, o Coolify injeta `ARG NODE_ENV=...` após cada instrução `FROM` dos Dockerfiles. Caso `NODE_ENV=development` vaze para o `next build`, a geração de páginas estáticas falha.
- Como camada adicional de resiliência, o `Dockerfile` raiz força `ENV NODE_ENV=production` na stage `builder` imediatamente antes do `npm --workspace=apps/web run build`, e o `apps/backend/Dockerfile` define `NODE_ENV` explicitamente em cada etapa de instalação, compilação e prune.

### Erro `504 Gateway Timeout` no Primeiro Deploy
Quando o container `web` já está `Ready` na porta `3000`, mas o Traefik retorna `504 Gateway Timeout`:
1. Confirme que **"Connect To Predefined Network"** está habilitado na aplicação Compose (anexa `web` e `backend` à rede `coolify` usada por `traefik.docker.network=${COOLIFY_NETWORK:-coolify}`). O `docker-compose.yml` usa apenas a rede `default` do stack (sem rede customizada `notivotombe-net`), evitando desync multi-rede com o `coolify-proxy` no primeiro deploy.
2. Desmarque **"Escape special characters in labels?"** na UI do Coolify; se estiver marcado, `${COOLIFY_NETWORK:-coolify}` fica literal nas labels e o Traefik não encontra o container na rede `coolify`.
3. Confirme que `DOMAIN` está definido nas **Environment Variables** e deixe o campo **Domains** da UI do serviço `web` vazio para evitar routers concorrentes (`http-0-*` / `https-0-*`).
4. Caso exista resquício de deploy anterior no proxy, execute **Reload / Restart Proxy** no painel do Coolify antes do deploy.
5. Mantenha `NODE_ENV=production` como **Runtime only** e verifique `PORT_WEB=0`/`PORT_BACKEND=0` (ou portas distintas) caso existam múltiplos ambientes na mesma VPS.

### Isolamento Multi-Ambiente (Produção + Staging na mesma VPS)
Se requisições entre Produção e Staging estiverem alternando (LoadBalancer Round-Robin 50/50) ou o banco/backend responder pelo ambiente errado:
1. Confirme que não há `DATABASE_URL` com `@db` nem `INTERNAL_API_URL`/`BACKEND_URL` com `http://backend:3001` definidos na UI do Coolify. O `docker-compose.yml` isola o DNS interno via `${COOLIFY_RESOURCE_UUID:-notivotombe}-db` e `${COOLIFY_RESOURCE_UUID:-notivotombe}-backend`.
2. Desmarque **"Escape special characters in labels?"** em ambas as aplicações no Coolify para que `${COOLIFY_RESOURCE_UUID:-notivotombe}`, `${DOMAIN:-localhost}` e `${COOLIFY_NETWORK:-coolify}` sejam expandidos nas labels do Traefik.
3. Confirme que `DOMAIN` é distinto entre Produção e Staging, que o campo **Domains** da UI está vazio e que `PORT_WEB=0`/`PORT_BACKEND=0` (ou portas distintas) está configurado.
4. Os routers, middlewares (`redirect-https` isolado por container) e `traefik.http.services.*` explícitos usam `COOLIFY_RESOURCE_UUID` (injetado automaticamente pelo Coolify), garantindo isolamento completo mesmo sem definir `COMPOSE_PROJECT_NAME` manualmente.
5. **Preview Deployments de PR:** nos Preview Deployments automáticos do Coolify, `COOLIFY_RESOURCE_UUID` permanece igual ao da aplicação Staging pai. Sempre que **Connect To Predefined Network** estiver ativo, sobrescreva obrigatoriamente `COOLIFY_RESOURCE_UUID` (ex.: `<uuid-staging>-pr`, ou um identificador distinto por preview caso haja múltiplos PRs simultâneos) e `DOMAIN` nas **Preview Environment Variables** do Coolify para evitar colisão de routers e services Traefik entre Staging e Preview na rede `coolify`.

### Erro 404 em `/_next/static/*` ou `NS_ERROR_CORRUPTED_CONTENT`
Esse sintoma ocorre quando o HTML de um build referencia hashes de CSS/JS de outro build (cache de proxy/CDN, múltiplos containers ativos ou cache de camada Docker desatualizado). Ao identificar 404 em `/_next/static`:
1. Execute um **Redeploy** no Coolify marcando a opção **"Force rebuild without cache"**.
2. Confirme que existe apenas **1 container `web`** ativo servindo a aplicação (evitando mistura de hashes entre instâncias em rolling deploy).
3. Limpe o cache do **CDN ou proxy reverso** (caso utilize camada de cache externa à frente do Traefik).
4. Os arquivos `.dockerignore` na raiz e em `apps/backend` garantem que diretórios locais (`node_modules`, `.next`, `dist`) não contaminem o contexto de build.

> **Nota sobre `next.config.mjs` (`output: 'standalone'`):** O serviço `web` inicia via `npm --workspace=apps/web run start` (`next start`), copiando integralmente `apps/web/.next` (incluindo `.next/static`). O Next.js emite um aviso não-fatal no startup sobre `output: 'standalone'` com `next start`, mas serve os assets estáticos e rotas normalmente.

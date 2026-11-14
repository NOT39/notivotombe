# sse-room-events

## Why

A página da sala busca o estado por REST e, ao mesmo tempo, abre Socket.IO e repete os mesmos GETs a cada 7s. O socket não aplica o payload no estado: qualquer evento chama `refreshAllState()`. A emissão parte do browser (`emitStateChange` → `room:state_change`), então outro cliente só vê a mudança se o autor estiver conectado no socket. O worktree e o PR saem de `origin/dev`.

## Behavior

### ADDED Requirements

### Requirement: Conexão SSE com keep-alive
O sistema SHALL manter um stream `GET /api/rooms/:code/events` autenticado pela sessão (cookie `notivotombe_session` ou `Authorization: Bearer`), recusando token ausente, token inválido, usuário bloqueado, câmara expirada e código de sala diferente do `roomId` da sessão. A resposta SHALL sair com `Content-Type: text/event-stream`, `Cache-Control: no-cache, no-transform`, `Connection: keep-alive`, `Keep-Alive: timeout=60` e `X-Accel-Buffering: no`. Enquanto o stream estiver aberto, o servidor SHALL escrever um comentário `: keep-alive` a cada 15s para o proxy não encerrar a conexão ociosa.

#### Scenario: Recusa sem sessão
- WHEN um cliente abre `/api/rooms/:code/events` sem cookie nem Bearer
- THEN a resposta é 401 e nenhum stream é registrado

#### Scenario: Stream autenticado permanece aberto
- WHEN a sessão é válida e o código da URL é o da câmara da sessão
- THEN a resposta traz os headers de keep-alive e o cliente recebe comentários `: keep-alive` sem um evento de negócio

### Requirement: Registro único de conexões
O sistema SHALL guardar as conexões SSE só em memória, num único `SseConnectionRegistry` do processo (escopo singleton do Nest). O endpoint de conexão registra e remove o stream. Os endpoints que mudam a sala publicam pelo dispatcher, que escreve nesse mesmo registro. Conexões de uma câmara SHALL NOT receber eventos de outra.

#### Scenario: Isolamento entre câmaras
- WHEN um evento é publicado para a câmara A
- THEN só os streams registrados em A recebem o frame, e a câmara B não recebe nada

### Requirement: Dispatcher de eventos no backend
O sistema SHALL publicar cada tipo de evento por um `RoomEventDispatcher` escolhido por um `RoomEventBus`. O frame SHALL ser um único evento SSE `room` com JSON `{ type, roomId, payload }`. `moderation:alert` SHALL ir só para conexões cujo papel é `admin` ou `moderator`. Os demais tipos SHALL ir para todas as conexões da câmara.

#### Scenario: Alerta de moderação não chega ao jogador
- WHEN um jogador cria uma submissão
- THEN a câmara recebe `submission:created` e só admin/moderador recebe `moderation:alert`

### Requirement: Dispatcher de eventos no frontend
O sistema SHALL, com a sala já carregada, entregar cada mensagem SSE a um `RoomSseDispatcher` escolhido pelo `type`. Esse dispatcher SHALL atualizar só o pedaço correspondente, chamando o GET que a página já usa, exceto presença, que não tem GET e vem no payload de `room:presence`.

#### Scenario: Evento de seção não recarrega a página inteira por polling
- WHEN chega `section:created` ou `section:deleted`
- THEN o cliente busca de novo seções e desafios, e não existe intervalo de 7s

### MODIFIED Requirements

### Requirement: Snapshot inicial por REST
A página da sala SHALL continuar, no carregamento, buscando os dados atuais nestes GETs, sem esperar o SSE e sem receber um snapshot da sala no stream:

- `GET /api/auth/me`
- `GET /api/rooms/:code/users`
- `GET /api/rooms/:code/sections`
- `GET /api/rooms/:code/challenges`
- `GET /api/rooms/:code/submissions/pending` quando o papel efetivo é admin ou moderador

Presença online SHALL continuar vindo da conexão, agora pelo SSE, no momento em que o stream entra ou sai.

#### Scenario: Dados visíveis antes do stream
- WHEN a página da sala abre
- THEN as seções, os desafios, os membros e a fila pendente vêm desses GETs, e o SSE não é a fonte desse primeiro estado

### Requirement: Mutação emite no servidor
Depois de persistir com sucesso, o endpoint SHALL publicar o evento. O browser SHALL NOT emitir mais `room:state_change`. O autor da ação MAY atualizar a própria tela com o `onRefresh` que já existe.

- `section:created` — `POST /api/rooms/:code/sections`
- `section:deleted` — `DELETE /api/rooms/:code/sections/:id`
- `challenge:created` — `POST /api/rooms/:code/challenges`
- `challenge:updated` — `DELETE /api/rooms/:code/challenges/:id`, `DELETE .../reserve`, `POST .../unlock-user`
- `submission:created` e `moderation:alert` — `POST /api/rooms/:code/challenges/:id/submissions`
- `submission:reviewed` — `POST /api/rooms/:code/submissions/:id/judge`
- `member:promoted` ou `member:demoted` — `PATCH /api/rooms/:code/users/:userId/role`
- `room:closed` — `DELETE /api/rooms/:code`, publicado antes de apagar a câmara
- `room:purged` — `PurgeService`, no lugar de `TombeGateway.emitRoomPurged`
- `player:joined`, `player:left`, `room:presence` — abertura e fechamento do stream

#### Scenario: Outro cliente vê a seção sem socket
- WHEN um admin cria uma seção e outro membro está no SSE da mesma câmara
- THEN esse membro recebe `section:created` e a UI busca seções e desafios de novo

#### Scenario: Expurgo avisa antes de apagar
- WHEN o ciclo de expurgo remove uma câmara expirada
- THEN os streams dessa câmara recebem `room:purged` antes do `DELETE` no PostgreSQL

### Requirement: Presença e badge
Conectar SHALL autenticar como o handshake atual do gateway (usuário ativo, câmara não expirada, `last_seen_at` atualizado) e publicar presença. Várias abas do mesmo usuário contam como uma presença. O badge SHALL refletir `connecting`, `connected`, `disconnected` e `error` a partir do `EventSource`. Ao reconectar depois de uma queda, a página SHALL repetir o snapshot REST uma vez, para cobrir eventos perdidos no intervalo. Eventos que chegarem enquanto o snapshot inicial ainda não terminou SHALL ser aplicados só depois dele.

#### Scenario: Saída da última aba
- WHEN a última conexão SSE de um usuário fecha
- THEN os demais recebem `player:left` e uma `room:presence` sem esse usuário

### REMOVED Requirements

### Requirement: WebSocket, relay do cliente e polling
O sistema SHALL NOT expor Socket.IO, `POST /api/broadcast` nem o utilitário `notifyRealtime`. O sistema SHALL NOT fazer polling de 7s na sala. O cliente SHALL NOT ter `emitStateChange`.

#### Scenario: Rota de socket some
- WHEN o deploy sobe
- THEN o Traefik do backend roteia só `PathPrefix(/api)` e não há rewrite `/socket.io` no Next

## Contracts

repo: notivotombe
owned paths:
- apps/backend/src/sse/**
- apps/backend/src/gateway/** (remover)
- apps/backend/src/app.module.ts e módulos/services que publicam
- apps/backend/package.json
- apps/web/lib/socket.ts, apps/web/lib/realtime-notify.ts (remover)
- apps/web/lib/sse/**
- página da sala, SacrificeTablePanel, ConnectionBadge, PresenceList, ManagePlayersModal
- apps/web/next.config.mjs, apps/web/package.json
- docker-compose.yml, tests/test-gateway-purge-nestjs.mjs, tests/test-infra.mjs
- menções operacionais de Socket.IO em AGENTS.md, COOLIFY.md, README.md, tests/README.md, ROADMAP.md

interface other slices rely on:
- GETs de snapshot da sala, inalterados
- frame SSE `event: room` / `data: { type, roomId, payload }`
- `RoomEventBus.publish(type, roomId, payload)` para quem persiste a mudança

seams and the tests at them:
- auth, isolamento, presença, moderation:alert, mutação que emite, room:purged: tests/test-gateway-purge-nestjs.mjs
- Traefik sem /socket.io: tests/test-infra.mjs

out of scope:
- empurrar seções, desafios ou fila dentro do payload como fonte de verdade
- ModerationQueueModal e BlockedUsersModal
- sincronizar o registro entre réplicas

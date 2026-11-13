# Validação — media-upload-limits

Instância: backend NestJS em `http://127.0.0.1:3011`, comando `node apps/backend/dist/main.js` com `DATABASE_URL` apontando para o Postgres de teste na porta 54322 e sem `MAX_PHOTO_MB` / `MAX_VIDEO_MB`.

A suíte `npm run test:all` já tinha passado neste worktree. Os cenários abaixo são os que a suíte não desenha na tela.

## Consulta dos tetos

- Ação: `curl -sS -D api-limits.headers.txt http://127.0.0.1:3011/api/media/limits -o api-limits.json`
- Esperado: HTTP 200 com foto 10 MB e vídeo 100 MB
- Resultado: pass
- Evidência: `api-limits.headers.txt`, `api-limits.json`

## Modal mostra 10 MB e 100 MB

- Ação: abrir o modal de comprovação no navegador
- Esperado: os rótulos mostram 10 MB para foto e 100 MB para vídeo
- Resultado: não executado
- Motivo: nenhum browser MCP está conectado nesta sessão. A validação de UI pede o Chrome DevTools MCP ou outro browser MCP. Não há substituto ligado.

## Foto grande vira JPEG antes do envio

- Ação: escolher uma foto acima do teto no modal
- Esperado: o preview mostra um JPEG menor e o upload usa esse arquivo
- Resultado: não executado
- Motivo: o mesmo, sem browser MCP

## Vídeo curto é transcodificado antes do envio

- Ação: escolher um vídeo curto no modal
- Esperado: o modal mostra a fase de compressão e o preview é o MP4 transcodificado
- Resultado: não executado
- Motivo: o mesmo, sem browser MCP

# media-upload-limits

## Why

O teto de upload na comprovação de desafios deixa de ser fixo (5 MB foto / 50 MB vídeo). `MAX_PHOTO_MB` e `MAX_VIDEO_MB` definem o teto, com padrão 10 e 100. O modal comprime a mídia no navegador antes do POST. O backend continua recusando o arquivo resultante.

## Behavior

### ADDED Requirements

### Requirement: teto de mídia configurável

O sistema SHALL limitar a foto e o vídeo enviados na comprovação de um desafio conforme `MAX_PHOTO_MB` e `MAX_VIDEO_MB`. Ausência da variável usa 10 MB para foto e 100 MB para vídeo. O valor é um inteiro de megabytes binários (`MB * 1024 * 1024`), de 1 a 1024. Vazio, não inteiro ou menor que 1 volta ao padrão e registra aviso. Acima de 1024 é limitado a 1024 e registra aviso. O teto global do multipart é o maior entre os dois.

#### Scenario: padrão sem variável

- WHEN `MAX_PHOTO_MB` e `MAX_VIDEO_MB` estão ausentes e um jogador envia uma foto de 10 MB + 1 byte
- THEN a API responde 413 e não grava o arquivo

#### Scenario: vídeo no teto padrão

- WHEN `MAX_VIDEO_MB` está ausente e o tamanho do vídeo é 100 MB
- THEN o tamanho não excede o teto de vídeo

#### Scenario: variável válida

- WHEN `MAX_PHOTO_MB=8` e a foto tem mais de 8 MB
- THEN a decisão de limite recusa a foto

#### Scenario: variável inválida

- WHEN `MAX_PHOTO_MB` é vazia, não inteira ou menor que 1
- THEN o teto de foto usado é 10 MB e o parser devolve um aviso

#### Scenario: consulta dos tetos

- WHEN um cliente chama `GET /api/media/limits` sem as variáveis definidas
- THEN a resposta é 200 e informa 10 MB para foto e 100 MB para vídeo

### Requirement: compressão no cliente antes do envio

O sistema SHALL comprimir a mídia no navegador antes de enviá-la ao backend. A foto é sempre redimensionada (lado maior até 1920 px) e regravada como JPEG, com qualidades 0,82, 0,7, 0,55 e 0,4, e lados 1920, 1280 e 960, parando no primeiro resultado que cabe no teto de foto. Todo vídeo, mesmo o que já cabe no teto, é transcodificado com ffmpeg.wasm (núcleo single-thread) para MP4. A primeira passagem sempre roda (lado maior até 1280 px, H.264 CRF 28, preset veryfast, AAC 96k, +faststart). Se ainda estourar, CRF 32 e depois lado 854 px com CRF 34. Falha ou resultado acima do teto não envia o original.

#### Scenario: foto grande cabe depois da compressão

- WHEN o jogador escolhe uma foto cujo original passa do teto e a compressão produz um JPEG dentro do teto
- THEN o modal mostra o tamanho do JPEG comprimido e o upload envia esse JPEG, não o original

#### Scenario: vídeo já dentro do teto

- WHEN o jogador escolhe um vídeo cujo original já cabe no teto
- THEN o modal ainda transcodifica esse vídeo e o upload envia o MP4 resultante, não o original

#### Scenario: compressão insuficiente

- WHEN nenhum degrau de compressão fica dentro do teto, ou o compressor falha
- THEN o modal informa o erro e não chama `POST /api/rooms/:code/upload`

### MODIFIED Requirements

### Requirement: limites rígidos de upload

O teto fixo de 5 MB / 50 MB deixa de valer. A validação por magic bytes, o nome UUID e o streaming com Range permanecem.

#### Scenario: foto dentro do novo padrão

- WHEN o padrão de 10 MB está em vigor e o jogador envia um PNG pequeno e válido
- THEN a API responde 201, como hoje

### REMOVED Requirements

## Contracts

repo: notivotombe

owned paths:
- apps/backend/src/media/media-limits.ts
- apps/backend/src/media/media.service.ts
- apps/backend/src/media/media.controller.ts
- apps/web/lib/compress-media.mjs
- apps/web/lib/compress-photo.ts
- apps/web/lib/compress-video.ts
- apps/web/public/ffmpeg/
- apps/web/package.json
- apps/web/components/challenges/ProofSubmissionModal.tsx
- apps/web/lib/media.ts
- .env.example, docker-compose.yml, COOLIFY.md, AGENTS.md, README.md
- tests/test-media-limits.mjs, tests/test-submissions-media-nestjs.mjs, tests/test-upload.mjs, tests/test-infra.mjs, tests/test-compress-media.mjs, package.json

interface other slices rely on:
- POST /api/rooms/:code/upload mantém 201, 413 e 415
- GET /api/media/limits público, corpo { photoMb, videoMb, photoBytes, videoBytes }

seams and the tests at them:
- tests/test-media-limits.mjs importa apps/backend/dist
- tests/test-submissions-media-nestjs.mjs cobre GET /api/media/limits e foto acima de 10 MB em 413
- tests/test-infra.mjs exige MAX_PHOTO_MB e MAX_VIDEO_MB no .env.example, COOLIFY.md e no compose
- tests/test-compress-media.mjs cobre a orquestração com encoder falso

out of scope:
- Trocar o buffer em memória do Multer por gravação em disco
- Reescrever o item histórico BE-07 em ROADMAP.md
- Variáveis NEXT_PUBLIC_* no build do Next

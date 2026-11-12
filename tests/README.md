# Suíte de Testes Automatizados — Notivotombe

Este diretório contém a suíte completa de testes automatizados do projeto, desenvolvida utilizando asserções nativas do Node.js (`node:assert`):

- `test-infra.mjs`: Auditoria de infraestrutura, Docker Compose, Traefik, Coolify, variáveis de ambiente e container hardening.
- `test-backend.mjs`: Teste de scaffolding do backend NestJS, integridade de tabelas e healthcheck.
- `test-auth-nestjs.mjs`: Testes de autenticação, JWT, Argon2id e controle de acesso RBAC.
- `test-challenges-nestjs.mjs`: Testes de criação, listagem e travas atômicas transacionais de desafios (`FOR UPDATE`).
- `test-submissions-media-nestjs.mjs`: Testes de envio de prova, validação binária de arquivos e moderação.
- `test-gateway-purge-nestjs.mjs`: Testes de comunicação em tempo real via WebSocket (`TombeGateway`) e expurgo agendado.
- `test-schema.mjs`: Validação de esquema do banco de dados relacional.
- `test-auth.mjs`: Testes de sessão e identificação.
- `test-challenges.mjs`: Validação de regras de negócios de desafios.
- `test-reservations.mjs`: Testes de concorrência e requisição.
- `test-upload.mjs`: Validação de limites de upload e tipos MIME.
- `test-judging.mjs`: Testes de aprovação e rejeição com bloqueio de câmara.

## Execução

Executar toda a suíte:
```bash
npm run test:all
```

Executar apenas a auditoria de infraestrutura:
```bash
npm run test:infra
```

Executar testes de integração:
```bash
npm run test:integration
```

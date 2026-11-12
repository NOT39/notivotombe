# Diretrizes dos Agentes — Notivotombe (Projeto do Zero)

Repositório Oficial: `/home/pye/Projetos/notivotombe`

## 1. Organização dos Times

### Time de Implementação
- **Dev Backend (`agent-cf86b031-0dee-454b-8de3-9aa02b8ba7f7`)**: API, modelos de dados, WebSocket e regras de negócio do zero.
- **Dev Frontend (`agent-1c367887-9652-4c9a-b9aa-40ef01085b1c`)**: Interface SPA (Vite/React ou Next.js), Tailwind CSS e integração em tempo real.

### Time de Revisão e Segurança
- **Revisor de Código (`agent-25404892-1e69-4800-864d-7a9a2c4fe212`)**: Qualidade arquitetural, padrões de código, ausência de regressões e testes.
- **Segurança de Código / AppSec (`agent-485bfd14-ce07-4e61-9c9d-1b575c4fd30c`)**: Proteção de autenticação, RBAC, validação de mídia/upload e travas atômicas.

---

## 2. Regras Estritas
1. **Trabalhar EXCLUSIVAMENTE em `/home/pye/Projetos/notivotombe`**. Nunca tocar em outras pastas.
2. **Tarefas Atômicas**: Cada desenvolvedor assume uma única tarefa pequena por vez.
3. **Branch Dedicada**: `git checkout -b feature/<nome-da-tarefa>`.
4. **Commit e PR**: Commitar na branch e notificar os revisores para validação antes de qualquer merge.
   Trailer obrigatório no commit:
   `Co-authored-by: OpenBot <335604065+openbotgit[bot]@users.noreply.github.com>`

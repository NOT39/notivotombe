# Diretrizes dos Agentes — Notivotombe (Projeto do Zero)

Repositório Oficial: `/home/pye/Projetos/notivotombe`

## 1. Organização dos Times

### Coordenação Técnica & Implementação
- **Tech Lead (`agent-fd65209b-c48b-4d85-993c-01a0603ce5b2`)**:
  - Decompõe os requisitos do projeto em tarefas estritamente atômicas.
  - Define o contrato técnico (entradas, saídas, endpoints, regras, critérios de aceite).
  - Delega uma única tarefa atômica por vez para o Dev Backend ou Dev Frontend.
  - Garante que nenhum desenvolvedor pegue tarefas gigantescas sozinho.
- **Dev Backend (`agent-cf86b031-0dee-454b-8de3-9aa02b8ba7f7`)**:
  - Executa exclusivamente a tarefa atômica atribuída pelo Tech Lead.
  - Cria branch `feature/<tarefa>`, implementa, roda testes e abre PR para os revisores.
- **Dev Frontend (`agent-1c367887-9652-4c9a-b9aa-40ef01085b1c`)**:
  - Executa exclusivamente a tarefa atômica atribuída pelo Tech Lead.
  - Cria branch `feature/<tarefa>`, implementa, valida build e abre PR para os revisores.

### Time de Revisão e Segurança
- **Revisor de Código (`agent-25404892-1e69-4800-864d-7a9a2c4fe212`)**:
  - Revisa qualidade técnica, arquitetura, tipagem e testes de cada PR.
- **Segurança de Código / AppSec (`agent-485bfd14-ce07-4e61-9c9d-1b575c4fd30c`)**:
  - Audita proteção de credenciais, RBAC, validação de mídia e travas de segurança.

---

## 2. Regras Estritas de Operação
1. **Trabalho Exclusivo em `/home/pye/Projetos/notivotombe`**.
2. **Tarefas Atômicas**: Cada desenvolvedor só pode ter 1 tarefa em aberto por vez.
3. **Fluxo de PR**:
   - Dev cria branch `feature/<nome-tarefa>`.
   - Conclui a tarefa e roda testes em `tests/` (`npm run test:infra`, `npm run test:integration`).
   - Commita com trailer obrigatório:
     `Co-authored-by: OpenBot <335604065+openbotgit[bot]@users.noreply.github.com>`
   - Notifica Revisor de Código e Segurança de Código diretamente.
   - Revisores dialogam com o Dev, aprovam e o PR é integrado na `master`.
   - Tech Lead libera a próxima tarefa atômica da fila.

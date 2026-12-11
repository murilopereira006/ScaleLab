# 0006. Ferramentas, gerenciador de pacotes e automação local

- **Status:** Accepted
- **Data:** 2026-12-10
- **Seções do roadmap afetadas:** 1 e todas as seguintes

## Contexto

As guidelines recomendam Bun e proíbem infraestrutura de CI/CD, hooks e verificadores automatizados. Era preciso fixar o gerenciador de pacotes, a organização do monorepo e a forma de executar as verificações de qualidade.

## Decisão

- **Gerenciador de pacotes:** Bun com workspaces (`apps/*` e `packages/*`), sem Turborepo. Ele só será avaliado se o tempo de build se tornar um problema.
- **Linguagem e análise:** TypeScript em modo estrito, ESLint (flat config) com `typescript-eslint` em modo `strictTypeChecked`, Prettier e EditorConfig.
- **Testes:** Vitest, fast-check, React Testing Library e Playwright.
- **Verificações:** scripts locais (`bun run check`), sem Git hooks, GitHub Actions, Husky, lint-staged, Commitlint ou GitLeaks. Conventional Commits é seguido por disciplina.
- **Fronteiras:** pacotes de motor compilam sem lib DOM e sem tipos do Node. O ESLint proíbe React, APIs de navegador e dependências fora da tabela da arquitetura, e detecta ciclos de importação.
- **Versão do TypeScript:** 6.0.x, a versão mais recente aceita pelo `typescript-eslint` (que declara suporte a `>=4.8.4 <6.1.0`).

## Alternativas consideradas

| Alternativa        | Vantagens                                 | Desvantagens                                              |
| ------------------ | ----------------------------------------- | --------------------------------------------------------- |
| pnpm com Turborepo | Cache de tarefas e ecossistema maduro     | Ferramenta extra sem necessidade atual (YAGNI)            |
| Bun workspaces     | Menos ferramentas, alinhado às guidelines | Lockfile binário (`bun.lockb`) na versão de Bun instalada |
| Hooks e CI         | Verificação automática                    | Fora do escopo definido pelo projeto                      |

## Consequências

- **Positivas:** poucas dependências e um único comando local de verificação.
- **Negativas e riscos:** sem automação, as verificações dependem da disciplina de executar `bun run check` antes de cada commit.
- **Limitações conhecidas:** a versão do TypeScript acompanha o suporte do `typescript-eslint` e deve ser revisitada quando ele suportar versões mais novas.

## Referências

- `DEVELOPMENT_GUIDELINES.md`, seções 19, 22 e 23.
- `AGENTS.md`.

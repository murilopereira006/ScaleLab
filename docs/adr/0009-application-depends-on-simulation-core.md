# 0009. `application` passa a depender de `simulation-core`

- **Status:** Accepted
- **Data:** 2026-12-11
- **Seções do roadmap afetadas:** 4 (commit 063)
- **Autorização:** o Murilo escolheu esta opção (a mudança arquitetural foi submetida a ele antes de ser feita).

## Contexto

A tabela de arquitetura do plano (seção 2) permite que `application` importe apenas `domain`. O commit 063 pede que `application` converta o grafo da arquitetura em uma entrada de simulação (`mapGraphToSimulationInput`), e o contrato dessa entrada é definido em `simulation-core` (commit 060). O mapeador não consegue devolver esse tipo sem importá-lo.

## Decisão

Permitir a dependência `application → simulation-core`: uma linha em `eslint.boundaries.js` (`application: ["domain", "simulation-core"]`), a dependência em `package.json` e a referência do TypeScript. A direção é a correta: `application` é uma camada externa a `simulation-core`, que continua sem conhecer `application`, e a nova dependência não cria ciclos. Nenhuma outra fronteira muda.

## Alternativas consideradas

| Alternativa                                | Vantagens                                     | Desvantagens                                                                            |
| ------------------------------------------ | --------------------------------------------- | --------------------------------------------------------------------------------------- |
| Mover os schemas do contrato para `domain` | Não muda a tabela                             | Refaz o commit 060 e põe no domínio um conceito que só os motores usam                  |
| Mapeador em `apps/web`                     | Não muda a tabela                             | Foge do plano (o commit é `feat(application)`) e o motor híbrido repetiria o mapeamento |
| Permitir `application → simulation-core`   | Cada responsabilidade fica onde o plano a põe | Ajuste pequeno e explícito na tabela                                                    |

## Consequências

- **Positivas:** o contrato dos motores tem um único dono, e a conversão do projeto fica na camada de aplicação.
- **Negativas e riscos:** `application` agora compila junto com `simulation-core`; uma mudança no contrato exige recompilar os dois.
- **Limitações conhecidas:** `analytical-engine` e `des-engine` continuam dependendo só de `simulation-core` e não conhecem `application`.

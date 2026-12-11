# 0004. Hierarquias física e lógica independentes

- **Status:** Accepted
- **Data:** 2026-12-10
- **Seções do roadmap afetadas:** 2, 3, 5, 6 e 10

## Contexto

Aplicações no mesmo servidor competem por CPU, memória e disco. Ao mesmo tempo, a visão C4 agrupa componentes por sistema lógico, e um mesmo host pode servir vários sistemas. Uma única hierarquia não atende às duas necessidades.

## Decisão

Mantemos duas hierarquias independentes:

- **Física:** nós aninhados em um host (`hostId`). O host possui pools de recursos compartilhados por processor sharing, com limites opcionais por nó. Esta hierarquia é usada pelo motor.
- **Lógica:** `systemIds` por nó, como tag. A visão de contexto C4 é gerada a partir dessas tags.

## Alternativas consideradas

| Alternativa                    | Vantagens                    | Desvantagens                                    |
| ------------------------------ | ---------------------------- | ----------------------------------------------- |
| Hierarquia única               | Modelo simples               | Não representa um host servindo vários sistemas |
| Duas hierarquias independentes | Cada visão tem sua semântica | Duas relações a validar e a manter consistentes |

## Consequências

- **Positivas:** contenção de recursos modelada corretamente e C4 derivado sem afetar a simulação.
- **Negativas e riscos:** o processor sharing do host exige reagendamento de eventos de conclusão no DES, que é o modelo de maior risco da seção 5 e terá ADR própria.
- **Limitações conhecidas:** a v1 cobre apenas os níveis C4 de contexto e containers.

## Referências

- `docs/PLANNING.md`, seções 1.1, 3 (seções 2, 5 e 10) e 4.

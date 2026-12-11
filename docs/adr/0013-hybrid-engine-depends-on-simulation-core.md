# 0013. `hybrid-engine` passa a depender de `simulation-core`

- **Status:** Accepted
- **Data:** 2026-12-11
- **Seções do roadmap afetadas:** 7 (commits 116–133)
- **Autorização:** o Murilo autorizou esta mudança de fronteira (cartão de decisão e mensagem), com as condições abaixo. Resolve o item pendente da [ADR 0012](./0012-fluid-to-des-coupling-at-mode-boundaries.md).

## Contexto

A tabela de arquitetura (seção 2 do plano) e `eslint.boundaries.js` só permitiam `hybrid-engine → analytical-engine, des-engine`. O motor híbrido orquestra os dois, mas precisa do contrato `SimulationInput`, dos fluxos aleatórios, do modelo de carga e dos tipos de resultado, que vivem em `simulation-core`. Sem a dependência, teria de obter tudo isso por reexportação de um dos motores, vazando o contrato de um motor para o outro.

## Decisão

Acrescentar `simulation-core` à lista de dependências permitidas de `hybrid-engine`: uma linha em `eslint.boundaries.js` (`"hybrid-engine": ["analytical-engine", "des-engine", "simulation-core"]`), a dependência de workspace e a referência do TypeScript no novo pacote. Nenhuma outra fronteira muda.

Condições, todas verificadas por regra de lint ou por teste:

- `simulation-core` continua sem importar nenhum motor, e não surgem dependências circulares (regra de ciclos do ESLint e `tsc --build`).
- Os imports usam só a **API pública** de cada pacote (o `index` do pacote), sem _deep imports_.
- `hybrid-engine` só **orquestra**: planejamento de modos, acoplamento nas fronteiras e composição de resultados. A lógica de filas, recursos e eventos continua em `des-engine`, e as fórmulas em `analytical-engine`; o híbrido as chama.
- `simulation-core` só ganha contratos, abstrações e comportamento genuinamente compartilhado (por exemplo, amostragem ponderada, log de intervenções, aquecimento, intervalos de confiança), nunca lógica específica de um motor.

## Alternativas consideradas

| Alternativa                                    | Vantagens                     | Desvantagens                                                     |
| ---------------------------------------------- | ----------------------------- | ---------------------------------------------------------------- |
| Reexportar o contrato pelos motores            | Nenhuma mudança de fronteira  | Um motor passa a expor o contrato do outro e o acopla ao híbrido |
| Duplicar os tipos no híbrido                   | Nenhuma mudança de fronteira  | Dois contratos a manter e divergência garantida                  |
| **Permitir `hybrid-engine → simulation-core`** | Cada coisa onde o plano a põe | Ajuste pequeno e explícito na tabela de fronteiras               |

## Consequências

- **Positivas:** o contrato dos motores segue com um único dono; o híbrido não duplica código dos motores.
- **Negativas e riscos:** o híbrido compila junto com `simulation-core`; uma mudança no contrato exige recompilar os três.
- **Limitações conhecidas:** `analytical-engine` e `des-engine` seguem sem conhecer `hybrid-engine` nem um ao outro.

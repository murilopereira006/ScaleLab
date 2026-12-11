# 0012. Acoplamento fluido ↔ DES nas fronteiras entre modos

- **Status:** Accepted (o acoplamento); a dependência de `hybrid-engine` em `simulation-core` descrita no fim **aguarda autorização** e não foi aplicada
- **Data:** 2026-12-11
- **Seções do roadmap afetadas:** 7 (commits 115–133)

## Contexto

O motor híbrido precisa simular até um milhão de requisições por segundo. Nós longe da saturação são tratados como **fluido** (taxas agregadas em passos de tempo); nós perto dela, e os vizinhos diretos deles, são simulados em **DES** (requisições individuais). A atribuição é estática antes da execução (ADR 0002): o motor analítico marca os nós com utilização acima de cerca de 70 % no pico do perfil de carga, mais os vizinhos diretos. Falta definir **o que atravessa a fronteira** entre uma região fluida e uma região discreta, em cada sentido, e que erro isso introduz.

## Decisão

**Relógio e ordem.** Há um relógio virtual global e um passo de tempo `Δt` (padrão: o menor entre 100 ms e um quinto do menor tempo de relaxação das estações fluidas, `1/(μ(1−ρ))`). Em cada passo `k`, na ordem:

1. as regiões fluidas calculam as taxas do passo com o que as regiões discretas **mediram no passo anterior**;
2. as taxas que entram numa região discreta viram chegadas individuais;
3. cada região discreta avança até `t_k + Δt`;
4. mede-se, em cada fronteira, o que a região discreta devolve.

**Fluido → DES (taxa de chegada).** A taxa agregada `λ(t)` que o fluido entrega a um nó discreto vira chegadas de Poisson com essa taxa durante o passo, por desbaste, de um fluxo aleatório próprio da fronteira (`boundary:<aresta>`), de modo que a mesma semente e a mesma configuração dão as mesmas chegadas. A taxa leva em conta as probabilidades de caminho (acertos de cache, caminhos assíncronos) calculadas no fluido. A requisição que entra no DES carrega o **peso** do que representa (ver amostragem ponderada, commit 120).

**DES → fluido (atraso e perda).** De cada fronteira por onde o DES devolve algo ao fluido, mede-se por passo e por classe: (a) a **taxa de saída** de requisições concluídas, que passa a ser a taxa de entrada do próximo nó fluido; (b) o **atraso médio** que a região discreta impôs; (c) a **fração perdida** (rejeitada, expirada ou falhada). O atraso entra na latência do caminho e, como chamadas síncronas mantêm o slot do chamador, entra também no tempo de retenção do slot de um chamador fluido (lei de Little); a perda reduz a taxa que segue e conta como falha da classe.

**Estações fluidas.** Cada nó fluido é uma estação em regime quase estacionário: a cada passo, com a taxa `λ(t)` do passo, usa as fórmulas do motor analítico (M/M/c, M/M/c/K, contenção de host) para obter utilização, espera, bloqueio e ocupação. Não há troca de modo no meio da execução, exceto nos pontos discretos de intervenção (ADR a escrever com o commit 124/125, que reavaliam os modos).

**Conservação.** Em cada fronteira, a taxa que sai de um lado é a que entra do outro, descontada a perda medida. Isso é verificado por teste.

## Aproximações e erro esperado

| Aproximação                                                  | Efeito                                                                                                               | Como é limitada                                                                                                                         |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Chegadas reamostradas como Poisson na fronteira fluido → DES | perde a correlação e a rajada que o fluxo teria; subestima a variabilidade quando o fluido a montante era irregular  | os vizinhos diretos dos nós saturados são DES, então a fronteira fica em nós a menos de ~70 % de utilização, onde a diferença é pequena |
| Estação fluida em regime quase estacionário                  | erro no transiente quando `λ` muda mais depressa do que o tempo de relaxação                                         | `Δt` limitado pelo tempo de relaxação (acima); o erro é medido no commit 132                                                            |
| Realimentação com um passo de atraso (DES → fluido)          | erro da ordem de `Δt · dλ/dt` em rampas e picos                                                                      | `Δt` pequeno; o erro é medido no commit 132                                                                                             |
| O fluido só tem médias                                       | sem percentis de verdade nas regiões fluidas; percentis vêm do DES ou de uma aproximação analítica rotulada como tal | o resultado marca de que região cada métrica veio (estimada × medida, diretriz do projeto)                                              |

**Erro esperado.** Não se promete um número aqui. A hipótese de partida é que, em regimes estáveis, a latência média de um cenário híbrido fique próxima da do DES puro, e a diferença **será medida** contra o DES puro em cenários definidos (commit 132) e publicada com a configuração usada. Se o erro medido for maior do que o aceitável, o planner (que nós vão para DES) e `Δt` são os parâmetros a ajustar.

## Alternativas consideradas

| Alternativa                                           | Vantagens                                         | Desvantagens                                                                                        |
| ----------------------------------------------------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Tudo em DES                                           | sem aproximação                                   | não chega a um milhão de requisições por segundo                                                    |
| Tudo fluido                                           | muito rápido                                      | não representa filas, rejeições, timeouts nem retentativas, que são o ponto do simulador            |
| Troca de modo durante a execução                      | mais preciso em picos                             | acoplamento muito mais difícil de reproduzir; descartado no ADR 0002 (só nos pontos de intervenção) |
| Fronteira por requisição individual em ambos os lados | exato na fronteira                                | inviabiliza o fluido a um milhão de requisições por segundo                                         |
| **Taxa + atraso + perda por passo na fronteira**      | simples, determinístico, com conservação testável | aproximações da tabela acima                                                                        |

## Consequências

- **Positivas:** a mesma semente e o mesmo log de intervenções dão o mesmo resultado; o acoplamento é pequeno e testável (conservação, erro contra DES puro).
- **Negativas e riscos:** o erro depende do planner e de `Δt`; regiões fluidas não têm distribuição de latência; cenários de rajada curta em nós de ~70 % podem exigir `Δt` pequeno.
- **Limitações conhecidas:** a medição de atraso e perda na fronteira usa médias do passo anterior; várias fronteiras seguidas somam o atraso de realimentação.

## Dependência de pacote que aguarda autorização

`hybrid-engine` precisa de tipos e funções de `simulation-core` (o contrato `SimulationInput`, fluxos aleatórios, chegadas, resultados). A tabela de fronteiras (`eslint.boundaries.js` e a seção 2 do plano) só permite `hybrid-engine → analytical-engine, des-engine`. Acrescentar `simulation-core` a essa lista é uma mudança de fronteira, no mesmo sentido (para dentro) das que os dois motores já têm e sem criar ciclos, mas ela **não foi aplicada**: foi pedida ao Murilo.

## Referências

- [ADR 0002](./0002-hybrid-engine-with-static-mode-assignment.md) e [ADR 0005](./0005-independent-random-streams-per-source.md).
- [Motor analítico](../mathematical-models/analytical-engine.md) e [motor de eventos discretos](../mathematical-models/discrete-event-engine.md).

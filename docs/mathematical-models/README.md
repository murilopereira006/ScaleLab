# Modelos matemáticos

Cada modelo do ScaleLab tem uma versão, fórmulas, hipóteses e limitações documentadas aqui. A versão de cada modelo é registrada no resultado de cada execução (`engine.modelVersions`), de modo que um número sempre pode ser ligado às fórmulas que o produziram.

| Documento | Modelos | Pacote |
| --- | --- | --- |
| [analytical-engine.md](./analytical-engine.md) | Fluxo por classe de requisição, CPU e concorrência, filas, contenção do host, banco de dados, caminho assíncrono, gargalo | `analytical-engine` |
| [discrete-event-engine.md](./discrete-event-engine.md) | Relógio e eventos, ciclo de vida das requisições, timeouts e retentativas, contenção do host por processor sharing, cache, banco, mensagens assíncronas, falhas, limites e cancelamento | `des-engine` |
| [hybrid-engine.md](./hybrid-engine.md) | Lotes de tráfego, planejamento de modos, simulação fluida, acoplamento com o DES nas fronteiras, intervenções e snapshots | `hybrid-engine` |
| [cache-che.md](./cache-che.md) | Taxa de acerto do cache (aproximação de Che) e aquecimento | `simulation-core` |
| [reference.md](./reference.md) | Referência consolidada: todas as fórmulas, hipóteses e limitações em uma página, com os custos, os objetivos e os desafios | todos |
| [workload-and-random-streams.md](./workload-and-random-streams.md) | Perfis de carga, chegadas e streams aleatórios | `simulation-core` |

## Convenções

- Taxas em requisições por segundo, tempos em milissegundos, a menos que o texto diga o contrário. Nas fórmulas de filas, tempos em segundos.
- Capacidade nunca é infinita por omissão: todo recurso declara um limite. Quando uma fila não tem limite, o modelo diz que ela é instável a partir de utilização 1.
- Os resultados são **estimativas de um modelo**, não medições de um sistema real. As limitações de cada modelo estão listadas no fim de cada seção.

## Versões atuais

| Modelo | Versão |
| --- | --- |
| Motor analítico | 1.1.0 |
| `queueing` | 1 |
| `flow` | 1 |
| `cache` | 1 |
| `hostContention` | 1 |
| `loadBalancing` | 1 |
| `database` | 1 |
| `asyncPath` | 1 |
| Motor de eventos discretos | 1.1.0 |
| `arrivals`, `serviceTime`, `requestLifecycle` | 1 |
| `hostProcessorSharing` | 1 |
| `loadBalancing` (DES) | 1 |
| `cacheHitRatio` | 2 |
| `database` | 1 |
| `asynchronousMessages` | 3 |
| `failureInjection` | 1 |
| `executionLimits` | 1 |
| `cancellation` | 1 |
| Motor híbrido | 0.2.1 |
| `trafficBatches`, `fluid`, `modePlanner` | 1 |
| `boundaryCoupling` | 2 |

Quando uma fórmula ou uma hipótese mudar de forma que os resultados mudem, a versão do modelo e a do motor sobem e a mudança é descrita no `CHANGELOG.md`.

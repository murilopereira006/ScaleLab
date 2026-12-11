# 0011. Health check e pesos do balanceador como configuração do componente

- **Status:** Accepted
- **Data:** 2026-12-11
- **Seções do roadmap afetadas:** 6 (desvio posterior aos commits 105–114)
- **Autorização:** o Murilo escolheu "Fazer agora" no cartão de decisão sobre este tema; a mudança altera o schema de um componente, o contrato de entrada dos motores e o formato do arquivo de projeto.

## Contexto

Na seção 6 as estratégias de balanceamento passaram a ser simuladas por réplica. O health check (tempo de detecção e de reintegração) e os pesos da estratégia ponderada entraram só como **opções da simulação** (`healthCheck`, `replicaWeights`), porque o componente `load-balancer` só tinha `strategy`. Assim, nada que o usuário configura no editor chegava a esses recursos, e um projeto salvo não os guardava.

## Decisão

1. **Health check é configuração do balanceador** (componente `load-balancer`): `healthCheckEnabled` (padrão `false`), `healthCheckDetectionMs` e `healthCheckRecoveryMs` (padrão 3000 ms). O padrão reproduz o comportamento anterior: sem health check.
2. **Pesos pertencem à relação entre o balanceador e o destino**: a conexão (aresta) ganha `replicaWeights`, uma lista de pesos positivos por réplica do destino (padrão `[]`, que significa pesos iguais). Uma aresta que não sai de um balanceador não pode ter pesos (o validador aponta). Pesos de zero, negativos ou não finitos são rejeitados pelo schema.
3. O contrato `SimulationInput` já carrega a conexão de cada aresta, então os pesos chegam aos motores por ela; o nó do balanceador passa a carregar `healthCheck: { detectionMs, recoveryMs }` (opcional; ausente = desligado). O mapeador em `application` o preenche a partir da configuração.
4. Os dois motores leem **a mesma fonte**: a configuração do projeto. As opções avulsas `healthCheck` e `replicaWeights` continuam existindo só como _override_ de teste e de experimento, e prevalecem quando informadas.
5. **Configuração persistente e estado de execução ficam separados.** O que está no arquivo e no schema é a configuração. Se uma réplica está saudável ou não (`routable`) é estado do DES durante a execução, nunca é salvo nem faz parte do contrato.
6. O arquivo de projeto vai para a **versão 3**. A migração 2 → 3 escreve explicitamente os padrões nas arestas (`replicaWeights: []`) e na configuração de cada balanceador, sem perda; arquivos v1 passam pela 1 → 2 e depois por ela.
7. O formulário do inspetor, gerado do schema, ganha o tipo de campo "lista de números" (texto separado por vírgulas), porque os pesos são uma lista. O inspetor de uma aresta só mostra os pesos quando ela sai de um balanceador.

## Alternativas consideradas

| Alternativa                                           | Vantagens                           | Desvantagens                                                                                   |
| ----------------------------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------- |
| Manter só como opções da simulação                    | Nenhuma mudança de formato          | O usuário não consegue configurar, e o projeto não guarda                                      |
| Pesos como campos escalares (`weight1`, `weight2`, …) | Sem novo tipo de campo              | Número fixo de réplicas e schema que muda com a arquitetura                                    |
| Pesos como propriedade das arestas do balanceador     | Um peso por destino                 | As classes dos caminhos nomeiam o nó de destino, e o balanceio é entre réplicas de um mesmo nó |
| **Configuração do componente + lista de números**     | Edita-se no inspetor e é persistido | Migração de arquivo e um tipo de campo novo                                                    |

## Consequências

- **Positivas:** o que o motor simula é o que o projeto guarda e o inspetor mostra; arquivos antigos abrem com o comportamento de antes.
- **Negativas e riscos:** o arquivo de projeto sobe de versão (arquivos da v3 não abrem em versões antigas do aplicativo); o contrato de entrada ganha um campo opcional no nó do balanceador e um na conexão.
- **Limitações conhecidas:** a lista de pesos é por posição de réplica do destino, e pesos além do número de réplicas são ignorados; o health check é por tempos fixos, não uma sonda periódica simulada; as fronteiras entre pacotes não mudam.

## Referências

- [ADR 0003](./0003-request-classes-own-the-call-paths.md) e [ADR 0005](./0005-independent-random-streams-per-source.md).
- [Modelos do DES](../mathematical-models/discrete-event-engine.md), seção 10, e do [motor analítico](../mathematical-models/analytical-engine.md), seção 8.

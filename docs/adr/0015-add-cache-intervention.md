# 0015. Intervenção `add-cache`: um cache entra no caminho durante a execução

- **Status:** Accepted
- **Data:** 2026-12-12
- **Seções do roadmap afetadas:** 8 (extensão do commit 147; fora da numeração do plano)
- **Autorização:** o Murilo autorizou a nova ação no log de intervenções (cartão de decisão "Autorizar add-cache"), com compatibilidade com arquivos antigos, cache começando frio, ADR e testes de reprodutibilidade.

## Contexto

A seção 8 pede controles ao vivo para adicionar um cache, derrubar um nó e escalar, pelo log de intervenções. O log só tinha `fail-node`, `recover-node` e `scale-node-replicas`. Um cache é um nó novo, com uma conexão nova e um passo novo nos caminhos das classes de requisição, então a ação muda o schema de domínio.

## Decisão

1. **Nova ação do log**, em `packages/domain`: `{ kind: "add-cache", nodeId, name, afterNodeId, beforeNodeId, cpuTimeMs, keyspaceSize, zipfExponent, itemSizeBytes, memoryBytes, ttlMs }`. `nodeId` é o identificador do cache **que a ação cria** (não pode existir), `afterNodeId` é quem o chama e `beforeNodeId` o componente que ele protege. A versão do arquivo de projeto continua 3: a união de ações só ganhou um membro, um arquivo antigo lê igual e não há migração (testado com e sem a ação).
2. **Semântica cache-aside**, a mesma dos cenários de cache existentes: o cache vira um nó, ganha uma conexão `afterNodeId → nodeId` (a do `afterNodeId → beforeNodeId`, sem tempo limite nem retentativas, para que um cache lento seja um _miss_ e não uma falha) e um passo na frente de todo passo de `beforeNodeId` chamado por `afterNodeId`, em todas as classes. `simulation-core` (`applyArchitectureChanges`, que substitui `applyScaling`) faz a inserção; o motor DES e o analítico já sabiam simular esse formato.
3. **Validação única** (`validateInterventions`, usada pelo DES, pelo híbrido e por `application`): o id não pode existir; os dois lados precisam existir (inclusive caches criados antes no log); `beforeNodeId` só pode ser servidor de aplicação ou banco, e `afterNodeId` não pode ser cache nem fila; e alguma classe precisa chamar `beforeNodeId` a partir de `afterNodeId` (senão não há onde inserir). Um cache criado pode ser derrubado e recuperado depois. A validação do cenário em `domain` conhece os ids criados em ordem. O DES puro e o híbrido aplicam a ação pela mesma reconfiguração viva da sessão (ver [ADR 0016](./0016-live-reconfiguration-of-the-discrete-event-session.md)).
4. **Híbrido:** a ação conta como mudança de arquitetura: o planejador roda de novo e a região discreta recomeça (como no escalamento). O cache **começa frio**: dentro da região discreta ele começa vazio por construção; na parte fluida, que é analítica e estacionária, o híbrido usa só a parcela já preenchida da memória do cache, crescendo linearmente ao longo do tempo de aquecimento do modelo de Che (`warmUpSeconds` da análise), em passos de 5%.
5. **`application`:** `listCacheInsertionPoints`, `createAddCacheIntervention` e `freeCacheNodeId` montam a intervenção a partir do projeto, usando a mesma validação da execução. `application` não importa o catálogo: o chamador passa os padrões.
6. **Web:** controle "Adicionar um cache" na aba Simulação (onde, memória, chaves distintas, vida do item), com padrões do componente de cache. O lugar usado deixa de ser oferecido. O cache criado aparece no mapa de saturação, no diagrama e na linha do tempo, e pode ser derrubado.

## Alternativas consideradas

| Alternativa                                               | Vantagens                                                          | Desvantagens                                                  |
| --------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------- |
| Cache já no grafo, "ligado" pela ação                     | Sem nó novo                                                        | Um cache "desligado" no grafo confunde o modelo e os caminhos |
| Reiniciar a execução com o novo grafo                     | Trivial                                                            | Perde o estado e o tempo virtual: não é uma intervenção       |
| **Nova ação que cria o nó e o passo, com replanejamento** | Reprodutível pela semente e pelo log, reaproveita o replanejamento | Muda o schema de domínio (compatível)                         |

## Consequências

- **Positivas:** a mesma semente e o mesmo log dão o mesmo resultado (testado no híbrido); as requisições se conservam (cada quadro tem as mesmas requisições com e sem o cache); arquivos antigos continuam válidos.
- **Negativas e riscos:** o log passa a poder mudar o grafo (antes só trocava réplicas).
- **Limitações conhecidas:**
  - O preenchimento do cache na parte fluida é uma aproximação (memória utilizável crescendo linearmente durante o tempo de aquecimento do modelo de Che), não uma simulação.
  - (Superado pela [ADR 0016](./0016-live-reconfiguration-of-the-discrete-event-session.md)) A região discreta não reinicia mais ao adicionar um cache, na maioria dos casos.
  - Um cache criado só cobre passos de `beforeNodeId` chamados por `afterNodeId`; só cabe na frente de servidores de aplicação e bancos.
  - O desenho do diagrama usa a posição do projeto: o cache criado, que não tem posição, aparece numa fileira embaixo.
  - As intervenções do cenário salvas no arquivo ainda não são lidas pela aba Simulação (ela só envia as de agora): o schema e a validação já as aceitam.

## Referências

[ADR 0002](./0002-hybrid-engine-with-static-mode-assignment.md), [ADR 0012](./0012-fluid-to-des-coupling-at-mode-boundaries.md), [ADR 0014](./0014-observability-and-live-visualization.md), `docs/mathematical-models/analytical-engine.md` (cache de Che).

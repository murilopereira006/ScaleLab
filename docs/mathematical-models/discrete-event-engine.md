# Motor de eventos discretos (DES)

Versão do motor: **1.1.0** (a 1.0.0 não tinha a reconfiguração viva, as réplicas retiradas medidas só pelo tempo em que estiveram ativas nem o trabalho semeado de um nó promovido). Código: `packages/des-engine`. O motor recebe o mesmo `SimulationInput` do motor analítico (contrato de `simulation-core`) e **simula a arquitetura evento a evento** num relógio virtual. Em vez de médias de regime estável, ele produz o que de fato aconteceu numa execução: latências por requisição (média, p50, p95, p99), filas, rejeições, timeouts, retentativas, trabalho órfão, jobs assíncronos e o uso medido de cada recurso. Com a mesma entrada, as mesmas opções e a mesma semente, o resultado é sempre idêntico.

O pacote depende só de `simulation-core`. Ele **não importa** o motor analítico, e o motor analítico não o importa: a comparação entre os dois vive em testes (`tests/models`).

## Visão geral do método

1. **Relógio e eventos** (`serviceTime`, `requestLifecycle` v1): tempo virtual monotônico, fila de prioridade e despacho de eventos.
2. **Chegadas** (`arrivals` v1): um processo de chegada independente por classe de requisição.
3. **Ciclo de vida**: cada requisição percorre os passos do caminho da sua classe como uma árvore de chamadas.
4. **Recursos**: CPU, slots de concorrência, conexões de banco e disco, cada um com a sua fila limitada.
5. **Host** (`hostProcessorSharing` v1): componentes aninhados num servidor físico compartilham a CPU e o disco dele por _processor sharing_ ([ADR 0010](../adr/0010-host-processor-sharing-with-virtual-time.md)).
6. **Balanceamento** (`loadBalancing` v1), **cache** (`cacheHitRatio` v2), **banco** (`database` v1), **mensagens assíncronas** (`asynchronousMessages` v3), **falhas** (`failureInjection` v1), **limites** (`executionLimits` v1) e **cancelamento** (`cancellation` v1).

## 1. Relógio, fila de eventos e determinismo

O relógio (`VirtualClock`) só se move quando o escalonador entrega o instante do próximo evento, nunca lê o relógio real e **nunca anda para trás**. Os eventos ficam num heap binário ordenado por `(instante, prioridade, número de inserção)`. A ordem é total, então duas execuções que agendam os mesmos eventos os despacham na mesma ordem.

A prioridade resolve empates no mesmo instante por **regra do modelo**, não por acidente: o que termina vem antes do que chega, de modo que um recurso liberado em `t` já está livre para a chegada que acontece em `t`.

| Prioridade | Evento                                                          |
| ---------- | --------------------------------------------------------------- |
| 0          | fim de CPU de uma chamada                                       |
| 1          | fim de uma tarefa em recurso compartilhado (CPU do host, disco) |
| 2          | fim do tempo em que a chamada segura uma conexão                |
| 3          | retorno de uma chamada ao chamador                              |
| 4          | o cliente desiste (timeout do cliente)                          |
| 5          | o chamador desiste de uma tentativa (timeout da aresta)         |
| 6          | fim do backoff de uma retentativa                               |
| 7 e 8      | falha e recuperação de um nó                                    |
| 9          | uma chamada chega ao nó                                         |
| 10         | chegada de uma requisição                                       |

### Fluxos aleatórios e números aleatórios comuns

Cada fonte de aleatoriedade tem um fluxo próprio, nomeado pela fonte (ADR 0005): `arrivals:<classe>`, `service:<nó>`, `cache:<nó>`, `retry:<classe>:<passo>`. Por isso mudar a arquitetura (mais núcleos, um nó a mais, um cache maior) **não altera a sequência de chegadas** nem o que os outros nós sorteiam, e a comparação entre duas arquiteturas com a mesma semente é um experimento pareado, com menos ruído do que duas execuções independentes (testado em `common-random-numbers.test.ts`).

## 2. Chegadas

Para cada classe da mistura, o perfil de carga é multiplicado pela fração do peso da classe, `Λ_c(t) = Λ(t) · w_c / Σw`, e os instantes de chegada são gerados com `generateArrivalTimes` de `simulation-core` (Poisson por _thinning_, ou espaçamento determinístico), com o fluxo `arrivals:<classe>`. Cada fonte agenda a própria próxima chegada, então o heap nunca guarda todas as chegadas de uma vez.

## 3. Ciclo de vida de uma requisição

Uma requisição chega, ganha um timeout de cliente e chama o primeiro passo do caminho. Cada passo é uma **chamada**; o passo `i` é chamado pelo passo anterior mais próximo ao qual o seu componente está ligado (a mesma árvore de chamadas do motor analítico, `buildCallTree`). Os filhos de um passo são chamados em sequência. A requisição termina quando o primeiro passo termina.

Uma chamada passa por: _em trânsito_ → _esperando slot (ou conexão)_ → _esperando CPU_ → _computando_ → _esperando os filhos_. Ao chegar ao nó:

1. **Admissão.** Um servidor de aplicação tem `réplicas × concorrência` slots e uma fila de `réplicas × fila por réplica` lugares, ambos FIFO. Sem slot e com a fila cheia, a chamada é **rejeitada (503)** e o erro sobe pela cadeia de chamadores.
2. **Serviço.** O trabalho de CPU é sorteado de uma distribuição (seção 4) e executado numa estação de CPU: tantos servidores quanto núcleos inteiros, cada um com a velocidade `núcleos/servidores` (meio núcleo é um servidor à metade da velocidade), com fila FIFO. A mesma leitura do motor analítico.
3. **Chamadas síncronas.** O chamador **mantém o slot e não usa CPU** enquanto espera os filhos. Só depois que todos retornam ele libera o slot. Se um filho falha, o chamador libera o que segura e falha em seguida.
4. **Rede.** A latência de uma aresta é cobrada **uma vez por chamada**, na ida, como no motor analítico; a latência de balanceadores de carga no caminho é somada, e eles contam o tráfego que passa por eles. O tamanho das mensagens não é declarado pelos passos, então não há tempo de transferência.

### Tempos de serviço

Dada a média `m` declarada pelo passo (`cpuTimeMs`), o tempo sorteado segue:

- **constante**: sempre `m`;
- **exponencial** (padrão, a hipótese M/M): taxa `1/m`;
- **lognormal** com coeficiente de variação `cv`: `σ² = ln(1 + cv²)`, `μ = ln m − σ²/2`, valor `exp(μ + σ·Z)` com `Z` normal padrão. Tem média `m` e desvio `cv·m`.

Média zero dá sempre zero e não consome o fluxo.

## 4. Timeouts, trabalho órfão e retentativas

- **Timeout do cliente.** Cada classe tem `clientTimeoutMs`. Quando ele vence, a requisição conta como _expirada_ (uma única vez) e a resposta, se vier, não conta. Uma chamada ainda **na fila** de um nó é descartada, em vez de ser atendida tarde demais. O trabalho já **iniciado a jusante continua** (**trabalho órfão**) e o tempo de CPU gasto nele é somado em `wastedCpuMs` do nó. Uma resposta e um timeout no mesmo instante: a resposta vence (prioridade).
- **Propagação de deadline.** Se a aresta tem `propagateDeadline`, quando o prazo vence a chamada e tudo abaixo dela são **cancelados**: CPU, slots e conexões voltam, e chamadas futuras por essa aresta nem são feitas. Cancela-se a partir da chamada mais próxima do cliente cuja aresta propaga.
- **Timeout da aresta e retentativas.** Se a aresta tem `timeoutMs`, o chamador desiste da tentativa depois desse tempo. Uma tentativa falha por rejeição, por timeout ou porque o nó está fora do ar. Se `tentativa < maxRetries` e o cliente ainda espera, o chamador espera o backoff e tenta de novo; senão o erro sobe.
- **Backoff.** Para a falha da tentativa `k` (`k = 0, 1, …`): nenhum (`0`), fixo (`b`) ou exponencial (`b · 2^k`), com `b = retryBackoffBaseMs`. O _jitter_ `j` (`retryJitterRatio`) encurta o atraso: `atraso · (1 − j·u)`, `u` uniforme em `[0, 1)` do fluxo `retry:<classe>:<passo>`.
- A política (`timeoutMs`, retentativas, deadline) é a da **primeira aresta** do caminho, a do chamador, mesmo que haja balanceadores no meio.

Uma tentativa abandonada (o chamador desistiu) e as chamadas abaixo dela seguem como trabalho órfão: o resultado delas não chega a ninguém, mas elas continuam usando recursos até terminar.

## 5. Contenção do host (`hostProcessorSharing` v1)

Descrita em detalhe na [ADR 0010](../adr/0010-host-processor-sharing-with-virtual-time.md). Resumo: a estação do componente decide **quem roda**; o host decide **a que velocidade**. Com `N` tarefas rodando num host de capacidade `C`, cada uma avança a `min(1, C/N)` da velocidade plena. O host mantém um **tempo virtual** `V`, que avança a essa taxa; uma tarefa de trabalho `w` termina em `V_início + w`, um valor fixo. Basta um evento pendente por recurso (o da próxima conclusão), reagendado quando `N` muda: custo `O(log N)` por mudança.

O disco do host é um recurso do mesmo tipo (capacidade de um dispositivo, trabalho em milissegundos de dispositivo). A memória é só uma alocação: um host com memória comprometida acima da capacidade é **sinalizado** no resultado (`memory`), sem fator de desaceleração, como no motor analítico.

## 6. Cache (`cacheHitRatio` v2)

A taxa de acerto vem da aproximação de Che ([cache-che.md](./cache-che.md)), com o cache começando **vazio** (partida a frio):

- a taxa de consultas `λ` é estimada pelas consultas vistas nas janelas de 1 s atual e anterior (mínimo de 0,5 s);
- o regime estável é resolvido de novo quando `λ` muda mais de 5 %;
- `t` segundos depois da partida, um item ficou guardado no máximo `min(t, tempo de residência do regime)`, e a taxa de acerto é `h(t) = Σ_classes n_c · p_c · (1 − exp(−λ · p_c · min(t, T_res)))`, calculada de novo a cada 100 ms de tempo virtual;
- cada consulta sorteia o acerto com essa probabilidade, do fluxo `cache:<nó>`. **Um acerto encerra o caminho**: os passos depois do cache não são executados.

**Capacidade, expiração (TTL) e evicção** (`cacheHitRatio` v2). O modelo de Che já inclui os dois limites: o tempo que um item fica guardado é o menor entre o tempo característico `T_c` (o que enche a capacidade) e o TTL. A partir dele, cada falha é classificada de forma consistente com o modelo: seja `h` a taxa de acerto com TTL e `h_c` a que haveria sem TTL; uma falha é **expiração** com probabilidade `(h_c − h)/(1 − h)` (o item estaria no cache se não tivesse expirado, sorteio do fluxo `cache-cause:<nó>`, separado do dos acertos). As demais são **primeiros pedidos** enquanto o cache tem espaço, ou **evicções** (a inserção expulsa o item menos recentemente usado) depois que ele enche: isso acontece quando a capacidade, e não o TTL, limita a permanência e já passou `T_c` desde a partida a frio. A ocupação esperada é `Σ n_c · (1 − exp(−λ · p_c · t))` com `t` a permanência atual, limitada à capacidade. O resultado traz expirações, evicções e ocupação.

Um nó de cache que cai volta **vazio** (a partida a frio recomeça). A opção `cacheStart: "warm"` começa com o regime estável.

## 7. Banco de dados (`database` v1)

Um passo no banco pede, **em paralelo**: (a) CPU (`cpuTimeMs`), na estação de CPU do banco; (b) uma **conexão** do pool (`maxConnections`) durante `connectionHoldTimeMs`; (c) `diskIops` operações no disco. O passo termina quando as três terminam, ou seja, em `max(CPU, conexão, disco)` mais as esperas. Sem conexão livre, a chamada espera numa fila (padrão: 10 000 lugares, `connectionQueueCapacity`); cheia, é **rejeitada**. Passos que não seguram conexão (`connectionHoldTimeMs = 0`) não passam pelo pool. O disco é um dispositivo de capacidade `diskIops` operações por segundo, dividido por _processor sharing_: um passo com `k` operações pede `k · 1000 / diskIops` ms de dispositivo. O resultado traz, por tipo de consulta, quantas foram e quanto tempo cada uma ficou no banco, e a espera média por conexão.

## 8. Mensagens assíncronas (`asynchronousMessages` v3)

Uma chamada a uma fila de mensagens **publica** a mensagem e a requisição segue sem esperar o job: **publicar encerra a requisição**. A mensagem entra no canal entre a fila e o worker (capacidade `maxMessages`; cheio, a publicação é rejeitada e o publicador falha). Um worker com `réplicas × concorrência` slots recebe a próxima mensagem sempre que tem um slot livre. O job tem **ciclo de vida e métricas próprios**: espera, tempo total desde a publicação, jobs iniciados, concluídos, falhados, mensagens expiradas (retidas além de `retentionMs`) e rejeitadas, e a evolução do backlog. Uma fila ou um worker fora do ar não entrega mensagens, e elas esperam.

**Consumidores concorrentes** (`asynchronousMessages` v3). Um worker com várias réplicas deixa de ser um pool só: cada réplica tem os seus slots e **busca uma mensagem na mesma fila sempre que tem um slot livre**, sem balanceador. A mensagem vai para a réplica no ar com menos jobs em andamento (empates em rodízio), então cada mensagem é consumida **uma única vez**, nenhuma réplica passa dos seus slots e a vazão cresce com o número de consumidores. Se uma réplica cai, os jobs que ela rodava falham e as outras seguem consumindo; ao voltar, ela volta a pegar mensagens.

**Retenção.** Uma mensagem que fica na fila mais do que `retentionMs` é descartada **no instante em que a retenção acaba** (um evento por canal, para a mensagem mais antiga), de modo que o backlog, a espera e o espaço da fila refletem a retenção. **Fila cheia e contrapressão** (`asynchronousMessages` v2): a política `queueFullPolicy` decide o que o produtor sente. Com `reject` (padrão), a publicação é recusada e o produtor falha. Com `block`, o produtor **espera por espaço segurando o slot que já tinha**, na ordem de chegada, e é liberado quando um job é iniciado ou uma mensagem expira. A espera aparece em `blockedPublishes`, `meanBlockedMs` e `peakBlocked`, e a pressão chega ao cliente: slots ocupados por produtores bloqueados fazem o servidor de aplicação enfileirar e, no limite, rejeitar.

## 9. Falhas e recuperação (`failureInjection` v1)

A opção `failures` lista `{ nodeId, atMs, durationMs }` (duração `null` = nunca volta). Numa falha, todo o trabalho que o nó (e tudo aninhado nele, se for um servidor físico) estava fazendo é **perdido**, e quem chamou recebe o erro (podendo tentar de novo); chamadas que chegam ao nó são **recusadas** enquanto ele está fora. Falhas sobrepostas são contadas, e o nó só volta quando todas acabam. O tempo fora do ar de cada nó aparece no resultado.

## 10. Balanceamento de carga entre réplicas (`loadBalancing` v1)

Um servidor de aplicação com `R` réplicas atrás de um balanceador **deixa de ser um pool só**: cada réplica tem os seus núcleos, slots e fila, e o balanceador escolhe a réplica de cada chamada no momento em que ela chega. As estratégias seguem o padrão Strategy (`ReplicaSelector`):

- **round robin**: as réplicas em rodízio, na ordem dos números;
- **menor número de conexões**: a réplica com menos chamadas em andamento (em execução mais esperando); empates em rodízio;
- **ponderado**: _smooth weighted round robin_. A cada escolha cada réplica ganha o seu peso, a escolhida paga a soma dos pesos. As frações são exatas ao longo de um ciclo e a réplica de peso alto não é escolhida em sequência. Os pesos são a **configuração da conexão** que sai do balanceador para o nó (`replicaWeights`, lista por réplica; vazia = pesos iguais; réplica sem peso vale 1) e fazem parte do projeto salvo. A opção `replicaWeights` (por balanceador) só existe como _override_ de teste;
- **health check**: vale para qualquer estratégia e é **configuração do balanceador** (`healthCheckEnabled`, `healthCheckDetectionMs`, `healthCheckRecoveryMs`; desligado por padrão, o que reproduz o comportamento anterior). Uma réplica que cai sai da rotação depois do tempo de detecção e volta o tempo de reintegração depois de se recuperar; antes disso o balanceador ainda manda chamadas para ela, que são recusadas. Sem health check, o balanceador nunca percebe. Se nenhuma réplica está na rotação, a chamada é recusada. A opção `healthCheck` só existe como _override_ de teste. **Se uma réplica está saudável é estado da execução** (`routable`), nunca é salvo nem faz parte do contrato de entrada.

`FailureSpec.replicaIndex` derruba uma réplica só. Nós sem balanceador na frente continuam sendo um pool. A paridade com o motor analítico (cada réplica como uma estação própria, com taxa dividida pelas frações) está em [analytical-engine.md](./analytical-engine.md), seção 8, e a comparação medida em `tests/models/load-balancing.test.ts`. Health check e pesos são configuração persistente (ADR [0011](../adr/0011-load-balancer-settings-as-component-configuration.md)), lida do mesmo `SimulationInput` pelos dois motores.

## 11. Limites de execução e cancelamento

`executionLimits` v1 protege contra execuções que não terminam ou que consomem memória sem limite:

| Limite                                  | Opção (padrão)                       | Erro                            |
| --------------------------------------- | ------------------------------------ | ------------------------------- |
| Eventos processados                     | `maxEvents` (50 000 000)             | `EVENT_BUDGET_EXCEEDED`         |
| Eventos no mesmo instante, em sequência | `maxEventsAtSameInstant` (1 000 000) | `ZERO_TIME_LOOP`                |
| Eventos pendentes                       | `maxPendingEvents` (5 000 000)       | `PENDING_EVENTS_EXCEEDED`       |
| Requisições em andamento                | `maxInFlightRequests` (1 000 000)    | `TOO_MANY_REQUESTS_IN_FLIGHT`   |
| Chegadas por classe                     | `maxArrivalsPerClass` (10 000 000)   | `ARRIVAL_BUDGET_EXCEEDED`       |
| Retentativas por aresta                 | `MAX_RETRIES_PER_EDGE` (10)          | erro de validação               |
| Tempo simulado                          | `maxSimulatedTimeMs` (sem limite)    | resultado com `truncated: true` |

`cancellation` v1: a opção `shouldCancel` é consultada a cada `cancelCheckIntervalEvents` eventos (1000). Se responde `true`, a execução **para com segurança**: toda chamada em andamento devolve o que segura (núcleos, slots, conexões, CPU e disco compartilhados) **sem que as chamadas que esperavam sejam iniciadas** no lugar, nada mais é agendado e o resultado vem com `cancelled: true`. A geração inicial das chegadas não é interrompível.

### Orçamento de uma execução com todas as requisições (`everyRequest`)

A interface só roda "toda requisição, do começo ao fim" (necessária para medir percentis) depois de estimar o trabalho (`assessRunBudget`, em `application`): requisições esperadas pela carga, e eventos estimados `requisições × (2 + 2 × passos médios × (1 + máx. de retentativas))`, uma estimativa a favor da segurança (conferida contra execuções reais em `tests/models/run-budget.test.ts`).

| Limite                | Aviso (pergunta antes) | Recusa (não roda) |
| --------------------- | ---------------------- | ----------------- |
| Requisições esperadas | 100 000                | 2 000 000         |
| Eventos estimados     | 1 000 000              | 15 000 000        |
| Duração da carga      |                        | 3 600 000 ms      |

Uma execução aprovada recebe `maxEvents = 30 000 000` do motor (o dobro da estimativa recusada): se a estimativa estava baixa, a execução termina com `EVENT_BUDGET_EXCEEDED`. Uma execução recusada ou interrompida por um limite **não tem resultado**: não vira uma execução mais leve (fluida) no lugar, e nada medido por ela aprova um desafio ou um objetivo. Uma execução concluída continua determinística: a mesma entrada e a mesma semente dão o mesmo resumo.

## 12. O que o resultado informa

Por classe: chegadas, concluídas, rejeitadas, expiradas, falhadas, retentativas e latência (média, p50, p95, p99, máxima). Por nó: chegadas, rejeições, recusas, chamadas expiradas na fila, trabalho de CPU desperdiçado, tempo fora do ar, fila (média e pico), consultas por tipo, acertos de cache e a utilização **medida** de cada recurso (CPU, concorrência, fila, conexões, disco, memória). Por par fila→worker, as métricas dos jobs. Os percentis usam um histograma logarítmico com erro relativo de até 1 %; contagem, média, mínimo e máximo são exatos. Os números são os de **uma execução** de uma amostra aleatória: para tirar conclusões, repita com sementes diferentes.

## Hipóteses

- Chegadas de Poisson (ou determinísticas) e, por padrão, tempos de serviço exponenciais; outras distribuições são escolha do usuário.
- Réplicas são agregadas num único pool (slots, núcleos e filas somados). A estratégia do balanceador não é simulada por réplica.
- A latência de uma aresta vale uma vez por chamada; não há tempo de transferência.
- A CPU de um servidor de aplicação ou worker é uma estação FIFO de servidores iguais; processor sharing só existe entre componentes de um mesmo host.
- Os caches seguem a aproximação de Che (itens independentes, LRU, popularidade de Zipf); um acerto encerra o caminho.

## Limitações

- **Transiente inicial.** A execução começa vazia e não descarta um período de aquecimento. Com poucas requisições, as médias ficam abaixo do regime estável. Use execuções longas e várias sementes.
- **Uma execução não é a esperança.** Latências e filas variam de semente para semente; o motor não calcula intervalos de confiança sozinho.
- **Rejeições e carga a jusante.** O DES reduz a carga a jusante quando uma requisição é rejeitada; o motor analítico não (aproximação de primeira ordem). Por isso, por exemplo, a utilização de CPU num servidor com rejeições é menor no DES.
- **Propagação de deadline.** O cancelamento atinge a cadeia de chamadas viva; subárvores já abandonadas antes (trabalho órfão de uma tentativa anterior) continuam até o fim.
- **Retentativas** param quando o cliente desiste.
- **Host.** PS não modela prioridades, troca de contexto nem afinidade; todas as tarefas pesam igual. O teto de IOPS de um nó aninhado limita só a velocidade de uma operação isolada, não o total do nó. A rede não tem contenção (os passos não declaram o tamanho das mensagens), e a memória só gera aviso.
- **Mensagens.** Cada par fila→worker tem a sua própria capacidade; mensagens expiradas são descartadas quando chegam à frente da fila ou no fim da execução. Uma fila que cai não perde mensagens.
- **Cache.** A taxa de consultas é estimada com janelas de 1 s e a taxa de acerto é recalculada a cada 100 ms: mudanças bruscas de carga são seguidas com atraso de cerca de 1 s.
- **Escala.** A geração das chegadas materializa os instantes de cada classe (até `maxArrivalsPerClass`), e o relógio e os eventos usam números de ponto flutuante de 64 bits. O alvo de milhões de requisições por segundo simuladas cabe ao motor híbrido; **não há aqui medição de desempenho nem alegação de escala**.
- **Não são benchmarks:** os números descrevem o modelo, não medições de um sistema real.

## Cenários de validação

O arquivo [`tests/models/convergence.test.ts`](../../tests/models/convergence.test.ts) compara o DES com as fórmulas do motor analítico em casos em que as hipóteses de ambos coincidem. Cada caso roda com **10 sementes fixas**, 200 s de chegadas por execução (dezenas de milhares de requisições), e o teste exige que a diferença entre a média das execuções e a fórmula não passe de **4 erros padrão da média** mais uma folga pequena para o transiente inicial (0,5 % da média nas latências, 0,002 nas utilizações, 0,002 na probabilidade de bloqueio, 0,005 no tamanho de fila). Como as sementes são fixas, o resultado é repetível. Valores medidos na última execução (`bun run test`), em ms:

| Caso                              | Grandeza                               | Analítico | DES (média ± erro padrão) |
| --------------------------------- | -------------------------------------- | --------- | ------------------------- |
| M/M/1, ρ = 0,5 (50 req/s, 10 ms)  | latência média                         | 20,000    | 19,998 ± 0,163            |
| M/M/1, ρ = 0,5                    | utilização da CPU                      | 0,5000    | 0,5003                    |
| M/M/1, ρ = 0,8 (80 req/s, 10 ms)  | latência média                         | 50,000    | 49,226 ± 1,064            |
| M/M/1, ρ = 0,8                    | utilização da CPU                      | 0,8000    | 0,8006                    |
| M/M/4, ρ = 0,8 (320 req/s, 10 ms) | latência média                         | 17,455    | 17,329 ± 0,155            |
| M/M/2/4 (240 req/s, 10 ms)        | probabilidade de bloqueio              | 0,29872   | 0,29921 ± 0,00098         |
| M/M/2/4                           | latência média das requisições aceitas | 15,029    | 15,005 ± 0,034            |

Além disso, o teste verifica que o erro padrão cai pelo menos pela metade ao multiplicar por 16 a duração da execução (a teoria dá um quarto), que é o comportamento de uma estimativa que converge.

Outros testes cobrem propriedades do próprio DES: determinismo (`determinism.test.ts`), números aleatórios comuns (`common-random-numbers.test.ts`) e invariantes por propriedade, com arquiteturas aleatórias, falhas e filas (`simulation-invariants.test.ts`): cada requisição termina exatamente uma vez, filas e latências nunca são negativas, os percentis são monotônicos, os jobs fecham as contas e nenhum recurso fica retido ao fim de uma execução completa. Um teste à parte confirma que o cancelamento devolve tudo o que estava retido.

## Referências

- L. Kleinrock, _Queueing Systems, Volume 1: Theory_, Wiley, 1975, e _Volume 2: Computer Applications_, Wiley, 1976 (processor sharing).
- D. Gross, J. F. Shortle, J. M. Thompson, C. M. Harris, _Fundamentals of Queueing Theory_, 4ª ed., Wiley, 2008.
- A. M. Law, _Simulation Modeling and Analysis_, 5ª ed., McGraw-Hill, 2014 (números aleatórios comuns, análise de saída).
- H. Che, Y. Tung, Z. Wang, "Hierarchical Web caching systems: modeling, design and experimental results", _IEEE JSAC_ 20(7), 2002.
- C. Masson, R. E. Jones, J. E. Rolke, "DDSketch: a fast and fully-mergeable quantile sketch with relative-error guarantees", _VLDB_ 2019 (histograma dos percentis).
- [Motor analítico](./analytical-engine.md), [cache de Che](./cache-che.md) e [cargas e fluxos aleatórios](./workload-and-random-streams.md).

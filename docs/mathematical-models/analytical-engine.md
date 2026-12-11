# Motor analítico

Versão do motor: **1.1.0**. Código: `packages/analytical-engine`. O motor recebe um `SimulationInput` (contrato de `simulation-core`), analisa a arquitetura **no pico da carga** e devolve, por componente, a utilização de cada recurso, o gargalo, a latência por classe de requisição e o espaço restante para crescer. É uma função pura: a mesma entrada dá sempre o mesmo resultado.

## Visão geral do método

1. **Fluxo** (`flow` v1): distribui a taxa de pico entre as classes pela mistura de pesos e propaga pelos passos de cada caminho.
2. **Cache** (`cache` v1): a taxa de acerto de cada cache é resolvida junto com o fluxo (ver [cache-che.md](./cache-che.md)).
3. **Host** (`hostContention` v1): componentes aninhados num servidor físico compartilham seus recursos.
4. **Estações** (`queueing` v1): a CPU de cada componente é uma fila M/M/c; o pool de conexões do banco também; os slots de concorrência dos servidores de aplicação são uma fila M/M/c/K.
5. **Tempos**: tempo de cada passo, tempo de retenção do slot (`hold time`) e latência da classe.
6. **Assíncrono** (`asyncPath` v1): o caminho atrás de cada fila de mensagens.
7. **Gargalo**: o recurso mais carregado da arquitetura.

## 1. Fluxo por classe de requisição

Seja `Λ` a taxa de pico do perfil de carga, `w_c` o peso da classe `c` na mistura e `Λ_c = Λ · w_c / Σ w`. Os passos de uma classe formam um caminho **linear**; o passo `i` é chamado pelo passo anterior mais próximo ao qual o seu componente está ligado por um caminho que só atravessa balanceadores de carga (que são transparentes: acrescentam latência de rede e nenhum passo).

Cada passo `i` é alcançado com a probabilidade `r_i`, produto de `(1 − h_k)` sobre todos os caches `k` anteriores no caminho, onde `h_k` é a taxa de acerto do cache: **um acerto encerra o caminho**. A taxa que chega ao passo é `Λ_c · r_i`. Os passos depois de uma fila de mensagens são **jobs**: chegam à taxa da publicação.

A taxa que chega a um componente é a soma, sobre as classes e os passos nele, de `Λ_c · r_i`.

## 2. CPU e concorrência

- **CPU:** a capacidade é `réplicas × núcleos` (limitada pelo teto de núcleos do nó, se houver). A demanda é `Σ taxa · tCPU / 1000`, em núcleos. A utilização é demanda sobre capacidade.
- **Concorrência (Lei de Little):** o número médio de slots em uso é `L = λ · W`, em que `W` é quanto tempo uma requisição **mantém o slot**, incluindo o tempo que ela espera por dependências. Um chamador não usa CPU enquanto espera, mas continua com o slot. O tempo de retenção de um passo é

  `H_i = T_i + Σ_filhos síncronos p_j · (latência_ij + espera_j + H_j)`

  em que `T_i` é o tempo do passo no componente, `p_j` é a probabilidade condicional de a chamada ocorrer (por exemplo, um miss de cache) e `espera_j` é a espera do filho por um slot. Chamadas atrás de uma fila não entram: o chamador não as espera.

## 3. Filas (`queueing` v1)

Todas as fórmulas usam taxas em eventos por segundo. `λ` é a chegada, `μ` a taxa de serviço de um servidor, `c` o número de servidores, `a = λ/μ` a carga oferecida e `ρ = a/c`.

- **M/M/1:** `L = ρ/(1−ρ)`, `W = 1/(μ−λ)`, `Wq = ρ/(μ−λ)`. É M/M/c com `c = 1`.
- **Erlang B**, por recorrência estável: `B(0)=1`, `B(k) = a·B(k−1) / (k + a·B(k−1))`.
- **Erlang C:** `C = B / (1 − ρ(1 − B))`, a probabilidade de esperar numa M/M/c.
- **M/M/c** (estável se `ρ < 1`): `Lq = C·ρ/(1−ρ)`, `Wq = Lq/λ`, `W = Wq + 1/μ`, `L = Lq + a`. Com `ρ ≥ 1` a fila é instável e o modelo devolve tempos infinitos.
- **M/M/c/K:** com no máximo `K` requisições no sistema, as probabilidades de estado são `p_n ∝ aⁿ/n!` para `n ≤ c` e `p_n ∝ (a^c/c!)·(a/c)^(n−c)` para `n > c`. Calculadas em escala logarítmica, para que milhares de servidores não estourem. `P_bloqueio = p_K`, `λ_efetivo = λ(1−P_bloqueio)`, `W = L/λ_efetivo`. Sempre estável.
- **CPU como fila:** M/M/c com `c = ⌊núcleos⌋` servidores, cada um à velocidade `núcleos/c`, de modo que a capacidade total seja exata (meio núcleo é um servidor à metade da velocidade).

## 4. Contenção do host (`hostContention` v1)

Componentes aninhados num servidor físico compartilham a CPU, o disco (IOPS) e a rede por **compartilhamento de processador**. Com demanda total `D` e capacidade `C` de um recurso, a fatia de cada componente é proporcional à sua demanda: se `D ≤ C` ninguém é afetado; se `D > C`, todos recebem `1/s` do que pedem, com `s = D/C`. O fator de desaceleração do host é o maior `s` entre CPU, disco e rede (mínimo 1). Um componente num host saturado nunca está menos carregado do que o host, e seus tempos de serviço são multiplicados por `s`. Memória é uma alocação, não uma taxa: o host com memória sobrecomprometida é marcado como saturado, sem fator de desaceleração. Os tetos opcionais por nó reduzem a capacidade do nó, nunca a aumentam.

## 5. Banco de dados (`database` v1)

O custo de cada passo (CPU, IOPS e tempo de retenção de conexão) é declarado pela classe de requisição, junto com o tipo de consulta (`point-read`, `range-read`, `write`). O banco soma por tipo e confronta três limites: núcleos de CPU (M/M/c), IOPS de disco e o pool de conexões (M/M/c com `c = maxConnections` e serviço igual ao tempo de retenção). O tempo de um passo no banco é `max(tCPU, retenção) + espera por CPU + espera por conexão`.

## 6. Caminho assíncrono (`asyncPath` v1)

A requisição termina ao publicar. A mensagem vira um job com métricas próprias. Os workers formam uma M/M/c/K em que `c` é o número de slots de job, o serviço é o tempo de retenção do job (limitado também pela CPU) e `K = c + maxMessages`. Quando a taxa de publicação supera o que os workers completam, o backlog cresce na diferença e o modelo informa em quantos segundos a fila enche (`maxMessages / (λ − capacidade)`) e se a idade das mensagens passa da retenção. Uma fila sem consumidor é saturada.

## 7. Gargalo e espaço para crescer

O gargalo é o recurso de maior utilização em toda a arquitetura. Como todas as demandas são lineares na taxa de chegada, a taxa que o encheria é `Λ / utilização`, o que dá o **fator de espaço** (`1/utilização`). Utilizações infinitas (um chamador que retém slots porque algo a jusante não acompanha) só são reportadas quando não há um recurso com valor finito, pois são sintoma, não causa.

Limiares: um recurso é **alto** a partir de 70% de utilização e **saturado** a partir de 100%.

## 8. Balanceamento de carga entre réplicas (`loadBalancing` v1)

Um servidor de aplicação ou worker com `R` réplicas atrás de um balanceador (round robin, menor número de conexões ou ponderado) **deixa de ser um único pool** e passa a ser `R` estações independentes, cada uma com a sua CPU (`núcleos/R`), os seus slots e a sua fila (`slots/R` e `fila/R`). A réplica `i` recebe a fração `s_i` da taxa: `1/R` para round robin e menor número de conexões (réplicas idênticas), e `w_i / Σw` para o ponderado, com os pesos da **conexão que sai do balanceador para o nó** (`replicaWeights`, guardados no projeto; lista vazia ou peso ausente vale 1). A opção `AnalyticalOptions.replicaWeights` (por balanceador) só existe como _override_ de teste e prevalece sobre a conexão. Cada estação é uma M/M/c e uma M/M/c/K, com a taxa `s_i · λ`. As métricas do nó somam ou ponderam as das réplicas: probabilidade de bloqueio `Σ s_i · P_i`, espera `Σ s_i · W_i` e fila `Σ L_i`.

**Hipóteses e limitações deste modelo.**

- O fluxo que chega a cada réplica é tratado como de **Poisson** (desbaste aleatório da taxa do nó). As estratégias reais distribuem as chamadas de outra forma (em rodízio, ou pela réplica menos carregada), e o modelo não captura essa diferença.
- O menor número de conexões **reage ao estado** das réplicas; o modelo analítico usa a mesma fração `1/R` do round robin e **não distingue as duas estratégias**.
- **Não modela** health check, falhas (de réplica ou de nó), recuperação nem contrapressão: é um modelo de regime estável. Os pesos são lidos, mas `healthCheck` do balanceador não tem efeito no motor analítico. Esses comportamentos só existem no DES.
- Réplicas são idênticas entre si (mesmos núcleos, slots e fila); só a fração da taxa muda com os pesos.
- Pesos além do número de réplicas são ignorados; réplicas sem peso valem 1.
- Sem balanceador na frente, o nó continua sendo um pool só.

**O que foi observado, e só isso.** Comparando com o DES em 18 pontos (3 réplicas de 2 slots e fila de 2, a 150, 250 e 400 req/s; 2 réplicas de 4 slots e fila de 1 a 300 req/s; 4 réplicas de 1 slot e fila 0 a 200 req/s; 4 réplicas de 8 slots e fila 8 a 900 req/s), todos com chegadas de Poisson e serviço exponencial, a probabilidade de bloqueio do modelo analítico ficou **igual ou acima** da do DES. Com tempos de serviço lognormais (coeficiente de variação 2) a diferença encolheu (0,082 no DES contra 0,094 na fórmula, a 400 req/s, em round robin), o que indica que a relação **pode não valer** em outras condições. Isto é uma observação sobre esses cenários, não uma propriedade geral: o modelo analítico **não é** um limite superior do DES, e nenhuma conclusão deve depender disso. A comparação com números está em `tests/models/load-balancing.test.ts`, que verifica o cenário de 3 réplicas a 400 req/s e a latência dentro de 15 %, e deixa explícito que é uma observação.

## Hipóteses

- Chegadas de Poisson e tempos de serviço exponenciais em cada estação (M/M).
- O estado estável existe: a análise é feita no pico, como se ele durasse para sempre.
- As classes veem o mesmo tempo médio de espera em cada componente.
- Os componentes são independentes entre si além do fluxo (a saída de uma M/M/c estável é de Poisson, teorema de Burke).
- Rejeições não reduzem a carga a jusante (primeira ordem).

## Limitações

- **Picos curtos:** um pico que dura menos do que a constante de tempo do sistema satura menos do que o modelo de regime estável prevê. Rampas e rajadas são analisadas pelo pico.
- **Variabilidade:** tempos de serviço reais costumam ter variância diferente da exponencial; as esperas reais podem diferir.
- **Retentativas e timeouts** entre componentes não amplificam a carga neste modelo; fazem parte do motor de eventos discretos.
- **Rede:** só o tráfego de retorno dos caches é modelado, porque os passos das classes não declaram o tamanho das mensagens.
- **Memória:** só os caches declaram memória; a demanda de memória de um host é um limite inferior.
- **Vários consumidores** de uma mesma fila: considera-se o worker com mais jobs.
- **Não são benchmarks:** os números descrevem o modelo, não medições de um sistema real.

## Referências

- L. Kleinrock, _Queueing Systems, Volume 1: Theory_, Wiley, 1975.
- D. Gross, J. F. Shortle, J. M. Thompson, C. M. Harris, _Fundamentals of Queueing Theory_, 4ª ed., Wiley, 2008.
- J. D. C. Little, "A Proof for the Queuing Formula: L = λW", _Operations Research_ 9(3), 1961.
- A. K. Erlang, 1917 (fórmulas B e C); P. J. Burke, "The Output of a Queuing System", _Operations Research_ 4(6), 1956.

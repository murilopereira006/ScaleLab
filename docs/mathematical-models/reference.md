# Referência consolidada da matemática da simulação

Esta página reúne, em um só lugar, as fórmulas que produzem os números do ScaleLab e as hipóteses e limitações de cada uma. Ela **não substitui** os documentos de cada modelo (ligados em cada seção, com a derivação e os cenários de validação): serve para achar rapidamente de onde vem um número e o que ele não promete. Os resultados são estimativas de um modelo, não medições de um sistema real.

Convenções: taxas em requisições (ou eventos) por segundo, tempos em milissegundos salvo onde a fórmula diz segundos, dinheiro na moeda do catálogo de preços. `λ` é uma taxa de chegada, `μ` a taxa de serviço de um servidor, `c` o número de servidores e `ρ = λ/(c·μ)` a utilização.

## 1. Quem calcula o quê

| Pergunta                                                                | Quem responde                   | Natureza do número                                                         |
| ----------------------------------------------------------------------- | ------------------------------- | -------------------------------------------------------------------------- |
| Onde é o gargalo e quanto espaço sobra?                                 | Motor analítico                 | Regime estável, no pico da carga                                           |
| Como o sistema se comporta no tempo, com filas, timeouts e falhas?      | DES                             | Simulação requisição a requisição, reproduzível pela semente               |
| Como simular uma arquitetura grande ou ociosa sem perder o que importa? | Híbrido (fluido + DES)          | Médias estimadas nas partes fluidas, requisição a requisição nas discretas |
| Quanto custa?                                                           | Estimador de custos             | Capacidade provisionada e tráfego, a partir de um catálogo de preços       |
| O serviço cumpre o que se pede?                                         | Avaliação de SLOs e de desafios | Comparação de números medidos com metas                                    |

Toda execução registra as versões dos modelos (`engine.modelVersions`), a semente e o log de intervenções: com eles o resultado se reproduz exatamente.

## 2. Carga de trabalho

Ver [workload-and-random-streams.md](./workload-and-random-streams.md).

- Perfis `λ(t)`: constante `r`; rampa linear de `r_início` a `r_fim`; pico `r_pico` em `[início, início+duração)` e `r_base` fora; rajada `r_rajada` nos primeiros `d` ms de cada período `P` e `r_base` no resto.
- Pico = maior valor do perfil; total esperado = `Σ média do segmento × duração`.
- Chegadas de Poisson (intervalos exponenciais, por amostragem de um processo não homogêneo) ou determinísticas; cada fonte tem seu próprio fluxo aleatório, derivado da semente.
- Requisições por classe: `Λ_c = Λ · w_c / Σw`.

## 3. Fluxo, CPU e filas (motor analítico)

Ver [analytical-engine.md](./analytical-engine.md).

- Alcance de um passo: `r_i = Π_k (1 − h_k)` sobre os caches anteriores (um acerto encerra o caminho). Taxa no passo: `Λ_c · r_i`.
- CPU: capacidade `réplicas × núcleos`; utilização `Σ taxa × tCPU / 1000 / capacidade`.
- Slots em uso (lei de Little): `L = λ · W`, com `W` o tempo que o slot é mantido, inclusive a espera por dependências: `H_i = T_i + Σ_filhos síncronos p_j (latência_ij + espera_j + H_j)`.
- Erlang B: `B(0)=1`, `B(k) = a·B(k−1)/(k + a·B(k−1))`, com `a = λ/μ`. Erlang C: `C = B / (1 − ρ(1−B))`.
- M/M/c estável (`ρ<1`): `Lq = C·ρ/(1−ρ)`, `Wq = Lq/λ`, `W = Wq + 1/μ`. M/M/1 é o caso `c=1`: `W = 1/(μ−λ)`.
- M/M/c/K: `p_n ∝ aⁿ/n!` (n ≤ c) e `p_n ∝ (a^c/c!)(a/c)^(n−c)` (n > c); bloqueio `p_K`; `λ_efetivo = λ(1−p_K)`.
- Limiares: **alto** a partir de 70% de utilização, **saturado** a partir de 100%. Fator de espaço `= 1/utilização` do gargalo.

**Limitações:** M/M (chegadas de Poisson e serviço exponencial); picos curtos saturam menos que o regime estável prevê; retentativas e timeouts não amplificam a carga (só no DES); o recurso de memória é uma alocação, não uma taxa.

## 4. Host compartilhado, balanceamento e banco

- Processor sharing do host: com demanda `D` e capacidade `C` de um recurso, desaceleração `s = max(1, D/C)`; o fator do host é o maior `s` entre CPU, disco e rede. O tempo de serviço de um componente aninhado é multiplicado por `s`. No DES o compartilhamento é por tempo virtual (ADR 0010).
- Balanceamento: com `R` réplicas, cada uma é uma estação própria com `1/R` dos núcleos, dos slots e da fila e recebe a fração `1/R` (rodízio e menor número de conexões) ou `w_i/Σw` (ponderado) da taxa. Métricas do nó: bloqueio `Σ s_i P_i`, espera `Σ s_i W_i`, fila `Σ L_i`.
- Banco de dados: três limites: núcleos (M/M/c), IOPS e conexões (M/M/c com `c = maxConnections` e serviço igual ao tempo de retenção). Tempo de um passo: `max(tCPU, retenção) + espera pela CPU + espera por conexão`. Pode ser o pool de conexões, e não a CPU, o que acaba primeiro.
- Caminho assíncrono: a requisição termina ao publicar; os workers formam uma M/M/c/K com `K = c + maxMessages`. Se a taxa de publicação passa da que os workers completam, o backlog cresce na diferença e a fila enche em `maxMessages / (λ − capacidade)` segundos.

**Limitações:** o fluxo por réplica é tratado como de Poisson; round robin e menor número de conexões não se distinguem no analítico; health check, falhas e recuperação só existem no DES; réplicas são idênticas.

## 5. Cache

Ver [cache-che.md](./cache-che.md).

- Popularidade de Zipf: `p_i = i^(−α) / Σ_j j^(−α)`. Capacidade `B = memória / tamanho do item`.
- Aproximação de Che (LRU): `t_c` resolve `Σ_i (1 − e^(−λ p_i t_c)) = B`; taxa de acerto `h = Σ_i p_i (1 − e^(−λ p_i τ))` com `τ = min(t_c, TTL)`. Cache frio: `τ(t) = min(t, τ)`.
- No DES o cache é um LRU simulado, que enche com os próprios erros; o híbrido usa a fórmula para a parte fluida, com aquecimento **linear** de 5% a 100% (aproximação).

**Limitações:** requisições independentes (sem localidade temporal), só LRU, TTL de ociosidade, sem invalidação por escrita.

## 6. Simulação de eventos discretos

Ver [discrete-event-engine.md](./discrete-event-engine.md).

- Relógio virtual e fila de eventos determinística (empates desfeitos por ordem de criação); cada requisição percorre o caminho da sua classe, gerado por "gerações" de caminho.
- Tempo de serviço: distribuição configurável em torno da média de CPU declarada; filas limitadas rejeitam quando cheias; timeouts do cliente e das conexões deixam trabalho órfão; retentativas com recuo e jitter.
- Reconfiguração viva (ADR 0016 e 0018): escalar, acrescentar um cache, acrescentar uma classe e promover um nó fluido a discreto mantêm filas, chamadas em curso, caches, prazos, relógio e fluxos aleatórios; o trabalho semeado de um nó promovido vem do valor esperado do último quadro fluido.
- Utilização de uma réplica: integral da capacidade sobre a janela em que ela fez parte do nó (uma réplica retirada deixa de entrar na média depois de sair).

**Limitações:** a precisão estatística de uma execução é a de uma amostra: para comparar duas arquiteturas, use a mesma semente e carga (o antes e depois faz isso) ou repita com sementes diferentes (Monte Carlo e intervalos de confiança).

## 7. Motor híbrido

Ver [hybrid-engine.md](./hybrid-engine.md).

- Planejamento de modos: um nó com utilização no pico a partir do limiar (`busyThreshold`, padrão 0,7) é simulado requisição a requisição, junto com seus vizinhos; o resto é fluido. Nós discretos permanecem discretos.
- Passo fluido: o modelo analítico em regime estável para a taxa média do passo; fila esperada `taxa × espera` (lei de Little).
- Acoplamento nas fronteiras: lotes de tráfego agregado entram no DES como chegadas; o que sai do DES alimenta o fluido.
- Erro medido contra o DES puro: de −4% a +2,4% na latência média nos cenários de teste (tabela no documento do motor); **não** é um limite geral.

**Percentis:** só são medidos quando toda requisição foi simulada do começo ao fim (arquitetura toda discreta; `everyRequest` na execução). Com parte do caminho fluida, só há médias, e os percentis são "indisponíveis": a interface e os SLOs os tratam como desconhecidos.

## 8. Telemetria

- Histograma de latência de baldes fixos (limites 1, 2, 5, 10, 20, 50, ... 60 000 ms): o percentil `p` é o valor interpolado linearmente dentro do balde em que a contagem acumulada atinge `p × total`, limitado entre o menor e o maior valor visto; o erro é menor que a largura desse balde.
- Utilização de um recurso: tempo ocupado sobre o tempo disponível (integral da capacidade); status `idle`, `ok`, `high` (≥ 70%) e `saturated` (≥ 100%).
- Traces e logs sintéticos são amostras rotuladas como simuladas; o modo fluido não os tem.

## 9. Custos

Ver o catálogo em `packages/cost-estimator` e a [ADR 0017](../adr/0017-costs-objectives-and-advisor.md) e [0018](../adr/0018-fidelity-and-portability-adjustments.md).

- Computação: `núcleos × horas × preço do núcleo-hora + GiB × horas × preço do GiB-hora`: o que fica provisionado é pago ocioso ou não.
- Armazenamento: `GiB × (horas/730) × preço do GiB-mês + IOPS provisionados × (horas/730) × preço do IOPS-mês`, com IOPS provisionados `= max(0, IOPS − IOPS incluídos)`.
- Rede: `GiB enviados × preço do GiB`. GiB enviados `= taxa média × 3600 × horas × bytes por resposta / 2³⁰`.
- Filas: `mensagens × 3 requisições cobradas × preço por milhão / 10⁶` (publicar, receber e apagar).
- Máquina própria: preço de compra menos valor residual, dividido pelas horas de vida, vezes a fração de máquina (`núcleos/núcleos da máquina`), mais energia: `(ocioso + (pico − ocioso) × utilização) × PUE × horas / 1000 × preço do kWh`.
- Perfil de carga ao longo do período: a média `Σ parte do período × carga` escala o que flui (tráfego de saída, mensagens, utilização para a energia); núcleos, memória e disco continuam pagos pelo período inteiro.
- Eficiência: custo por requisição bem-sucedida `= custo do período / requisições bem-sucedidas`. As falhas custam o mesmo e não rendem nada, então encarecem cada sucesso.
- Preço que o catálogo não tem fica fora do total e é listado; nunca é inventado.

**Limitações:** um preço por recurso (sem faixas nem franquias gratuitas), sem pessoas, sala, rede interna ou impostos; os preços da AWS foram lidos da Price List oficial em 2026-12-12 e envelhecem.

## 10. Objetivos e desafios

- Um objetivo compara uma métrica medida com uma meta: `max` (não pode passar) ou `min` (não pode ficar abaixo). Sem medida o resultado é `unknown`, nunca "cumprido".
- `all`: violado se uma parte é violada, `unknown` se nenhuma é violada e uma é desconhecida; `any`: cumprido se uma parte é cumprida.
- Desafio: veredito `passed` só com todos os objetivos e o orçamento cumpridos; `failed` assim que um é violado; `unknown` se algo não foi medido. O orçamento usa os preços e as premissas do próprio desafio, e a carga, a semente e as classes não podem ser mudadas por quem joga.

## 11. O que nenhum modelo aqui promete

- Reproduzir um sistema real: os números descrevem o modelo.
- Cobrir contenção de rede entre componentes, replicação e travas de banco, ordem e duplicação de mensagens, nem falhas parciais além das injetadas.
- Estimativa de custo como fatura ou cotação.

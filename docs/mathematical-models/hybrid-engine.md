# Motor híbrido (fluido + DES)

Versão do motor: **0.2.1** (a 0.1.0 reiniciava a região quando um nó fluido passava a discreto; a 0.2.0 podia dar um número negativo de requisições atendidas num passo em que a região perdia, por timeout, mais do que chegou nele) (modelos `trafficBatches`, `fluid` e `modePlanner` na versão 1, `boundaryCoupling` na versão 2: a taxa de perda da região num passo é limitada a 1). Código: `packages/hybrid-engine`. Decisões: [ADR 0002](../adr/0002-hybrid-engine-with-static-mode-assignment.md), [ADR 0012](../adr/0012-fluid-to-des-coupling-at-mode-boundaries.md) e [ADR 0013](../adr/0013-hybrid-engine-depends-on-simulation-core.md).

O motor híbrido simula **como fluxo** os nós que estão longe da saturação e **requisição a requisição** (com o motor de eventos discretos) os nós ocupados e seus vizinhos. Ele só orquestra: as fórmulas são do motor analítico e as filas e os eventos são do DES. O objetivo é poder modelar cargas muito altas sem simular cada requisição onde isso não muda o resultado. Os resultados são **estimativas de um modelo**, e a diferença para o DES puro está medida abaixo.

## Método

1. **Lotes de tráfego.** A carga é cortada em passos (padrão: um décimo da execução, no máximo 100 ms) e cada passo recebe a **contagem esperada** de requisições de cada classe: a área sob a taxa, que é linear em cada trecho do perfil (rampa, pico, rajada).
2. **Planejamento de modos (estático).** Antes da execução, o motor analítico avalia a arquitetura **no pico** do perfil. Um nó é _ocupado_ se o recurso mais carregado atinge 70 % (ou é infinito); seus vizinhos diretos vão para o DES com ele, para que a fronteira fique entre nós longe da saturação; nós aninhados no mesmo servidor ficam no mesmo modo. O gerador de tráfego não é simulado.
3. **Parte fluida.** Em cada passo, os nós fluidos estão no estado de regime estável que os modelos analíticos dão para a taxa média do passo (utilização, espera por slot, bloqueio). Passos com a mesma taxa reaproveitam a análise.
4. **Região discreta.** Cada classe é dividida no seu primeiro passo discreto: o que vem antes é fluido, e dali em diante a região roda os passos discretos **e tudo o que eles chamam**. Um nó fluido chamado pela região vira uma **estação de atraso** (um nó sem fila) com o tempo que os modelos analíticos dão a ele, ponderado pela chance de um cache fluido acima deixar a chamada passar. As chegadas da região são a carga da classe, desbastada pela chance de os caches fluidos acima do primeiro passo discreto deixarem a requisição chegar até lá, num fluxo aleatório próprio da fronteira (`boundary:<classe>`).
5. **Acoplamento em cada passo.** A região roda até o fim do passo; mede-se o que ela devolveu (atraso médio e fração perdida). A latência da classe é a latência da parte fluida mais a chance de chegar à região vezes o atraso medido nela; as requisições completadas são as da parte fluida menos a perda da região.
6. **Intervenções e novo planejamento.** Uma execução é a semente mais o log de intervenções. Cada uma entra em vigor no início do primeiro passo que começa em ou depois do seu instante, e os modos são planejados de novo então. Falha e recuperação agem sobre a região como ela está; uma mudança de réplicas muda a arquitetura, então a região recomeça a partir do novo plano (o que estava no sistema termina primeiro, e as filas começam vazias).
7. **Snapshots.** `HybridSnapshot` é um dado simples (tempo, modos, totais por classe, contadores da região, último passo, replanejamentos, nós fora do ar) para inspeção. Tirá-lo não muda a execução.

## Hipóteses

- A parte fluida está em regime quase estacionário: a taxa muda mais devagar do que o sistema relaxa. Vale para os nós abaixo do limiar, por construção do planejador.
- Os caminhos das classes são lineares e as chamadas, em sequência (como nos outros motores).
- As chegadas na fronteira fluido → DES são de Poisson (ou determinísticas, conforme o modelo de chegada), e não a saída irregular que o fluido teria.

## Limitações

- **O planejamento é estático.** Só muda nos pontos de intervenção. Um nó que fica ocupado no meio da execução sem intervenção continua fluido.
- **Replanejamentos preservam a região.** Escalar e adicionar um cache reconfiguram a mesma sessão do DES (ver [ADR 0016](../adr/0016-live-reconfiguration-of-the-discrete-event-session.md)): filas, chamadas em andamento, caches, prazos, relógio, fluxos aleatórios e eventos pendentes continuam. A região só reinicia quando um nó que era fluido passa a ser simulado um a um, ou quando uma classe passa a alcançar a região; nesse caso a região antiga termina o que tem "instantaneamente" e uma nova começa vazia.
- **Nós simulados um a um continuam assim.** Depois de simulado um a um, um nó não volta a ser fluido na execução (voltar perderia suas filas); o custo é só de tempo de cálculo.
- **Estações de atraso** não têm fila nem rejeição: um nó fluido chamado pela região nunca recusa chamadas nem tem sua carga de pico representada na região. Seu tempo é o de regime estável, pelo pico da carga.
- **Chegadas da região em função do pico.** A chance de uma requisição chegar à região (caches fluidos acima) vem da análise no pico, constante na execução.
- **Percentis.** A parte fluida só tem médias; o resultado do híbrido traz médias, e percentis só existem na região (`regionSegments`).
- **Uma falha num nó fluido** perde toda requisição que o atravessa enquanto ele está fora; não há novas tentativas nem recuperação gradual na parte fluida.
- **As intervenções de escala** só valem para servidores de aplicação e workers.
- **Escala medida, não prometida.** O benchmark ([hybrid-engine.md](../benchmarks/hybrid-engine.md)) mede uma arquitetura em uma máquina; ele não afirma nada sobre outras.

## Aproximações do modo fluido

São as simplificações que a parte fluida faz, e que não foram substituídas por um modelo mais fino. Elas valem para os nós em modo fluido; os nós em modo discreto são simulados requisição a requisição.

- **Regime estacionário por passo.** Cada passo resolve o modelo analítico para a taxa média daquele passo, sem memória do passo anterior: filas e atrasos de transição não são carregados de um passo para o seguinte.
- **Fila esperada pela lei de Little.** O campo `queued` de um nó fluido é `taxa × espera média`, um valor esperado (não inteiro), e não uma fila contada.
- **Aquecimento linear do cache adicionado ao vivo.** Um cache criado por `add-cache` e simulado na parte fluida usa, durante o tempo de aquecimento do modelo de Che (`warmUpSeconds` da análise), só a parcela já preenchida da sua memória, crescendo linearmente de 5% a 100% em passos de 5%. É uma aproximação: o preenchimento real depende dos _misses_ e não é linear. Os caches simulados na região discreta enchem por simulação.
- **Percentis e _traces_.** A parte fluida só tem médias; _traces_ e logs sintéticos só existem para nós discretos. Um resultado só traz percentis quando toda requisição foi simulada do começo ao fim (`busyThreshold: 0`); caso contrário eles são indisponíveis e nunca são emprestados da parte discreta.
- **Trabalho de um nó que passa a discreto.** A ocupação e a fila que um nó promovido recebe vêm da utilização e da fila esperada do último quadro fluido (tempo médio de serviço em cada requisição semeada): conserva o trabalho, mas não é a distribuição real (ADR 0018).
- **Conexões de entrada.** Os quadros contam chamadas por nó, não por conexão; a animação reparte as chegadas igualmente entre as conexões de entrada.

## Erro medido contra o DES puro

Médias de 3 sementes (1, 2 e 3), 60 s de carga, arquitetura de `packages/hybrid-engine/src/testing/architectures.ts` (balanceador, servidor, banco e um segundo servidor chamado depois do banco). O erro de latência é `(híbrido − DES) / DES`. O teste `accuracy.test.ts` roda estes casos e falha se o erro passar das tolerâncias da última coluna.

| Caso                                      | Latência DES (ms) | Latência híbrido (ms) | Erro    | Diferença na fração concluída | Utilização da CPU do banco (DES / híbrido) | Tolerância no teste |
| ----------------------------------------- | ----------------- | --------------------- | ------- | ----------------------------- | ------------------------------------------ | ------------------- |
| tudo fluido, 300 req/s                    | 7,001             | 7,053                 | +0,75 % | 0                             | 0,297 / 0,300                              | 3 %                 |
| banco a 80 %, 800 req/s                   | 9,933             | 9,786                 | −1,48 % | 0                             | 0,797 / 0,799                              | 5 %                 |
| banco a 90 %, 900 req/s                   | 14,645            | 14,580                | −0,44 % | 0                             | 0,897 / 0,899                              | 5 %                 |
| banco sobrecarregado (120 %), 1.200 req/s | 3.219,118         | 3.089,658             | −4,02 % | 0,0005                        | 1,000 / 1,000                              | 8 %                 |
| rampa de 100 a 900 req/s                  | 8,738             | 8,949                 | +2,41 % | 0                             | 0,498 / 0,499                              | 6 %                 |
| outro nó ocupado (3.000 req/s)            | 7,349             | 7,334                 | −0,20 % | 0                             | 0,187 / 0,188                              | 5 %                 |

Estes números são de uma execução em 2026-12-11 e descrevem estes cenários; **não** são um limite de erro geral. O erro é maior com a carga em rampa (o transiente que a aproximação em regime quase estacionário não vê) e com o banco sobrecarregado (a latência é dominada por uma fila que cresce, e uma diferença de poucos por cento em cima de milhares de milissegundos é sensível à semente). Uma versão anterior deste motor somava duas vezes o tempo do primeiro passo das classes que a região roda por inteiro, com erro de até 14 %; foi corrigida e o teste cobre a correção.

## Referências

- [Motor analítico](./analytical-engine.md) e [motor de eventos discretos](./discrete-event-engine.md).

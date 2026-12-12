# 0016. Reconfiguração viva da sessão do DES

- **Status:** Accepted
- **Data:** 2026-12-12
- **Seções do roadmap afetadas:** 7 e 8 (correção de fidelidade, fora da numeração do plano)
- **Autorização:** o Murilo autorizou a opção A (cartão de decisão "A: reconfigurar sessão viva"): mudança de contrato do DES e do `hybrid-engine`.

## Contexto

O DES montava o modelo uma vez. Escalar e `add-cache` (ADR 0015) mudam a arquitetura, e o híbrido contornava isso fechando a região discreta (as requisições em andamento terminavam "de graça") e abrindo outra sessão vazia. Isso apagava filas, chamadas em andamento, caches aquecidos, prazos, o relógio, os geradores aleatórios e os eventos pendentes, e podia melhorar artificialmente os números depois de uma intervenção. O DES puro recusava as duas ações.

## Decisão

1. **`Simulation.reconfigure(input)`** troca a arquitetura de uma sessão viva, sem reiniciá-la. Os mesmos estado, relógio, fluxos aleatórios e eventos pendentes continuam. As classes de requisição não mudam (mesmos ids, mesma ordem); nada é removido.
   - **Escalar um nó que é um só pool:** o `ResourcePool`, o `CpuStation` e a fila de espera ganham `resize`/`setCapacity`. Quem espera aproveita a capacidade nova na hora. Um corte só vale conforme as chamadas devolvem unidades: quem as segura as mantém e nada novo entra até caber. Antes, quem tirava da fila sem conseguir adquirir perdia a chamada em silêncio: agora só se tira da fila quando há unidade livre.
   - **Escalar um nó balanceado réplica por réplica:** réplicas novas entram vazias (e herdam uma falha do nó inteiro, se houver); réplicas retiradas ficam marcadas (`retired`): servem o que seguram e não recebem nada novo, nem do balanceador nem do consumo de mensagens. Réplicas retiradas voltam ao serviço, as primeiras, num aumento posterior.
   - **Adicionar um cache:** é um nó novo, e começa vazio mesmo com `cacheStart: "warm"`.
2. **Gerações dos caminhos.** Cada requisição, chamada e mensagem guarda a versão do caminho da classe em que nasceu. As que já estão no sistema terminam no caminho que começaram; as novas usam o novo. Os índices de passo deixam de ser estáveis, então os fluxos de _jitter_ das retentativas passam a se chamar por classe, nó e ocorrência (`retry:classe:nó:n`), e não por índice de passo.
3. **Pelo log de intervenções (DES puro).** `scale-node-replicas` e `add-cache` agendam um evento `reconfigure` no tempo virtual; o DES puro deixa de recusá-los. A validação é a mesma do híbrido.
4. **Híbrido.** A mesma sessão do DES segue pelo replanejamento: `reconfigure` com a nova região e `replaceArrivals` para o que chega a partir dali. A região só reinicia (fallback, como antes) quando um nó que era fluido passa a ser simulado um a um, ou uma classe passa a alcançar a região. Para que isso quase não aconteça, **um nó simulado um a um continua assim** (`planModes` recebe os nós a manter): voltar a fluido perderia suas filas. E **um cache entre dois nós discretos é discreto**: uma média não decide quais chamadas passam por ele até o nó de trás.
5. **Métricas com capacidade variável.** A utilização média usa a capacidade média no tempo (`meanCapacity`, `meanTotalCores`); o instantâneo só conta a capacidade de uma réplica retirada enquanto ela ainda tem trabalho.

## Resultados sem intervenção

Os resultados do DES sem intervenções saíram idênticos: os testes de determinismo, de referência e de modelos passaram sem mudar um número (os fluxos de _jitter_ foram renomeados e nenhum teste tinha número de referência que dependesse deles). A elaboração do híbrido sem intervenção também não mudou.

## Alternativas consideradas

| Alternativa                                  | Vantagens                                    | Desvantagens                                                 |
| -------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------ |
| Manter o reinício e documentar               | Nada a fazer                                 | Apaga o estado e melhora os números artificialmente          |
| Fotografar e restaurar a sessão inteira      | Reconstrói sobre o novo modelo               | Contrato grande e frágil (heap de eventos, pools, geradores) |
| **Reconfigurar a sessão viva, com gerações** | Estado preservado; DES puro e híbrido iguais | Refatora a `Simulation` e os recursos                        |

## Consequências

- **Positivas:** as requisições se conservam (cada uma termina uma vez), a mesma semente e o mesmo log dão o mesmo resultado, rodar por passos e rodar inteiro dão o mesmo, e o DES puro e o híbrido têm a mesma semântica para escalar e adicionar cache.
- **Negativas e riscos:** um nó discreto custa tempo de cálculo mesmo depois de ficar folgado; a `Simulation` ficou maior.
- **Limitações conhecidas:**
  - Um nó fluido que passa a ser simulado um a um, e uma classe que passa a alcançar a região, ainda reiniciam a região.
  - O nó que não é balanceado réplica por réplica trata as réplicas como um só pool de capacidade maior; os selecionadores de réplica de um nó balanceado voltam ao início depois de escalar.
  - O tempo de CPU de uma chamada que já começou segue a velocidade que o núcleo tinha quando ela começou.
  - Uma réplica retirada continua entrando na utilização média acumulada do resultado final.
  - Os benchmarks do híbrido de antes não foram refeitos: não mudam sem intervenções.

## Referências

[ADR 0002](./0002-hybrid-engine-with-static-mode-assignment.md), [ADR 0012](./0012-fluid-to-des-coupling-at-mode-boundaries.md), [ADR 0015](./0015-add-cache-intervention.md).

# 0017. Custos, objetivos de nível de serviço e consultor

- **Status:** Accepted
- **Data:** 2026-12-12
- **Seções do roadmap afetadas:** 9 (commits 152–166)
- **Atualização:** os pontos 1 (preços da AWS), 4 e 7 (SLOs e cenários fora do arquivo) e a premissa fixa de carga foram superados pela [ADR 0018](./0018-fidelity-and-portability-adjustments.md).

## Contexto

A seção 9 pede estimar custo, avaliar objetivos de nível de serviço (SLOs), recomendar mudanças de forma determinística e comparar antes e depois e entre cenários, sem chamar APIs de preço e sem mudar as fronteiras de pacotes do plano (`cost-estimator → domain`, `advisor → application`).

## Decisão

1. **Catálogo de preços em JSON versionado** (`cost-estimator`), validado por um schema que exige unidade (a do recurso), região, moeda e fonte com data de conferência. Perfis: genérico, AWS (us-east-1) e _homelab_ (máquina própria). Nada é buscado em serviço algum. Os números da AWS do _Fargate_ batem com as cifras públicas aproximadas; os do EBS, do tráfego de saída e do SQS foram lembrados da lista pública e **não foram conferidos** (a fonte de cada um diz isso): são para atualizar à mão.
2. **Modelos de custo puros**, por tempo e capacidade provisionada (computação e armazenamento), por GiB enviado e por milhão de mensagens (rede e fila) e, para máquina própria, amortização (preço menos valor residual ao longo da vida) mais energia (potência ociosa a potência de pico conforme a utilização, vezes o PUE). Um preço que falta aparece na lista de `missing`, nunca é inventado. Custo por requisição bem-sucedida reparte a conta sobre as respostas, e os fracassos encarecem cada sucesso.
3. **Ligação componente ↔ modelo por nome**, como os modelos de simulação: `costModel` no `NodeDefinition` (`application`), preenchido nos 8 componentes, e um teste em `tests/models` confere que os nomes existem no estimador (os pacotes não se enxergam). Os usos (núcleos, memória, GiB, mensagens) são derivados na aplicação web a partir da arquitetura e da estimativa analítica, com **premissas explícitas e mostradas** (horas, tamanho da resposta, memória por núcleo).
4. **SLOs como especificação composta** em `domain` (`objective`, `all`, `any`, recursivos) avaliada por `evaluateSlo`: um objetivo sem medida é `unknown`, não cumprido. Os SLOs ainda **não fazem parte do arquivo do projeto** (nem a versão do schema muda): a aba do consultor guarda dois objetivos no navegador.
5. **Consultor** (`advisor`): cadeia de responsabilidade de 7 regras sobre um contexto de fatos (`DiagnosisContext`), sem depender dos motores. Cada regra devolve causa, gravidade e evidências com unidade. As recomendações são **patches de grafo** (`GraphPatch`, em `application`) aplicados por um único comando do editor (um passo no histórico, desfazível), com risco e núcleos que acrescentam ou tiram.
6. **Antes e depois** (`application`, `runBeforeAfterExperiment`): a execução é injetada, então `application` não conhece os motores; os dois lados usam a mesma semente e a mesma carga (um patch não pode mudar nenhuma das duas), e a comparação diz, por métrica, melhor, pior, igual ou desconhecido (tolerância de 1%). A aplicação web roda cada lado em um _worker_ próprio (`run.worker`), que o cliente encerra ao terminar.
7. **Gerenciador de cenários:** cópias do projeto guardadas no navegador (`localStorage`, validadas ao ler) e comparadas lado a lado; **não** entram no arquivo do projeto, para não mudar o schema.

## Alternativas consideradas

| Alternativa                                              | Vantagens           | Desvantagens                                              |
| -------------------------------------------------------- | ------------------- | --------------------------------------------------------- |
| Preços buscados de APIs                                  | Sempre atuais       | Rede, chaves, dados que mudam sob o teste; o plano proíbe |
| `component-catalog` e `application` importam o estimador | Ligação direta      | Muda as fronteiras do plano                               |
| **Ligação por nomes, execução e preço injetados**        | Fronteiras intactas | Os nomes precisam de um teste que os confira              |
| Cenários e SLOs no arquivo do projeto                    | Reprodução completa | Muda o schema do projeto; fica para quando for pedido     |

## Consequências

- **Positivas:** custo e conselho são puros e determinísticos; o mesmo projeto, o mesmo catálogo e as mesmas premissas dão o mesmo número; toda recomendação pode ser comparada antes de aplicada.
- **Negativas e riscos:** o custo é uma estimativa a partir de premissas, não uma fatura; os preços envelhecem e dependem de atualização manual.
- **Limitações conhecidas:**
  - Os preços da AWS (exceto o _Fargate_) não foram conferidos contra a fonte quando o arquivo foi escrito.
  - A carga do custo é o pico da carga de trabalho mantido por todo o período (um número a favor da segurança), e a saída de rede supõe um tamanho de resposta.
  - Os percentis da comparação só existem para a parte simulada requisição a requisição; numa execução toda fluida são desconhecidos.
  - Os SLOs e os cenários vivem no navegador, não no arquivo do projeto.
  - As regras do consultor olham a estimativa analítica; a recomendação de cache usa a política de cache-aside, e o aquecimento do cache na parte fluida segue linear (ADR 0015 e 0016).

## Referências

[ADR 0009](./0009-application-depends-on-simulation-core.md), [ADR 0014](./0014-observability-and-live-visualization.md), [ADR 0015](./0015-add-cache-intervention.md), [ADR 0016](./0016-live-reconfiguration-of-the-discrete-event-session.md).

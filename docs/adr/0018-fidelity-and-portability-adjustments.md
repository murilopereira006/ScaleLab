# 0018. Fidelidade da reconfiguração viva, percentis medidos e projeto portátil (schema v4)

- **Status:** Accepted
- **Data:** 2026-12-12
- **Seções do roadmap afetadas:** ajustes entre as seções 9 e 10 (fora da numeração do plano)

## Contexto

Depois da Seção 9, o Murilo pediu ajustes que comprometiam a fidelidade e a reprodutibilidade: perda de estado quando um nó fluido passa a DES ou uma classe nova alcança a região discreta; utilização de réplicas retiradas; percentis parciais apresentados como da arquitetura inteira; cenários e SLOs fora do arquivo do projeto; premissas de custo fixas e preços da AWS "lembrados". Esta ADR complementa as [0016](./0016-live-reconfiguration-of-the-discrete-event-session.md) e [0017](./0017-costs-objectives-and-advisor.md).

## Decisão

1. **Do fluido ao discreto sem perder trabalho.** Um nó que entra na região discreta é _promovido_ dentro da sessão viva (`Simulation.reconfigure`, ação de promoção de atraso a nó) e recebe, de forma determinística, o trabalho pendente do último quadro fluido: ocupação das réplicas (`utilização × núcleos antigos`, retida em núcleos "fantasma" por `ResourcePool.hold`, que independe de haver núcleo livre) e fila esperada (requisições semeadas com o tempo médio de serviço, em ordem fixa). O trabalho semeado é conservado (nenhuma requisição é perdida nem duplicada) e liberado por um evento `seed-release`. Uma classe nova é _acrescentada_ à sessão (`class append`): os caminhos existentes, filas, chamadas em curso, caches, prazos, relógio e fluxos aleatórios seguem como estão. O `hybrid-engine` mantém os nós discretos discretos (_sticky_), muda a região na mesma sessão quando é compatível e só reinicia quando não é. **Aproximações documentadas:** a fila semeada vem de um valor esperado (o modo fluido não tem filas contadas) e o tempo restante de cada semente é o tempo médio de serviço, não uma amostra.
2. **Utilização de réplicas retiradas.** Uma réplica retirada é drenada e fechada (`close()`); a utilização passa a ser a integral da capacidade sobre a janela em que a réplica fez parte do nó, não o período inteiro da execução.
3. **Percentis medidos x estimados.** O resultado de uma execução só traz percentis quando toda requisição foi simulada do começo ao fim (arquitetura toda discreta). Em execução híbrida eles ficam indisponíveis (`unknown` nos SLOs e nos antes e depois), a interface diz por quê, e a média da parte fluida é rotulada "estimada". O percentil de uma parte do caminho nunca é apresentado como o da arquitetura.
4. **Schema do arquivo do projeto v4 (autorizado).** O arquivo passa a guardar `scenarios` (no máximo 20; cada cópia é um _snapshot_ do projeto sem os campos que o próprio projeto guarda sobre cópias), `slos` e `costSettings` (catálogo, região e premissas; `null` = padrões). A migração 3→4 acrescenta `[]`, `[]` e `null`, sem perder dado; os rascunhos já guardados no IndexedDB continuam legíveis (campos novos com `.default`). Exportar e importar são sem perda (teste de ida e volta e _fixture_ v3). A importação confere os limites de cada cenário (nós, arestas etc.) como confere os do projeto. Os cenários saíram do `localStorage`: estão no rascunho, passam pelo histórico (comandos `save/rename/remove scenario`) e viajam com o arquivo; abrir um cenário troca só o que se edita, e os cenários, objetivos e configurações de custo do projeto ficam. Os objetivos do consultor são o SLO `advisor-objectives` em `slos`.
5. **Preços da AWS conferidos em fonte oficial.** Os seis preços de `aws-us-east-1` foram lidos da AWS Price List API (`pricing.us-east-1.amazonaws.com/offers/v1.0/aws/<oferta>/current/us-east-1/index.json`) em 2026-12-12: _Fargate_ vCPU e memória (AmazonECS, versão 20261210175500), EBS gp3 armazenamento e IOPS provisionados (AmazonEC2, 20261211174825), tráfego de saída à internet, primeira faixa (AWSDataTransfer, 20261210232859) e SQS padrão, primeira faixa (AWSQueueService, 20261210175425). Cada entrada registra fonte (URL do arquivo oficial, com a versão e o SKU na nota), região, unidade, moeda e data de conferência. O que o catálogo não modela (faixas mais baratas, franquias gratuitas mensais, IOPS-base de 3.000 do gp3, vazão provisionada, volumes multi-AZ, FIFO) está dito na nota de cada preço. O que não pôde ser verificado fica sem preço e aparece como "preço que o catálogo não tem", nunca inventado.
6. **Premissas de custo editáveis e persistentes.** `CostSettings` (em `domain`) guarda catálogo, região e `CostAssumptions`: período (h), tamanho da resposta, memória por núcleo, núcleos de um cache, IOPS incluídos e **perfil de carga ao longo do período** (até 8 trechos: parte do período e carga como parte do pico, somando 100%). Os padrões são os valores antes fixos (730 h, 10 KiB, 4 GiB/núcleo, 1 núcleo, 0 IOPS, pico o tempo todo), mostrados na aba Custo, em inglês e português, com um botão para voltar a eles. O perfil de carga escala o que flui (tráfego de saída, mensagens, parte ocupada dos núcleos para a energia de máquina própria); o que é provisionado (núcleos, memória, disco) é pago pelo período inteiro. A aba Custo mostra a tabela de preços com fonte, moeda, unidade e data. Cenários e consultor usam as mesmas configurações do projeto.
7. **Cores do tipo de porta.** O texto entre parênteses que dá o tipo da porta é colorido por _tokens_ de design por tipo semântico (um único mapeamento em `packages/ui`), com contraste conferido nos temas claro e escuro; o texto permanece (acessibilidade e daltonismo). Nenhuma outra cor do componente mudou.

## Alternativas consideradas

| Alternativa                                              | Vantagens                  | Desvantagens                                                         |
| -------------------------------------------------------- | -------------------------- | -------------------------------------------------------------------- |
| Reiniciar a região ao promover um nó                     | Simples                    | Perde filas e chamadas em curso: melhora artificial                  |
| **Promover o nó na sessão viva com trabalho semeado**    | Conserva o trabalho        | Aproximação: a fila vem de um valor esperado                         |
| Percentis estimados do modo fluido                       | Sempre há número           | Apresenta suposição como medida                                      |
| **Percentil só quando tudo foi simulado**                | Honesto                    | Menos números em execuções híbridas                                  |
| Guardar cenários no navegador (`localStorage`)           | Sem mudar o schema         | Não reproduz o experimento em outra máquina                          |
| **Cenários, SLOs e custo no arquivo do projeto (v4)**    | Reprodução integral        | Arquivo maior (limite de 20 cenários)                                |
| Preços "lembrados" com aviso                             | Rápido                     | Pode estar errado                                                    |
| **Preços lidos da Price List oficial, com versão e SKU** | Verificável e reproduzível | Atualização continua manual (o catálogo é um arquivo do repositório) |

## Consequências

- **Positivas:** intervenções não geram melhoria artificial por reinício; o projeto exportado reproduz cenários, objetivos e custos; os custos têm fonte conferida e premissas visíveis e editáveis.
- **Negativas e riscos:** cada cenário repete o projeto no arquivo (limite de 20 e de tamanho do arquivo); os preços envelhecem.
- **Limitações conhecidas:** ver `docs/known-limitations.md` (aquecimento linear do cache no modo fluido, semente de fila a partir de valor esperado, preços sem faixas nem franquias, percentis só com tudo discreto).

## Referências

[ADR 0012](./0012-fluid-to-des-coupling-at-mode-boundaries.md), [ADR 0015](./0015-add-cache-intervention.md), [ADR 0016](./0016-live-reconfiguration-of-the-discrete-event-session.md), [ADR 0017](./0017-costs-objectives-and-advisor.md).

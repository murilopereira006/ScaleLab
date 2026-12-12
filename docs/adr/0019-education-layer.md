# 0019. Camada educacional: sistemas, C4, templates e desafios

- **Status:** Accepted
- **Data:** 2026-12-12
- **Seções do roadmap afetadas:** 10 (commits 167–178)

## Contexto

A Seção 10 pede uma camada educacional enxuta: agrupar componentes em sistemas lógicos, ver o desenho em dois níveis do C4 (contexto e contêineres), começar de templates livres e jogar quatro desafios avaliados por objetivos e orçamento. O plano já previa o pacote `education` (depende só de `application`) e dizia que a hierarquia lógica (tags de sistema) é independente da física (aninhamento).

## Decisão

1. **Sistemas são etiquetas.** Comandos de edição desfazíveis (`add/rename/remove system`, `set system membership`) e uma aba "Sistemas". Não mudam a simulação. Um componente pode estar em vários sistemas e um host serve vários.
2. **C4 derivado, nunca guardado.** A visão de contexto sai das etiquetas e das conexões (`buildContextModel`): pessoas (geradores de tráfego), sistemas e uma caixa tracejada para o que nenhum sistema reclama, para que nada desenhado se perca; conexões dentro de um sistema somem nele, as entre sistemas viram uma relação com a contagem. A visão de contêineres mostra os componentes dentro da fronteira de cada sistema (um componente em vários sistemas é desenhado uma vez, no primeiro, com "também em"). O zoom semântico alterna os níveis e abre um sistema nos seus contêineres, com os demais recolhidos em caixas. O desenho é SVG com a cor do texto da página (segue o tema), o significado vai na forma, no tracejado e no tipo escrito entre colchetes, e tudo também aparece em uma lista de relações (alternativa em texto).
3. **Templates versionados em `application`, conteúdo em `education`.** `ArchitectureTemplate` (id, versão, título, resumo e objetivos de aprendizado nos dois idiomas, um rascunho completo) e `TemplateRegistry` (guarda todas as versões, a mais nova é a atual; recusa versão repetida ou mais velha). Quatro templates livres: monólito simples, web-queue-worker, cache-aside e servidor doméstico, todos conferidos por testes (projeto completo sem pendências, estável como vem, rodável nos dois motores). O texto fica no próprio template, em inglês e português, porque o pacote não enxerga a internacionalização da interface.
4. **Desafio = cenário + objetivos + orçamento.** `Challenge` guarda o projeto inicial, um SLO composto, o orçamento (limite e moeda) e as `CostSettings` pelas quais o orçamento é julgado, de modo que o mesmo desenho é sempre julgado pelos mesmos números e mudar o catálogo na aba Custo não vence o desafio. `evaluateChallenge` só lê os números: `passed` só com tudo cumprido, `failed` assim que algo é violado, `unknown` se algo não foi medido (o silêncio não é cumprimento). `loadChangesOf` compara a carga, a semente, as classes e os tempos limite com os do desafio: um projeto com a carga mudada não é julgado.
5. **Os desafios são jogáveis e conferidos.** Cada um começa perdido, é vencido por uma mudança razoável e **não** é vencido pela saída desperdiçada (testes com a execução e os preços reais em `apps/web`): blog caseiro (um núcleo a mais no servidor do blog; comprar tudo em dobro estoura o orçamento), encurtador de URL (cache na frente do banco; um banco maior estoura o orçamento), API de tarefas (mais conexões no banco, sem custo; mais servidores não ajudam) e Black Friday (cache para os itens populares; mais servidores não ajudam e um banco maior estoura o orçamento).
6. **Percentis medidos ao julgar.** Os desafios julgam por p95, que só existe quando toda requisição é simulada do começo ao fim. A execução do _worker_ ganhou a opção `everyRequest` (limiar de ocupação 0 no motor híbrido: nenhum nó fluido). É uma opção aditiva do protocolo do _worker_; os motores não mudaram.
7. **Fronteiras de pacotes.** `education` depende só de `application`. Como `advisor` e `persistence`, ele recebe o vocabulário de domínio de que precisa pelas reexportações de `application` (`sloSpecSchema`, `evaluateSlo`, `costSettingsSchema`, tipos de SLO e de custo, `DEFAULT_COST_ASSUMPTIONS`): uma lista curada, aditiva, no mesmo lugar onde já estavam as demais. A web ganhou a dependência de `education`.
8. **Documentação no inspetor.** Para os oito componentes: como é modelado, as fórmulas, o que as configurações atuais somam (capacidade, itens do cache, conexões por núcleo) e o que o modelo deixa de fora, em inglês e português. A referência consolidada fica em `docs/mathematical-models/reference.md`.

## Alternativas consideradas

| Alternativa                                              | Vantagens          | Desvantagens                                               |
| -------------------------------------------------------- | ------------------ | ---------------------------------------------------------- |
| Guardar o C4 no arquivo do projeto                       | Editável à mão     | Duplica o que as etiquetas e as conexões já dizem; diverge |
| **Derivar o C4 das etiquetas**                           | Sempre coerente    | Sem posições escolhidas pelo usuário                       |
| Desafio julgado com as configurações de custo do usuário | Simples            | Basta trocar o catálogo para vencer                        |
| **Desafio julgado com as do próprio desafio**            | Mesma conta sempre | O aluno não vê o custo "dele" na aba Custo ao jogar        |
| Julgar pela execução padrão (híbrida)                    | Mais rápida        | Percentis indisponíveis: nunca decidiria                   |
| **Julgar simulando toda requisição**                     | Percentis medidos  | Mais lenta (alguns segundos)                               |

## Consequências

- **Positivas:** o aluno tem de onde começar, objetivos claros e um veredito que não se engana; os desafios têm solução comprovada por teste.
- **Negativas e riscos:** os desafios foram calibrados para estes motores, preços e sementes: uma mudança de modelo pode exigir recalibrar (os testes avisam); o tempo de julgamento cresce com a carga.
- **Limitações conhecidas:** o C4 só tem os níveis de contexto e contêineres (UML, GoF, componente e código ficam fora da v1); o layout do C4 é automático; as dicas dos desafios são fixas.

## Referências

[ADR 0017](./0017-costs-objectives-and-advisor.md), [ADR 0018](./0018-fidelity-and-portability-adjustments.md), `docs/mathematical-models/reference.md`.

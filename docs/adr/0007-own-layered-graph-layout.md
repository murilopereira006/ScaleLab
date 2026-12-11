# 0007. Layout automático próprio em camadas

- **Status:** Accepted
- **Data:** 2026-12-11
- **Seções do roadmap afetadas:** 3 (commit 054)

## Contexto

O editor precisa de uma organização automática do diagrama. O plano pedia que se avaliasse, antes de adicionar uma dependência, entre uma biblioteca de layout (como `dagre`) e um layout em camadas próprio. As arquiteturas do ScaleLab são grafos dirigidos pequenos, sem ciclos (a validação rejeita ciclos), e têm um requisito que bibliotecas genéricas atendem mal: **servidores físicos são contêineres**. Os nós aninhados num servidor precisam ficar dentro dele e se mover junto com ele.

## Decisão

Implementamos um layout em camadas em `packages/application/src/layout`, sem dependência nova:

1. Cada servidor com seus nós aninhados forma uma **unidade**; um nó livre é uma unidade sozinha.
2. As unidades são distribuídas em colunas por **camadas de caminho mais longo**, seguindo a direção das conexões. Arestas que fechariam um ciclo entre unidades são ignoradas.
3. A ordem dentro de cada coluna é refinada por **varreduras baricêntricas** para reduzir cruzamentos.
4. Os nós aninhados são dispostos em uma grade dentro do servidor.

A função é pura e determinística. A geometria (tamanhos e espaçamentos) é recebida como parâmetro, e é o canvas quem a fornece, para que layout e desenho nunca discordem.

## Alternativas consideradas

| Alternativa    | Vantagens                                     | Desvantagens                                                                                                                     |
| -------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `dagre`        | Pronto, conhecido                             | Dependência extra; sem suporte natural a contêineres, que exigiriam um pré e um pós-processamento equivalentes ao que escrevemos |
| `elkjs`        | Suporta hierarquia                            | Muito maior (cerca de 1 MB), pesado para um recurso secundário                                                                   |
| Layout próprio | Sem dependência, entende servidores, testável | Menos sofisticado: sem roteamento de arestas nem minimização ótima de cruzamentos                                                |

## Consequências

- **Positivas:** nenhuma dependência nova, comportamento coberto por testes de propriedade (todos os nós posicionados, chamadores à esquerda, sem sobreposição).
- **Negativas e riscos:** diagramas muito grandes podem ter cruzamentos que um algoritmo mais completo evitaria.
- **Limitações conhecidas:** a altura dos nós é estimada, não medida; nós incomumente altos podem ficar próximos demais. O tamanho do servidor segue a regra do canvas (cresce para conter os nós aninhados).

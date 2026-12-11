# 0014. Observabilidade e visualização ao vivo da simulação

- **Status:** Accepted
- **Data:** 2026-12-11
- **Seções do roadmap afetadas:** 8 (commits 134–151)

## Contexto

A seção 8 pede métricas, gráficos, partículas, mapa de saturação, _traces_ e logs durante a execução, sem confundir figuras simuladas com estimativas analíticas nem com medições de um sistema real, sem guardar eventos individuais do DES no estado do React e sem depender só de cor.

## Decisão

1. **Telemetria no `simulation-core`, independente de motor.** Contratos (`MetricSample` com origem `simulated` ou `estimated` e unidade, `SyntheticLogEntry` com `synthetic: true`, `RequestTrace`), coletores que transformam contadores cumulativos em figuras por intervalo (nó, aresta, filas assíncronas), histogramas de latência de baldes fixos, percentuais por interpolação, _traces_ amostrados e buffer de logs sintéticos (limitado, pesquisável, com limite por tipo e por segundo para que uma enxurrada de um erro não expulse as linhas raras). O DES só expõe contadores e amostras pelo `snapshot()`.
2. **Só dados agregados chegam à página.** O worker de _streaming_ da seção 7 ganhou dois eventos: `telemetry` (_traces_ amostrados e linhas de log novas desde o passo anterior, em tempo da execução) e `diagnostics` (trabalho do motor). O _store_ guarda os últimos 600 passos, 100 _traces_ e 300 linhas de log. Nenhum evento do escalonador do DES sai do worker. O quadro do motor híbrido ganhou `queued` por nó (contado no modo discreto; no modo fluido, valor esperado pela lei de Little sobre a espera média do modelo).
3. **Rótulos de origem.** Tudo o que vem do modo discreto é rotulado "simulado"; o que vem do modo fluido é rotulado "estimado". O painel diz que as métricas não são medições de um sistema real.
4. **Bibliotecas, ambas carregadas sob demanda (_lazy_, em _chunks_ próprios):** `echarts` 6.1.0 (Apache-2.0, publicada em 2026-05-19) para os gráficos de linha, importada por módulos (`echarts/core` + só os componentes usados), e `pixi.js` 8.23.0 (MIT, publicada em 2026-11-11) para as partículas. Versões exatas, ambas com mais de duas semanas. Só `apps/web` depende delas.
5. **Partículas são só visuais e determinísticas** (`ParticleSystem`): a densidade é proporcional ao fluxo, cada partícula representa as mesmas N requisições (amostragem declarada na tela), há teto de partículas, e `prefers-reduced-motion` desliga o canvas e deixa os mesmos números como texto. A animação lê taxas e velocidade e nunca toca na simulação.
6. **Cor nunca é o único sinal:** estado em palavras, símbolo e padrão (listras, pontos, borda tracejada, X sobre o nó), e uma descrição textual do canvas ligada por `aria-describedby`, com botão para anunciar o estado sob demanda (sem região _live_ a cada passo).
7. **O _store_ da aplicação aplica os eventos em lotes de 100 ms** (`flushIntervalMs`), em uma atualização só. Sem isso, uma execução que envia um passo a cada poucos milissegundos refazia gráficos e canvas nesse ritmo e travava a página (medido nos testes E2E: um clique levava 18 s). Nenhum passo é descartado; só o desenho é espaçado. Os testes usam `flushIntervalMs: 0`.
8. **Controles ao vivo usam o log de intervenções existente** (derrubar, recuperar, escalar só servidores de aplicação e workers, como a validação do log já exige). Cada uma recebe o tempo virtual em que foi enviada.

## Alternativas consideradas

| Alternativa                                        | Vantagens                   | Desvantagens                                                                  |
| -------------------------------------------------- | --------------------------- | ----------------------------------------------------------------------------- |
| Enviar eventos do DES ao React                     | Animação "exata"            | Estado enorme, viola a regra da seção 8, trava a página                       |
| Gráficos em SVG próprio                            | Sem dependência             | Reimplementar eixos, legendas, tooltips e _resize_; pior desempenho em séries |
| Partículas em Canvas 2D próprio                    | Sem dependência             | A seção pede PixiJS; mais código de renderização a manter                     |
| Logs e _traces_ de todas as requisições            | Completo                    | Memória e banda sem teto; amostragem com peso preserva a leitura              |
| **Agregar no worker, desenhar em lotes, amostrar** | Página leve, regra cumprida | Os _traces_ só existem para nós simulados requisição a requisição             |

## Consequências

- **Positivas:** nada do que é desenhado é inventado: o teste de agregação confere contadores, histogramas, _traces_ e logs com o motor, e que o ritmo da reprodução não muda nenhum resultado.
- **Negativas e riscos:** duas bibliotecas novas (uma de gráficos, uma de renderização), carregadas só quando a aba Simulação é aberta; o _chunk_ do ECharts tem cerca de 500 kB.
- **Limitações conhecidas:**
  - Os _traces_ e as linhas de log vêm apenas dos nós em modo discreto; uma execução toda fluida não tem nenhum (a tela diz isso).
  - No fluxo de partículas, o tráfego de um nó com várias conexões de entrada é repartido igualmente entre elas (os quadros contam chamadas por nó, não por conexão): é para a animação, não uma medição.
  - Uma falha injetada ao vivo é registrada no relógio do último evento processado, que pode ficar alguns milissegundos antes do limite do passo.
  - `performance.memory` só existe em navegadores baseados em Chromium; nos outros, o painel diz que não é informada.
  - **Adicionar cache durante a execução não foi implementado:** exigiria uma nova ação no log de intervenções e inserir um nó no caminho no meio da execução (mudança arquitetural não autorizada).

## Referências

[ADR 0002](./0002-hybrid-engine-with-static-mode-assignment.md), [ADR 0012](./0012-fluid-to-des-coupling-at-mode-boundaries.md), [ADR 0013](./0013-hybrid-engine-depends-on-simulation-core.md).

# Guia para contribuir

Este guia diz como o repositório está organizado, como trabalhar nele e, em detalhe, como acrescentar um componente, um modelo (template), um desafio ou um idioma. As regras de engenharia estão em [DEVELOPMENT_GUIDELINES.md](../DEVELOPMENT_GUIDELINES.md) e [AGENTS.md](../AGENTS.md); este guia não as repete.

O ScaleLab usa a licença educacional própria **SEUL v1.0** ([LICENSE](../LICENSE)): ela vale para o que você contribuir, e uso comercial exige autorização por escrito. Leia-a antes de abrir uma contribuição.

## Começar

```bash
bun install
bun run check        # formatação, lint, tipos e todos os testes; precisa estar limpo antes de cada commit
bun run dev          # editor em http://localhost:5173
E2E_BROWSER_CHANNEL=chrome bun run test:e2e   # ponta a ponta
```

## Como o código é dividido

Pacotes em `packages/`, com dependências que só apontam para dentro (o ESLint confere em `eslint.boundaries.js`):

| Pacote                                             | O que tem                                                                       | Pode importar                                        |
| -------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `shared`, `domain`                                 | tipos, schemas Zod, regras puras (arquitetura, carga, SLO, arquivo de projeto)  | `shared`                                             |
| `application`                                      | comandos do editor, validação, importação e exportação, experimentos, templates | `domain`, `simulation-core`                          |
| `simulation-core`                                  | contratos de simulação, fluxos aleatórios, telemetria                           | `domain`, `shared`                                   |
| `analytical-engine`, `des-engine`, `hybrid-engine` | os três motores                                                                 | `simulation-core` (o híbrido, também os dois outros) |
| `component-catalog`                                | as definições dos componentes                                                   | `application`                                        |
| `cost-estimator`                                   | catálogos de preços e modelos de custo                                          | `domain`                                             |
| `advisor`                                          | diagnóstico e recomendações                                                     | `application`                                        |
| `education`                                        | templates e desafios                                                            | `application`                                        |
| `persistence`                                      | IndexedDB                                                                       | `application`                                        |
| `ui`                                               | _tokens_ de design                                                              |                                                      |

A aplicação web (`apps/web`) liga tudo. Na web, cada tela tem um componente de apresentação (`Algo.tsx`, só props) e um contêiner (`AlgoContainer.tsx`, que lê os _stores_). `tests/models` valida os modelos entre pacotes que não se enxergam, `tests/e2e` roda o app no navegador e `tests/benchmarks` mede.

**Mudanças que exigem uma decisão antes:** uma nova fronteira entre pacotes, uma mudança de schema do arquivo de projeto, uma nova ação de intervenção, um novo tipo de nó simulável nos motores. Escreva ou atualize uma ADR em `docs/adr` e peça a autorização de quem mantém o projeto.

## Regras de trabalho

- Commits pequenos e atômicos em _Conventional Commits_ (`feat(web): ...`, `fix(des-engine): ...`), um assunto por commit, com testes junto. Sem GitHub Actions, Husky, GitLeaks nem outra infraestrutura de integração contínua: as verificações rodam na sua máquina (`bun run check`).
- Nada de `any`, nada de desligar regras do ESLint, nenhum teste removido para fazer passar, nenhum número de _benchmark_ que não tenha sido medido. Um _mock_ precisa ser dito como tal.
- Todo texto da interface existe em **inglês e português do Brasil**, pelo sistema de `apps/web/src/i18n` (o compilador acusa uma chave que falta em um dos idiomas).
- Nomes de código, arquivos e comentários técnicos em inglês.
- Acessibilidade: nada que dependa só de cor, tudo acessível pelo teclado, foco visível. `tests/e2e/accessibility.spec.ts` roda o axe nas telas.

## Acrescentar um componente

1. **Definição** (`packages/component-catalog/src/<nome>.ts`): o identificador do tipo, o `configSchema` em Zod (unidades nos nomes, como `...Ms` e `...Bytes`, e nada implicitamente infinito), as portas com o `kind` certo, `defaultConfig`, `category`, e, se for simulável, `simulationModel` (nomes de modelos que **existem** nos dois motores) e `costModel` (nomes de modelos de custo). Use o `cache.ts` como exemplo. Detalhes do contrato: [component-contract.md](./architecture/component-contract.md).
2. **Registro**: exporte em `packages/component-catalog/src/index.ts` e acrescente a `mvp-components.ts` (é daí que a paleta e o editor leem).
3. **Simulação**: um componente só é simulável se os **dois motores** o entendem (o `SimulationInput` do `simulation-core` tem um tipo de nó por componente, mapeado em `packages/application/src/simulation-input`). Um tipo novo de nó muda o contrato dos motores: é uma mudança de arquitetura (ver acima), com ADR, modelo documentado em `docs/mathematical-models`, versão do motor e dos modelos aumentadas, e testes de validação cruzada em `tests/models`. Um componente que não é simulável (`isSimulatable: false`) pode existir só para desenhar, e a interface o diz.
4. **Custo**: se o componente tem preço, ligue-o a um dos modelos do `cost-estimator` pelo nome e acrescente o consumo na derivação de `apps/web/src/editor/cost/cost-footprint.ts`. `tests/models/component-bindings.test.ts` confere os nomes.
5. **Interface** (`apps/web/src/i18n/messages.en.ts` e `messages.pt-BR.ts`): `component.<tipo>.name`, `component.<tipo>.description`, os nomes das portas novas (`port.<id>`) e, se o tipo de porta for novo, `portKind.<tipo>` e uma cor semântica em `packages/ui/src/tokens.css` (com teste de contraste em `tokens.contrast.test.ts`).
6. **Documentação no inspetor**: acrescente o tipo a `DOCUMENTED_COMPONENT_TYPES` em `apps/web/src/editor/inspector/component-docs.ts`, as chaves `docs.<tipo>.how`, `.formulas` e `.limits` nos dois idiomas e, se fizer sentido, um fato derivado das configurações em `factsOf`. O teste `component-docs.test.tsx` falha se o catálogo tiver um componente sem texto.
7. **Testes**: configuração padrão válida, valores inválidos rejeitados, portas; entrada em `catalog-contracts.test.ts`; um teste de arquitetura completa. Rode `bun run check` e os E2E.

## Acrescentar um modelo (template) ou um desafio

Os dois ficam em `packages/education/src`. Um **template** é um projeto completo com textos nos dois idiomas (`defineArchitectureTemplate`); `tests/models/education-templates.test.ts` exige que ele seja válido, estável como vem e rodável nos dois motores. Um **desafio** (`defineChallenge`) é um projeto inicial que **falha** nas metas, objetivos (um SLO composto), um orçamento e as configurações de custo pelas quais ele é julgado.

Para cada desafio novo:

1. Calibre com uma execução real: o projeto inicial perde, uma mudança razoável vence, e a saída desperdiçada (comprar tudo em dobro) estoura o orçamento. Escreva esses casos em `apps/web/src/editor/learn/challenges-playable.test.ts`.
2. Registre-o em `packages/education/src/challenges/catalog.ts`.
3. Grave a calibração: `bunx vitest run apps/web/src/editor/learn/calibration -u` (versões dos motores, versão e preços do catálogo, critérios e números do início).
4. Mexer nos critérios, nos preços ou em qualquer motor depois **quebra** `calibration.test.ts` e `tests/models/regression-fixtures.test.ts` de propósito: rode os testes de jogabilidade e, se os desafios continuam justos, grave de novo. Mudar os critérios de um desafio exige aumentar a `version` dele.

## Mudar um motor ou um modelo

Os motores são determinísticos. `tests/models/regression-fixtures.test.ts` guarda os resultados por versão de motor (`tests/models/fixtures/regression/<versões>.json`). Se você muda um resultado, aumente a versão do motor (e a do modelo) e grave os novos resultados com `UPDATE_FIXTURES=1 bunx vitest run tests/models/regression`; o arquivo anterior fica como histórico. Atualize `docs/mathematical-models` (fórmula, hipótese, limitação e a tabela de versões) e rode os _benchmarks_ (`bun tests/benchmarks/...`) para comparar com `docs/benchmarks`.

## Acrescentar um idioma

Crie `messages.<código>.ts` ao lado dos dois existentes com **todas** as chaves (o tipo exige), registre o idioma em `apps/web/src/i18n`, e traduza os textos de `packages/education` (templates e desafios têm `en` e `pt-BR` em cada texto: o esquema `localizedTextSchema` precisa de uma entrada nova, o que muda o formato dos dados).

## Segurança

Nunca monte marcação a partir de texto (o ESLint proíbe `innerHTML` e `dangerouslySetInnerHTML`); não acrescente nada à política de segurança de conteúdo sem uma boa razão; dados importados passam por `importProjectFile`. Veja [security.md](./security.md).

## Antes de enviar

- `bun run check` limpo, `bun run build` e `E2E_BROWSER_CHANNEL=chrome bun run test:e2e` passando.
- CHANGELOG, ADR (se houve decisão), documentação dos modelos e `known-limitations.md` atualizados.
- O que você alterou está dito no commit, e o que ficou de fora, nas limitações.

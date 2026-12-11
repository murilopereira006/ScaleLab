# ScaleLab — Planejamento de desenvolvimento

> Documento de planejamento. Nenhum código de funcionalidade foi escrito. Mensagens de commit em inglês (Conventional Commits), texto em português.

## 1. Contexto e fontes

Este plano consolida: o `README.md` e o `AGENTS.md` do repositório, o guia de engenharia (`instruction.md`, que vira `DEVELOPMENT_GUIDELINES.md`), a especificação original do produto e as decisões da revisão feita com o Murilo (grill-me).

Estado atual do repositório: branch `main` única, 3 commits (clone, `chore: license`, `chore: agents.md`), arquivos `.gitignore`, `AGENTS.md`, `LICENSE` (SEUL v1.0), `README.md`. Sem código.

### 1.1 Decisões que moldam o plano

- Foco: estudo pessoal e portfólio. O motor é o produto; polimento e conteúdo didático podem ser enxutos.
- Ordem mantida: fundação + editor antes de qualquer simulação. Risco aceito: schemas (classes de requisição, nesting de hosts, tags de sistema) são fechados na seção 2, antes do editor e do motor.
- Sem backend. Local-first com IndexedDB e exportação JSON; compartilhar = enviar o arquivo. Os antigos commits 161–175 (Fastify, Postgres, Prisma, BullMQ, auth) foram removidos.
- Classes de requisição são donas dos caminhos (sequência linear). Nós só consomem recursos. O balanceador é transparente. O cache pode encerrar o caminho em hit.
- Chamador a jusante mantém slot de concorrência, não CPU.
- Sobrecarga: fila limitada, 503 quando cheia, expiração por timeout do cliente. Trabalho órfão continua; deadline opcional por aresta.
- Motor híbrido com atribuição de modo estática (≥ ~70% no pico + vizinhos em DES). O analítico continua depois do DES, como preview ao vivo e oráculo.
- Streaming ao vivo do Worker com intervenções. Execução = seed + log de intervenções com timestamp virtual. Replan de modos em cada intervenção.
- RNG: uma stream independente por fonte, derivada da seed (common random numbers).
- Cache: hit ratio derivado por aproximação de Che (Zipf, tamanho, memória, TTL), com warm-up.
- Banco SQL do MVP: custo por tipo de query (CPU, IOPS, tempo de conexão), com pool, CPU e IOPS.
- Assíncrono: a requisição termina na publicação; a mensagem vira job com caminho e métricas próprios.
- Recursos compartilhados: nós aninhados em servidor físico, pool do host com processor sharing e limites opcionais.
- Preços: catálogo JSON versionado. Advisor: regras determinísticas que emitem patch e comparam antes/depois.
- Apenas 8 componentes no MVP. 4 desafios. C4 só contexto e containers. UML e GoF fora da v1.

### 1.2 Regras de trabalho (AGENTS.md e guidelines)

- Ler `DEVELOPMENT_GUIDELINES.md` antes de cada seção. Seguir a numeração sequencial; não antecipar commits futuros.
- Um commit = uma mudança atômica, Conventional Commits, direto na `main`, sem branches. Não misturar refatoração, feature e correção.
- Antes de cada commit relevante: `format:check`, `lint`, `typecheck`, `test` (e `test:e2e` / `benchmark` quando a seção os tocar), via `check`.
- Sem `any`, sem desabilitar ESLint, sem remover teste para passar, sem mock disfarçado, sem placeholder em funcionalidade concluída, sem benchmark inventado.
- Sem GitHub Actions, Husky, GitLeaks, lint-staged, Commitlint, SonarQube ou Kubernetes.
- Nova dependência só com justificativa registrada (ver seção 5). Alteração arquitetural significativa exige autorização prévia.
- Preservar `LICENSE` (SEUL v1.0). Cada `package.json` de pacote aponta para a licença da raiz.
- Ao fim de cada commit, informar: arquivos alterados, decisões tomadas e limitações conhecidas.
- Definition of Done: checklist da seção 24 das guidelines aplicado a cada funcionalidade.

## 2. Arquitetura alvo

Monólito modular em monorepo, dependências apontando para dentro. Pacotes criados apenas quando a primeira funcionalidade deles chega.

```mermaid
flowchart TD
  web[apps/web] --> ui[packages/ui]
  web --> application
  web --> persistence
  web --> hybrid[hybrid-engine]
  persistence --> application
  application --> domain
  hybrid --> analytical[analytical-engine]
  hybrid --> des[des-engine]
  analytical --> core[simulation-core]
  des --> core
  core --> domain
  catalog[component-catalog] --> application
  advisor --> application
  costs[cost-estimator] --> domain
  education --> application
  domain --> shared
```

| Pacote | Responsabilidade | Pode importar |
|---|---|---|
| `shared` | Unidades e utilitários genéricos | nada |
| `domain` | Entidades, schemas Zod, erros, migrações | shared |
| `application` | Casos de uso, comandos, portas, mappers | domain |
| `simulation-core` | Contratos, RNG, workloads, modelo de cache, telemetria | domain, shared |
| `analytical-engine`, `des-engine` | Motores independentes | simulation-core |
| `hybrid-engine` | Planner e orquestração | os dois motores |
| `component-catalog` | 8 componentes MVP | application |
| `cost-estimator` | Modelos de custo e catálogo de preços | domain |
| `advisor` | Regras e patches | application |
| `persistence` | Dexie | application |
| `education` | Templates e desafios | application |
| `ui` | Design system | React |
| `apps/web` | Editor e visualização | tudo acima |

Garantias: pacotes de motor compilam sem lib DOM e sem tipos de Node, o ESLint proíbe React e APIs de navegador nessas camadas, e há detecção de ciclos.

## 3. Roadmap por seção de desenvolvimento

São 11 seções e 190 commits novos (numeração 001–190), mais os 3 já existentes. Cada seção termina com a sua lista de commits, na ordem em que devem ser feitos. O roadmap original (190 commits) foi reescrito: saíram os 15 de backend, CI e commitlint, e entraram itens ligados às decisões da revisão, o que resultou em outro conjunto de 190 commits.

### Seção 1 — Fundação, qualidade e ambiente base (commits 001–018)

**Objetivo.** Repositório instalável, com TypeScript estrito, lint, formatação, testes, ADRs e um app React vazio com design tokens, temas e smoke test. Nenhuma regra de negócio ainda.

**Notas de projeto.**

- O repositório já tem 3 commits (clone inicial, `chore: license`, `chore: agents.md`) e um README em inglês. A numeração abaixo continua a partir daí.
- Fora do escopo por regra do projeto: GitHub Actions, Husky, lint-staged, Commitlint, GitLeaks. Conventional Commits é seguido por disciplina e documentado, sem automação. O roadmap original previa `ci:` e commitlint (005 e 006); foram removidos.
- Pacotes são criados só quando a funcionalidade chega (guideline 21). Aqui nascem apenas a raiz, `packages/shared`/`packages/ui` quando necessários e `apps/web`.
- O motor (`domain`, `application`, `simulation-core`, `*-engine`) usará `tsconfig` sem lib DOM e sem `@types/node`, de modo que importar React ou API de navegador seja erro de compilação, além da regra de ESLint.

**Critério de saída:** `check` limpo, documentação atualizada e todos os commits abaixo feitos na ordem.

| # | Commit | Entrega e critério de aceite |
|---|---|---|
| 001 | `docs: add development guidelines` | `DEVELOPMENT_GUIDELINES.md` na raiz, a partir de `instruction.md` |
| 002 | `docs: add sequential development plan` | `docs/PLANNING.md` (este documento) versionado |
| 003 | `chore: initialize typescript monorepo` | Workspaces, `package.json` raiz, `.editorconfig`, `CHANGELOG.md` inicial; `LICENSE` intocada |
| 004 | `chore: configure strict typescript` | `tsconfig.base` com strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes; `typecheck` sem erros |
| 005 | `chore: configure linting and formatting` | ESLint flat config, Prettier, `lint`, `lint:fix`, `format`, `format:check` |
| 006 | `chore: enforce architectural import boundaries` | Regras que impedem camadas internas de importar React/DOM/camadas externas e detectam ciclos |
| 007 | `test: configure vitest workspace` | `test`, `test:watch`, `test:coverage` por pacote |
| 008 | `test: configure property based testing` | fast-check integrado com um teste de exemplo real (utilitário de `shared`) |
| 009 | `chore: add local quality check script` | `check` = format:check + lint + typecheck + test, sem hooks |
| 010 | `docs: introduce architecture decision records` | Template e índice de ADRs em `docs/adr/` |
| 011 | `docs: record foundational architecture decisions` | ADRs das decisões já tomadas: local-first sem backend, motor híbrido com modo estático, classes de requisição dono dos caminhos, hierarquias física e lógica, RNG por stream, ferramentas |
| 012 | `docs: add c4 context and container diagrams` | Mermaid em `docs/architecture/`, glossário inicial de System Design |
| 013 | `feat(web): initialize react application` | Vite + React + TS, `dev`, `build`, `preview` funcionando |
| 014 | `feat(ui): establish design tokens` | Cores, espaçamento, tipografia e sombras como CSS custom properties; Tailwind configurado sobre os tokens |
| 015 | `feat(web): implement application shell` | Layout responsivo: paleta, canvas, inspetor, painel inferior (áreas ainda sem conteúdo real, só regiões semânticas) |
| 016 | `feat(web): add light and dark themes` | Tema persistido, respeita `prefers-color-scheme` e contraste AA |
| 017 | `chore(ui): configure storybook` | Storybook com um story dos primitivos de UI existentes |
| 018 | `test(e2e): configure playwright smoke tests` | `test:e2e` abre a aplicação e valida o shell |

### Seção 2 — Domínio, schemas e catálogo MVP (commits 019–038)

**Objetivo.** Fechar os contratos de dados antes de qualquer engine. Este é o mitigador do risco apontado na revisão do plano: request classes, nesting de hosts e tags de sistema precisam estar no schema v1 antes do editor e do motor.

**Notas de projeto.**

- Tudo vive em `shared`, `domain`, `application` e `component-catalog`, sem React.
- Schema v1 inclui desde já: `RequestClass` com caminho linear de passos (cada passo referencia um nó e declara demanda de CPU em ms, IOPS, tempo de retenção de conexão e custo por tipo de query), `hostId` por nó (nesting físico), `systemIds` por nó (tag lógica C4), `Scenario` com `seed` e `interventions` (log com timestamp virtual).
- O campo `readRatio` do JSON de exemplo no banco NÃO existe; leitura/escrita pertence às classes de requisição.
- Catálogo: apenas os 8 componentes do MVP. Cada definição traz metadados, portas, `configSchema` Zod e defaults. O vínculo com `simulationModel` e `costModel` é preenchido nas seções de motor e custos; até lá o componente é marcado como não simulável na paleta. Isso é uma divergência consciente da regra 'componente só entra com simulação e custo' e está na lista de decisões abertas.
- Arquivos exportados seguem `schemaVersion` com pipeline de migração desde o v1, mesmo que só exista uma versão, para testar o mecanismo.

**Critério de saída:** `check` limpo, documentação atualizada e todos os commits abaixo feitos na ordem.

| # | Commit | Entrega e critério de aceite |
|---|---|---|
| 019 | `feat(shared): define measurement units` | Tempo, bytes, taxas e conversões tipadas; sufixos de unidade nos nomes |
| 020 | `feat(domain): define architecture entities` | Architecture, Node, Edge, Port com IDs tipados e imutáveis |
| 021 | `feat(domain): define physical host nesting and resource pools` | Host, pools de CPU/RAM/disco/rede, limites opcionais por nó, `hostId` |
| 022 | `feat(domain): define logical systems as tags` | Entidade System e `systemIds` por nó, independente da hierarquia física |
| 023 | `feat(domain): define request classes and call paths` | RequestClass, passos lineares, demandas por passo, política de timeout do cliente |
| 024 | `feat(domain): define workload profiles` | Perfis constant, ramp, spike, burst; mix de classes; modelo de chegada |
| 025 | `feat(domain): define scenario with seed and intervention log` | Scenario = arquitetura + workload + seed + interventions (apenas contrato e validação) |
| 026 | `feat(domain): define domain errors` | Erros semânticos de validação, infraestrutura e execução, com `cause` preservada |
| 027 | `feat(domain): introduce versioned project file schema` | Zod, `schemaVersion`, parse de `unknown` para tipos de domínio |
| 028 | `feat(domain): implement project file migrations` | Pipeline de migração testado com fixtures |
| 029 | `feat(application): define node definition contract and component registry` | Registro extensível, portas tipadas, `configSchema`, defaults |
| 030 | `feat(component-catalog): add traffic generator and physical server` | Schemas e portas dos dois componentes |
| 031 | `feat(component-catalog): add application server and load balancer` | Réplicas, cores, concorrência máxima; LB transparente |
| 032 | `feat(component-catalog): add sql database` | Pool de conexões, CPU, IOPS, armazenamento; sem `readRatio` |
| 033 | `feat(component-catalog): add cache` | Keyspace, popularidade Zipf, tamanho do item, memória, TTL |
| 034 | `feat(component-catalog): add message queue and worker` | Fila limitada, retenção, concorrência do worker |
| 035 | `feat(application): implement graph structure validation` | IDs únicos, referências, portas compatíveis, ciclos inválidos |
| 036 | `feat(application): validate request class paths against the graph` | Passos apontam para nós existentes e alcançáveis; caminho coerente com as arestas |
| 037 | `test(component-catalog): validate component catalog contracts` | Todo tipo possui schema válido, defaults válidos e portas consistentes |
| 038 | `docs: document component contract and extension guide` | Como adicionar um componente (parcial; completa nas seções seguintes) |

### Seção 3 — Editor visual (commits 039–059)

**Objetivo.** Editor completo, local-first, com undo/redo, nesting de hosts, editor de classes de requisição e persistência. Ao final, projetos são criados, editados, salvos e exportados sem nenhuma simulação.

**Notas de projeto.**

- Estado dividido em stores pequenas do Zustand: documento (domínio), interface (seleção, viewport) e, depois, simulação. Nada derivável é armazenado.
- Undo/redo por comandos (padrão Command) definidos em `application`, não no componente. O histórico de edição é separado do log de intervenções da simulação.
- Componentes seguem o padrão apresentacional + container, com CSS Modules para os nós complexos e Tailwind sobre tokens nos primitivos.
- Persistência: porta `ProjectRepository` em `application`, adaptador Dexie em `persistence`. Importação de JSON é tratada como entrada não confiável (Zod, limite de tamanho, limite de nós).

**Critério de saída:** `check` limpo, documentação atualizada e todos os commits abaixo feitos na ordem.

| # | Commit | Entrega e critério de aceite |
|---|---|---|
| 039 | `feat(web): integrate graph canvas` | React Flow com zoom e pan |
| 040 | `feat(web): add editor stores` | Stores de documento e de interface com seletores específicos |
| 041 | `feat(web): implement custom architecture nodes` | Nós apresentacionais para os 8 componentes, com texto acessível e estado não dependente só de cor |
| 042 | `feat(web): add searchable component palette` | Busca e filtros; componentes sem modelo marcados |
| 043 | `feat(web): support component drag and drop` | Criação de nós a partir da paleta |
| 044 | `feat(web): implement typed edge connections` | Conexões inválidas rejeitadas com mensagem acionável |
| 045 | `feat(web): add schema driven node inspector` | Formulários gerados do `configSchema`, com unidades visíveis |
| 046 | `feat(web): implement edge configuration` | Protocolo, latência, timeout, política de retry e opção de propagar deadline |
| 047 | `feat(web): add physical host nesting on canvas` | Nós dentro de servidor físico; mover para dentro/fora atualiza `hostId` |
| 048 | `feat(web): add request class editor` | Montagem do caminho linear por classe, demandas por passo, validação em tempo real |
| 049 | `feat(web): add workload editor` | Perfis, mix de classes, duração e seed |
| 050 | `feat(web): support multi selection and duplication` | Edição em lote e duplicação preservando nesting |
| 051 | `feat(application): implement command based editor history` | Undo e redo por comandos, testados |
| 052 | `feat(web): connect editor history to the canvas` | Atalhos Ctrl+Z / Ctrl+Shift+Z e botões |
| 053 | `feat(web): add canvas minimap and snapping` | Navegação e alinhamento |
| 054 | `feat(web): implement automatic graph layout` | Organização automática (dependência de layout a justificar antes de entrar) |
| 055 | `feat(persistence): persist projects locally` | Adaptador Dexie, autosave, recuperação após falha |
| 056 | `feat(web): add project import and export` | JSON validado, limites de tamanho, round-trip sem perda |
| 057 | `feat(web): add validation panel` | Erros do grafo e das classes listados e clicáveis |
| 058 | `feat(web): add destructive action confirmations` | Apagar projeto, nós e classes pede confirmação |
| 059 | `test(e2e): cover architecture editor workflows` | Criar, editar, aninhar, desfazer, persistir, exportar e importar |

### Seção 4 — Contratos de simulação e motor analítico (commits 060–080)

**Objetivo.** Contrato comum de execução, RNG determinístico e motor analítico por classe de requisição, usado como preview ao vivo no editor e como oráculo do DES.

**Notas de projeto.**

- `simulation-core` define entrada/saída comuns; `analytical-engine` não conhece o DES. Um mapper `mapGraphToSimulationInput` converte o domínio em DTO.
- RNG: uma stream independente por fonte (chegadas, cada nó, cada classe), derivada de `seed + nome estável`. Trocar o grafo não altera as chegadas (common random numbers).
- Cada modelo tem versão, fórmula, hipóteses e limitações em `docs/mathematical-models/`. Cada execução registra a versão do motor.
- Capacidade infinita nunca é implícita: todo recurso declara limite ou `unbounded` explícito.
- Modelo do cache: o hit ratio vem da aproximação de Che (keyspace, Zipf, tamanho do item, memória, TTL), com curva de warm-up. O mesmo módulo serve ao fluido e ao DES.
- Benchmarks só registram números realmente medidos, com máquina e data. Nada de resultado inventado.

**Critério de saída:** `check` limpo, documentação atualizada e todos os commits abaixo feitos na ordem.

| # | Commit | Entrega e critério de aceite |
|---|---|---|
| 060 | `feat(simulation-core): define simulation engine contracts` | Input, output, erros e versão do motor |
| 061 | `feat(simulation-core): implement seeded random streams` | PRNG determinístico, streams independentes por nome |
| 062 | `feat(simulation-core): implement workload arrival models` | Constant, ramp, spike, burst e Poisson, com testes estatísticos |
| 063 | `feat(application): map architecture graph to simulation input` | Mapper e validador de entrada de simulação |
| 064 | `feat(analytical-engine): calculate cpu and concurrency capacity` | Capacidade por CPU e concorrência por réplica |
| 065 | `feat(analytical-engine): calculate network and memory limits` | Bandwidth e memória como recursos separados |
| 066 | `feat(analytical-engine): implement analytical queue models` | M/M/1, M/M/c e M/M/c/K (fila limitada, probabilidade de rejeição) |
| 067 | `feat(analytical-engine): implement downstream wait accounting` | Chamador ocupa slot de concorrência sem ocupar CPU (Lei de Little) |
| 068 | `feat(analytical-engine): implement request class flow propagation` | Demanda propagada pelo caminho de cada classe; LB transparente |
| 069 | `feat(simulation-core): implement cache hit ratio model` | Aproximação de Che com Zipf, TTL e warm-up |
| 070 | `feat(analytical-engine): model cache short circuit` | Hit encerra o caminho; miss segue para o próximo passo |
| 071 | `feat(analytical-engine): model shared host contention` | Pool do host compartilhado por processor sharing, com limites opcionais |
| 072 | `feat(analytical-engine): model database cost per query type` | Pool, CPU e IOPS por tipo de query |
| 073 | `feat(analytical-engine): model asynchronous queue and worker` | Request termina na publicação; job assíncrono com backlog e idade da mensagem |
| 074 | `feat(analytical-engine): implement bottleneck detection` | Identifica o recurso limitante por nó |
| 075 | `test(analytical-engine): verify queueing theory formulas` | Comparação com resultados conhecidos da literatura |
| 076 | `test(analytical-engine): verify flow conservation invariants` | Property-based: chegadas = conclusões + falhas + pendentes |
| 077 | `docs(mathematical-models): document analytical models` | Fórmulas, hipóteses, limitações e referências |
| 078 | `feat(web): run analytical engine in a web worker` | Execução fora da main thread, com cancelamento |
| 079 | `feat(web): show live analytical preview` | Utilização e gargalo por nó a cada edição, com debounce, rotulado como estimativa |
| 080 | `perf(analytical-engine): benchmark analytical simulations` | Script `benchmark` registra baseline medido |

### Seção 5 — Motor de eventos discretos (DES) (commits 081–104)

**Objetivo.** DES determinístico e testado contra o motor analítico, cobrindo classes de requisição, filas limitadas, timeouts, dependências síncronas, jobs assíncronos e falhas.

**Notas de projeto.**

- DES e analítico são pacotes separados com contratos iguais. Nenhum importa o outro; a comparação vive em testes.
- Política padrão de sobrecarga: fila limitada por nó, cheia = rejeição 503, requisição acima do timeout do cliente expira na fila. Tudo configurável por nó.
- Timeout do cliente: o trabalho a jusante continua (trabalho órfão, retry storm visível), salvo aresta com propagação de deadline.
- Processor sharing do host é implementado com reagendamento de eventos de conclusão. É o modelo de maior risco desta seção e ganha ADR própria.

**Critério de saída:** `check` limpo, documentação atualizada e todos os commits abaixo feitos na ordem.

| # | Commit | Entrega e critério de aceite |
|---|---|---|
| 081 | `feat(des-engine): implement virtual simulation clock` | Relógio monotônico, eventos não podem ir ao passado |
| 082 | `feat(des-engine): implement event priority queue` | Heap binário com desempate determinístico |
| 083 | `feat(des-engine): define simulation event types` | Uniões discriminadas com checagem de exaustividade |
| 084 | `feat(des-engine): implement event scheduler` | Agendamento, despacho e orçamento de eventos |
| 085 | `feat(des-engine): implement resource acquisition` | Aquisição e liberação de CPU, concorrência e conexões |
| 086 | `feat(des-engine): implement bounded fifo queues` | Rejeição, expiração por timeout na fila |
| 087 | `feat(des-engine): implement service time distributions` | Constante, exponencial e lognormal por stream |
| 088 | `feat(des-engine): implement request lifecycle along class paths` | Chegada, passos, conclusão e falha |
| 089 | `feat(des-engine): implement synchronous dependency calls` | Chamador mantém slot, não mantém CPU |
| 090 | `feat(des-engine): implement network delay` | Latência e transferência por aresta |
| 091 | `feat(des-engine): implement client timeouts and orphan work` | Expiração única, trabalho órfão, deadline opcional por aresta |
| 092 | `feat(des-engine): implement retry scheduling` | Limite, backoff e jitter configuráveis por aresta |
| 093 | `feat(des-engine): implement shared host processor sharing` | Contenção de CPU, RAM e disco no host |
| 094 | `feat(des-engine): implement cache behavior` | Hit ratio de Che com warm-up após partida a frio |
| 095 | `feat(des-engine): implement database connection pool and query costs` | Espera, esgotamento, CPU e IOPS por query |
| 096 | `feat(des-engine): implement asynchronous message delivery` | Publish encerra a requisição; jobs com caminho e métricas próprios |
| 097 | `feat(des-engine): implement failure injection and recovery` | Falha de nó ou host afeta tudo que está aninhado; recuperação |
| 098 | `feat(des-engine): add simulation execution limits` | Proteção contra loops, retries ilimitados e explosão de eventos |
| 099 | `feat(des-engine): implement simulation cancellation` | Interrupção segura e liberação de recursos |
| 100 | `test(des-engine): verify discrete event determinism` | Mesmo seed gera mesmo resultado, independente de velocidade de reprodução |
| 101 | `test(des-engine): verify common random numbers` | Alterar a arquitetura não altera a sequência de chegadas |
| 102 | `test(des-engine): verify simulation invariants` | Property-based: nenhuma conclusão dupla, filas e latências não negativas |
| 103 | `test: compare discrete and analytical models` | Convergência em regimes estáveis (M/M/1, M/M/c, M/M/c/K) |
| 104 | `docs(mathematical-models): document discrete event models` | Hipóteses, limitações e cenários de validação |

### Seção 6 — Componentes MVP completos (commits 105–114)

**Objetivo.** Fechar o comportamento dos 8 componentes nos dois motores, vinculando `simulationModel` a cada definição. Aqui a regra 'componente só entra com simulação' passa a valer de verdade.

**Notas de projeto.**

- Fora do MVP, ficam no backlog: rate limiter, circuit breaker, read replicas, sharding, serverless, autoscaling, cron, CDN e demais categorias. Entrarão uma a uma, cada uma com modelo de simulação e de custo.
- Estratégias de balanceamento seguem o padrão Strategy.

**Critério de saída:** `check` limpo, documentação atualizada e todos os commits abaixo feitos na ordem.

| # | Commit | Entrega e critério de aceite |
|---|---|---|
| 105 | `feat(des-engine): implement round robin load balancing` | Distribuição uniforme entre réplicas |
| 106 | `feat(des-engine): implement least connections routing` | Seleção por concorrência |
| 107 | `feat(des-engine): implement weighted load balancing` | Distribuição ponderada |
| 108 | `feat(des-engine): implement health check routing` | Nó removido após detecção e reintegrado na recuperação |
| 109 | `feat(analytical-engine): model load balancing strategies` | Paridade analítica das estratégias |
| 110 | `feat(des-engine): implement cache ttl and eviction` | Expiração e capacidade, consistentes com o modelo de Che |
| 111 | `feat(des-engine): model message queue retention and backpressure` | Retenção, fila cheia e sinalização ao produtor |
| 112 | `feat(des-engine): implement competing consumers` | Workers paralelos consumindo a mesma fila |
| 113 | `feat(component-catalog): bind simulation models to mvp components` | Todo componente do catálogo aponta para um modelo real |
| 114 | `test: validate mvp component behaviors across engines` | Cenários de referência da seção 15 da especificação |

### Seção 7 — Motor híbrido, intervenções e streaming ao vivo (commits 115–133)

**Objetivo.** Escalar até um milhão de RPS simulados com fluido onde não há fila e DES onde há, e permitir intervir durante a execução com reprodutibilidade total.

**Notas de projeto.**

- Atribuição de modo é estática antes da execução: o analítico marca nós acima de ~70% de utilização, avaliados no pico do perfil de carga, mais vizinhos diretos, como DES. Não há troca de modo no meio da execução, exceto nos pontos discretos de intervenção.
- Uma execução é `seed + log de intervenções`. A cada intervenção o analítico reavalia quais nós rodam em DES.
- Playback é streaming ao vivo vindo do Worker, com intervenção durante a execução. Compute-then-replay foi rejeitado.
- O fluxo para a UI é sempre agregado e amostrado. Nenhum evento individual do DES vai para o estado do React.
- ADR obrigatória antes do primeiro commit da seção: acoplamento fluido↔DES nas fronteiras (taxa de chegada, atraso e perda devolvidos ao fluido).

**Critério de saída:** `check` limpo, documentação atualizada e todos os commits abaixo feitos na ordem.

| # | Commit | Entrega e critério de aceite |
|---|---|---|
| 115 | `docs(adr): define fluid to des coupling at mode boundaries` | ADR com a fronteira, as aproximações e o erro esperado |
| 116 | `feat(hybrid-engine): implement aggregated traffic batches` | Fluxo em lotes para nós não saturados |
| 117 | `feat(hybrid-engine): implement time step fluid simulation` | Evolução por intervalos |
| 118 | `feat(hybrid-engine): implement static mode planner` | Nós ≥ ~70% no pico mais vizinhos em DES |
| 119 | `feat(hybrid-engine): orchestrate fluid and discrete regions` | Orquestração e acoplamento nas fronteiras |
| 120 | `feat(simulation-core): implement weighted request sampling` | Amostras representativas para traces e animação |
| 121 | `feat(simulation-core): add simulation warmup configuration` | Exclusão do período transitório das métricas |
| 122 | `feat(simulation-core): implement open and closed workload models` | Chegadas independentes e usuários com think time |
| 123 | `feat(hybrid-engine): implement simulation snapshots` | Memento do estado para inspeção e replan |
| 124 | `feat(simulation-core): implement intervention log` | Intervenções com timestamp virtual aplicadas deterministicamente |
| 125 | `feat(hybrid-engine): replan modes at interventions` | Reavaliação dos modos em cada intervenção |
| 126 | `feat(simulation-core): implement monte carlo experiments` | Múltiplos seeds |
| 127 | `feat(simulation-core): calculate simulation uncertainty` | Intervalos de confiança |
| 128 | `feat(web): execute simulations in a streaming web worker` | Protocolo de mensagens: start, pause, speed, intervene, cancel e frames agregados |
| 129 | `feat(web): add simulation store` | Estado de simulação separado, sem eventos individuais |
| 130 | `perf(des-engine): optimize simulation event allocations` | Redução de alocações medida |
| 131 | `perf(hybrid-engine): benchmark million rps workloads` | Benchmark real, com hardware e data; resultado só publicado se medido |
| 132 | `test(hybrid-engine): verify hybrid approximation accuracy` | Erro documentado contra DES puro |
| 133 | `test(hybrid-engine): verify intervention reproducibility` | Mesmo seed e mesmo log geram o mesmo resultado |

### Seção 8 — Observabilidade e visualização (commits 134–151)

**Objetivo.** Tornar a execução observável: métricas, histogramas, traces amostrados, dashboard, partículas e controles de linha do tempo, com acessibilidade.

**Notas de projeto.**

- Métricas simuladas são sempre rotuladas como simuladas e distinguidas de estimativas analíticas. Resultado simulado nunca é apresentado como benchmark real.
- ECharts para gráficos e PixiJS para partículas proporcionais ao fluxo, nunca uma partícula por requisição em alta escala.
- Cor nunca é o único indicador de gargalo. `prefers-reduced-motion` desativa animações de partículas.

**Critério de saída:** `check` limpo, documentação atualizada e todos os commits abaixo feitos na ordem.

| # | Commit | Entrega e critério de aceite |
|---|---|---|
| 134 | `feat(simulation-core): define telemetry contracts` | Métricas, logs e traces tipados |
| 135 | `feat(simulation-core): collect per node metrics` | Utilização por recurso, throughput, fila |
| 136 | `feat(simulation-core): collect per edge metrics` | Tráfego, latência e erros |
| 137 | `feat(simulation-core): implement latency histograms` | Histogramas com buckets fixos |
| 138 | `feat(simulation-core): calculate latency percentiles` | p50, p95 e p99 |
| 139 | `feat(simulation-core): collect async job metrics` | Backlog, idade da mensagem, latência ponta a ponta |
| 140 | `feat(simulation-core): implement sampled request traces` | Caminho e causalidade |
| 141 | `feat(simulation-core): implement synthetic event logs` | Logs pesquisáveis, rotulados como sintéticos |
| 142 | `feat(web): add live simulation dashboard` | Gráficos ECharts em tempo virtual, com unidades |
| 143 | `feat(web): visualize request flow particles` | PixiJS, densidade proporcional ao fluxo |
| 144 | `feat(web): visualize node saturation and queues` | Heatmap com indicador não baseado só em cor, fila visível |
| 145 | `feat(web): add distributed trace waterfall` | Tempo por dependência |
| 146 | `feat(web): add simulation timeline controls` | Play, pause, velocidade, marcação de intervenções |
| 147 | `feat(web): add live intervention controls` | Adicionar cache, derrubar nó e escalar durante a execução |
| 148 | `feat(web): visualize failures and recovery` | Falhas e recuperação visíveis e textuais |
| 149 | `feat(web): add canvas text alternatives` | Resumo textual do estado do canvas para leitores de tela |
| 150 | `feat(web): add engine diagnostics panel` | Painel de desenvolvimento: duração, eventos, memória, versão do motor |
| 151 | `test: verify telemetry aggregation accuracy` | Contadores coerentes com o motor, animação não altera resultado |

### Seção 9 — Custos, SLOs, Advisor e comparação de cenários (commits 152–166)

**Objetivo.** Estimar custo, avaliar SLOs, recomendar patches de forma determinística e comparar antes/depois com a mesma carga e o mesmo seed.

**Notas de projeto.**

- Catálogo de preços em JSON versionado no repositório, com fonte, região, moeda e data. Perfis genéricos mais alguns reais (AWS, homelab), atualizados à mão. Nenhuma chamada de API de preço.
- Advisor: regras determinísticas (Chain of Responsibility) que emitem um patch de grafo; um clique executa antes/depois com o mesmo seed e compara latência, erros e custo. Cada recomendação mostra evidências, justificativa, risco e custo.
- Escopo das regras limitado aos 8 componentes: CPU alta na aplicação, banco saturado por leitura (sugerir cache), pool esgotado, fila crescendo (mais workers), retry storm (backoff), falha de host sem redundância, custo alto com baixa utilização.

**Critério de saída:** `check` limpo, documentação atualizada e todos os commits abaixo feitos na ordem.

| # | Commit | Entrega e critério de aceite |
|---|---|---|
| 152 | `feat(cost-estimator): define pricing catalog schema` | Preço com unidade, região, moeda, fonte e data |
| 153 | `feat(cost-estimator): add versioned pricing catalog` | JSON com perfis genéricos, AWS e homelab |
| 154 | `feat(cost-estimator): implement compute and storage cost models` | Cobrança por tempo e capacidade |
| 155 | `feat(cost-estimator): implement network and queue cost models` | Egress e mensagens |
| 156 | `feat(cost-estimator): implement on premise cost model` | Energia e amortização |
| 157 | `feat(component-catalog): bind cost models to mvp components` | Todo componente com modelo de custo |
| 158 | `feat(web): add cost breakdown dashboard` | Custo por recurso e por componente |
| 159 | `feat(cost-estimator): calculate cost per successful request` | Eficiência econômica |
| 160 | `feat(domain): define service level objectives` | SLOs como especificações compostas |
| 161 | `feat(advisor): implement bottleneck diagnosis rules` | Evidências e causas por regra |
| 162 | `feat(advisor): implement recommendations as graph patches` | Patch aplicável pelos comandos do editor |
| 163 | `feat(application): implement before and after experiment` | Mesmo seed, mesma carga, comparação de latência, erros e custo |
| 164 | `feat(web): add advisor and comparison panel` | Recomendação, justificativa e resultado lado a lado |
| 165 | `feat(web): add scenario manager` | Clonar e comparar cenários |
| 166 | `test(advisor): verify billing and recommendation rules` | Casos financeiros e técnicos |

### Seção 10 — Níveis C4, templates e desafios (commits 167–178)

**Objetivo.** Camada educacional enxuta: zoom contexto/containers, templates livres e 4 desafios avaliados por SLO.

**Notas de projeto.**

- C4 v1 só tem contexto e containers. UML, GoF e níveis de componente e código ficam fora da v1.
- Hierarquias independentes: física (nesting, usada pelo motor) e lógica (tag de sistema; a visão de contexto é gerada a partir dela). Um host pode servir vários sistemas.
- Desafios: blog caseiro, encurtador de URL, API de tarefas e Black Friday, julgados por p95, taxa de erros e orçamento. As demais ideias viram templates livres.

**Critério de saída:** `check` limpo, documentação atualizada e todos os commits abaixo feitos na ordem.

| # | Commit | Entrega e critério de aceite |
|---|---|---|
| 167 | `feat(web): add system grouping controls` | Atribuir nós a sistemas lógicos |
| 168 | `feat(web): generate c4 context view` | Visão de contexto derivada das tags |
| 169 | `feat(web): implement semantic zoom between context and containers` | Alternância entre os dois níveis |
| 170 | `feat(application): implement architecture template registry` | Templates versionados |
| 171 | `feat(education): add free architecture templates` | Monólito simples, web-queue-worker, cache-aside, servidor doméstico |
| 172 | `feat(education): define challenge model` | Desafio = cenário + SLOs + orçamento |
| 173 | `feat(education): implement challenge evaluation` | Avaliação por p95, erros e custo |
| 174 | `feat(education): add home blog and url shortener challenges` | Dois desafios iniciais jogáveis |
| 175 | `feat(education): add tasks api and black friday challenges` | Dois desafios restantes |
| 176 | `feat(web): add contextual component documentation` | Explicações e fórmulas no inspetor |
| 177 | `test(e2e): cover learning scenarios` | Fluxo completo de um desafio |
| 178 | `docs: publish simulation mathematics reference` | Referência consolidada de fórmulas e limitações |

### Seção 11 — Segurança, acessibilidade, desempenho e release (commits 179–190)

**Objetivo.** Endurecer, medir, empacotar e publicar a v1.0.0 local-first.

**Notas de projeto.**

- Sem backend: segurança aqui significa entrada não confiável (JSON importado), orçamento de recursos no Worker, XSS e dependências.
- Docker entra como ambiente reproduzível (multi-stage, usuário não root, healthcheck) e desenvolvimento nativo continua possível.
- O roadmap original previa backend, auth, filas e OpenTelemetry da plataforma. Todos foram cortados com o corte do backend.

**Critério de saída:** `check` limpo, documentação atualizada e todos os commits abaixo feitos na ordem.

| # | Commit | Entrega e critério de aceite |
|---|---|---|
| 179 | `security: harden untrusted project imports` | Fuzz com fast-check, limites de tamanho, nós e profundidade |
| 180 | `security: enforce simulation resource budgets` | Limites de eventos, memória e duração no Worker |
| 181 | `security: add content security policy and dependency audit script` | CSP restritiva e script local de auditoria |
| 182 | `test: add accessibility validation` | Teclado, contraste e leitor de tela nos fluxos principais |
| 183 | `feat(web): add keyboard shortcuts` | Atalhos documentados e descobríveis |
| 184 | `feat(web): support reduced motion preferences` | Animações opcionais em todo o app |
| 185 | `perf(web): optimize large architecture rendering` | Benchmark real com centenas de nós |
| 186 | `test: add regression simulation fixtures` | Resultados históricos preservados por versão do motor |
| 187 | `build(docker): add multi-stage build and compose` | `docker compose up --build` funcional |
| 188 | `docs: publish self hosting and usage guides` | README em inglês atualizado, portas e configuração documentadas |
| 189 | `docs: add contributor guide for new components` | Guia completo de extensão do catálogo |
| 190 | `chore: release scalelab v1.0.0` | Changelog, versão e tag |

## 4. Riscos principais

- **Schemas antes do motor.** Mitigação: seção 2 fecha classes de requisição, nesting e tags; qualquer mudança posterior de schema passa por migração versionada.
- **Acoplamento fluido↔DES.** É onde o híbrido pode produzir números convincentes e errados. Mitigação: ADR antes de codar, teste de erro contra DES puro e erro documentado.
- **Processor sharing do host no DES.** Complexidade alta de reagendamento. Mitigação: ADR, testes contra solução analítica de PS.
- **Precisão percebida.** Mitigação: rótulos de procedência (hipotético, analítico, documentado), estimado vs simulado sempre distintos, nenhum benchmark publicado sem medição.
- **Escopo.** 8 componentes e 4 desafios na v1; todo o resto vai ao backlog.
- **Desempenho do canvas e do Worker em máquinas modestas.** Mitigação: orçamentos de eventos e memória, perfilamento antes de otimizar.

## 5. Dependências previstas e justificativa

| Dependência | Seção | Justificativa |
|---|---|---|
| typescript, eslint, prettier, vitest, fast-check | 1 | Obrigatórias nas guidelines |
| eslint-plugin-import-x (ou equivalente) | 1 | Detecção de ciclos de importação; sem ela a regra 'sem dependências circulares' não é verificável |
| react, vite, tailwindcss | 1 | Stack definida |
| zustand, zod | 2–3 | Stack definida |
| @xyflow/react | 3 | Editor de grafos |
| dexie | 3 | Persistência local definida nas guidelines |
| biblioteca de layout (a escolher, ex.: dagre) | 3 | Layout automático; avaliar antes de entrar, ou implementar layout em camadas simples |
| echarts, pixi.js | 8 | Gráficos e partículas |
| playwright, @testing-library/react, storybook | 1+ | Definidos nas guidelines |
| @axe-core/playwright | 11 | Auditoria de acessibilidade automatizada |

Sem dependência para PRNG, heap, filas, estatística ou Che: serão implementações próprias e testadas.

## 6. Decisões abertas

- **Gerenciador de pacotes e tarefas.** As guidelines usam `bun run` e recomendam Bun. A especificação original citava pnpm + Turborepo. Recomendação: Bun workspaces, sem Turborepo por ora (YAGNI), reavaliando se o tempo de build incomodar.
- **Estilização.** Tailwind sobre design tokens em CSS custom properties nos primitivos, CSS Modules nos componentes complexos (nós do canvas). Se preferir só uma abordagem, ajustar na seção 1.
- **Catálogo antes do modelo.** Os 8 componentes são registrados na seção 2 com schema e sem modelo de simulação, e só ficam completos na seção 5. Alternativa: adiar o registro para quando o modelo existir, o que atrasa o editor.
- **Storybook.** Mantido na seção 1 por ser 'recomendado', mas pode ser adiado sem impacto no resto.
- **Idioma desta documentação.** `docs/` em português para você, README e código em inglês, conforme as guidelines.

## 7. Backlog pós-v1

Rate limiter, circuit breaker, read replicas e lag de replicação, sharding e partições quentes, serverless e cold start, autoscaling, cron e batch, CDN, DNS, índices e working set no banco, cache stampede, desafios restantes, mais templates, calibração com benchmarks reais, níveis C4 de componente e código, UML, e eventual backend caso o compartilhamento passe a ser necessário (exigiria nova decisão arquitetural).

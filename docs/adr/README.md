# Architecture Decision Records

Este diretório registra as decisões arquiteturais do ScaleLab e seus trade-offs, no formato de _Architecture Decision Records_ (ADRs).

## Como usar

1. Copie [`0000-template.md`](./0000-template.md) para `NNNN-titulo-em-kebab-case.md`, usando o próximo número livre.
2. Preencha o contexto, a decisão, as alternativas e as consequências.
3. Adicione a ADR ao índice abaixo, com o status.
4. Uma ADR aceita não é editada para mudar a decisão: crie outra que a substitua e marque a antiga como `Superseded`.

## Status possíveis

| Status       | Significado                                  |
| ------------ | -------------------------------------------- |
| `Proposed`   | Em discussão, ainda não vale como decisão    |
| `Accepted`   | Decisão em vigor                             |
| `Superseded` | Substituída por outra ADR (indicar qual)     |
| `Deprecated` | Não se aplica mais, sem uma ADR substituta   |

Alterações arquiteturais significativas exigem autorização prévia (ver `AGENTS.md`) e uma ADR correspondente.

## Índice

| ADR | Título | Status |
| --- | --- | --- |
| [0001](./0001-local-first-without-backend.md) | Aplicação local-first, sem backend | Accepted |
| [0002](./0002-hybrid-engine-with-static-mode-assignment.md) | Motor híbrido com atribuição estática de modo | Accepted |
| [0003](./0003-request-classes-own-the-call-paths.md) | Classes de requisição são donas dos caminhos | Accepted |
| [0004](./0004-independent-physical-and-logical-hierarchies.md) | Hierarquias física e lógica independentes | Accepted |
| [0005](./0005-independent-random-streams-per-source.md) | Streams de números aleatórios independentes por fonte | Accepted |
| [0006](./0006-tooling-and-build-decisions.md) | Ferramentas, gerenciador de pacotes e automação local | Accepted |
| [0007](./0007-own-layered-graph-layout.md) | Layout automático próprio em camadas | Accepted |
| [0008](./0008-internationalization.md) | Internacionalização própria e tipada (en e pt-BR) | Accepted |
| [0009](./0009-application-depends-on-simulation-core.md) | `application` passa a depender de `simulation-core` | Accepted |
| [0010](./0010-host-processor-sharing-with-virtual-time.md) | Processor sharing do host por tempo virtual | Accepted |
| [0011](./0011-load-balancer-settings-as-component-configuration.md) | Health check e pesos do balanceador como configuração do componente | Accepted |
| [0012](./0012-fluid-to-des-coupling-at-mode-boundaries.md) | Acoplamento fluido ↔ DES nas fronteiras entre modos | Accepted |
| [0013](./0013-hybrid-engine-depends-on-simulation-core.md) | `hybrid-engine` passa a depender de `simulation-core` | Accepted |
| [0014](./0014-observability-and-live-visualization.md) | Observabilidade e visualização ao vivo da simulação | Accepted |
| [0015](./0015-add-cache-intervention.md) | Intervenção `add-cache`: um cache entra no caminho durante a execução | Accepted |
| [0016](./0016-live-reconfiguration-of-the-discrete-event-session.md) | Reconfiguração viva da sessão do DES | Accepted |
| [0017](./0017-costs-objectives-and-advisor.md) | Custos, objetivos de nível de serviço e consultor | Accepted |
| [0018](./0018-fidelity-and-portability-adjustments.md) | Fidelidade da reconfiguração viva, percentis medidos e projeto portátil (schema v4) | Accepted |
| [0019](./0019-education-layer.md) | Camada educacional: sistemas, C4, templates e desafios | Accepted |
| [0020](./0020-hardening-accessibility-and-distribution.md) | Segurança, limites de execução, acessibilidade, desempenho do frontend e distribuição | Accepted |
| [0021](./0021-local-only-distribution.md) | Distribuição exclusivamente local: sem serviço, offline e importação em _worker_ | Accepted |

Para o **ScaleLab**, adotaria um conjunto de diretrizes de engenharia baseado em Clean Code, Clean Architecture, SOLID, princípios de Domain-Driven Design (DDD) e boas práticas modernas de TypeScript, React e desenvolvimento de software.

O objetivo é construir um projeto de estudo com qualidade profissional, que também sirva como portfólio de engenharia, sem adicionar burocracias de um ambiente corporativo de entrega contínua.

Este conteúdo pode compor um arquivo `DEVELOPMENT_GUIDELINES.md` na raiz do repositório e servir como referência para desenvolvedores e agentes de IA.

# **1. Princípios fundamentais**

- **SOLID** — aplicar os cinco princípios de orientação a objetos quando pertinentes, inclusive em arquiteturas funcionais.
- **DRY (Don't Repeat Yourself)** — evitar duplicação de conhecimento e regras de negócio.
- **KISS (Keep It Simple, Stupid)** — priorizar soluções simples e compreensíveis.
- **YAGNI (You Aren't Gonna Need It)** — não implementar abstrações para necessidades hipotéticas.
- **Separation of Concerns** — separar responsabilidades.
- **Single Source of Truth** — manter uma fonte de verdade para cada informação.
- **Composition over Inheritance** — priorizar composição em vez de herança.
- **Convention over Configuration** — estabelecer convenções consistentes.
- **Fail Fast** — identificar estados inválidos o mais cedo possível.
- **Principle of Least Surprise** — comportamentos previsíveis.
- **Explicit over Implicit** — evitar comportamentos mágicos e efeitos colaterais ocultos.
- **High Cohesion, Low Coupling** — alta coesão e baixo acoplamento.
- **Encapsulation** — proteger detalhes internos de implementação.
- **Immutability** — priorizar estruturas imutáveis quando adequado.
- Evitar overengineering e abstrações prematuras.
- Priorizar legibilidade sobre soluções excessivamente concisas.
- Considerar desempenho, segurança, acessibilidade e manutenção desde a concepção.

# **2. Nomenclatura e organização do código**

- Todas as variáveis, funções, classes, componentes, arquivos, diretórios e comentários técnicos devem estar em inglês.
- Utilizar nomes semânticos e autoexplicativos.
- Evitar abreviações desnecessárias.
- Evitar nomes genéricos como `data`, `item`, `obj`, `temp` e `handle` quando o contexto não for suficiente.
- Utilizar verbos para funções e substantivos para entidades.
- Utilizar prefixos como `is`, `has`, `can` e `should` para booleanos.
- Explicitar unidades de medida nos nomes quando necessário.
- Evitar magic numbers e magic strings.
- Centralizar constantes de domínio.
- Manter consistência na nomenclatura.
- Evitar comentários que apenas descrevam o que o código já faz.
- Documentar principalmente o motivo das decisões e suas limitações.

| Elemento                | Convenção           | Exemplo                    |
| ----------------------- | ------------------- | -------------------------- |
| Variáveis               | camelCase           | `requestCount`             |
| Funções                 | camelCase           | `calculateThroughput()`    |
| Componentes             | PascalCase          | `DatabaseNode`             |
| Classes                 | PascalCase          | `SimulationEngine`         |
| Interfaces e tipos      | PascalCase          | `SimulationConfig`         |
| Constantes globais      | UPPER_SNAKE_CASE    | `MAX_QUEUE_SIZE`           |
| Hooks                   | camelCase com `use` | `useSimulation`            |
| Booleanos               | Prefixo semântico   | `isOverloaded`             |
| Diretórios              | kebab-case          | `simulation-engine`        |
| Arquivos de lógica      | kebab-case          | `calculate-latency.ts`     |
| Arquivos de componentes | PascalCase          | `DatabaseNode.tsx`         |
| Unidades                | Sufixo explícito    | `latencyMs`, `memoryBytes` |

# **3. Clean Code**

- Funções pequenas e com responsabilidade bem definida.
- Evitar funções com muitos parâmetros.
- Utilizar objetos tipados para conjuntos complexos de parâmetros.
- Evitar níveis excessivos de aninhamento.
- Utilizar early returns e guard clauses.
- Evitar condicionais complexas dentro de outras condicionais.
- Evitar ternários aninhados.
- Extrair expressões complexas para funções ou variáveis semânticas.
- Priorizar funções puras.
- Isolar efeitos colaterais.
- Evitar mutações inesperadas.
- Não utilizar parâmetros booleanos para alternar responsabilidades completamente diferentes.
- Evitar arquivos que concentrem responsabilidades não relacionadas.
- Remover código morto, imports não utilizados e trechos comentados.
- Não engolir exceções silenciosamente.
- Evitar otimizações prematuras.
- Refatorar código quando sua complexidade começar a prejudicar a compreensão.
- Não estabelecer limites arbitrários de linhas por função ou arquivo; utilizar responsabilidade e coesão como critérios.

**Exemplo:**

Evitar

```
const x = r / c;

if (x > 0.9) {
  setStatus("red");
}
```

Preferir

```
const utilization =
  requestRate / capacity;

const isOverloaded =
  utilization > CRITICAL_THRESHOLD;
```

# **4. Clean Architecture**

A arquitetura deve separar o funcionamento do simulador das tecnologias utilizadas para apresentá-lo.

As dependências de código apontam para as camadas internas.

- Aplicar Dependency Inversion.
- Isolar regras de negócio de frameworks e bibliotecas externas.
- Não permitir que o domínio dependa do React.
- Não permitir que o motor de simulação dependa do canvas.
- Separar entidades, casos de uso, adaptadores e infraestrutura.
- Utilizar interfaces nas fronteiras arquiteturais quando necessário.
- Utilizar Ports and Adapters.
- Aplicar Dependency Injection sem exigir um framework específico.
- Utilizar Repository Pattern para abstrair persistência quando houver necessidade.
- Utilizar DTOs para transferência de dados entre fronteiras.
- Utilizar mappers quando representações de dados forem diferentes.
- Evitar dependências circulares.
- Organizar módulos por domínio ou funcionalidade.
- Garantir que o motor de simulação possa ser executado e testado sem interface gráfica.
- Utilizar um monólito modular como ponto de partida, evitando microsserviços desnecessários.

# **5. Componentização e React**

- Componentização segmentada por responsabilidade.
- Priorizar **Dumb Components (Presentational Components)**.
- Separar apresentação, gerenciamento de estado e regras de negócio.
- Utilizar Smart Components ou containers quando necessário.
- Priorizar composição de componentes.
- Evitar componentes monolíticos.
- Evitar prop drilling excessivo.
- Manter o estado o mais próximo possível de quem o utiliza.
- Extrair lógica reutilizável para custom hooks.
- Não utilizar hooks como depósito indiscriminado de lógica.
- Manter regras de negócio independentes dos hooks do React.
- Não declarar componentes React dentro da função de renderização de outros componentes.
- Extrair blocos JSX complexos para componentes próprios.
- Evitar grandes blocos condicionais dentro do JSX.
- Separar estilos complexos em arquivos próprios.
- Evitar estilos inline, exceto valores genuinamente dinâmicos.
- Utilizar design tokens.
- Padronizar estados de loading, empty, error, disabled e success.
- Utilizar componentes controlados quando apropriado.
- Utilizar keys estáveis em listas.
- Evitar utilizar índices de arrays como keys em listas mutáveis.
- Utilizar Error Boundaries.
- Evitar `useEffect` para calcular estados derivados.
- Evitar duplicação de estado.
- Utilizar `useMemo`, `useCallback` e `React.memo` quando houver benefício identificado.
- Evitar manipulação direta do DOM quando o React oferecer uma solução adequada.

## **Exemplo de organização de um componente**

**database-node/**

DatabaseNode.tsx

Apresentação visual

DatabaseNodeContainer.tsx

Integração com o estado, se necessária

DatabaseNode.module.css

Estilização

database-node.types.ts

Contratos e propriedades

database-node.helpers.ts

Funções auxiliares específicas

database-node.constants.ts

Constantes locais

useDatabaseNode.ts

Lógica de interação

DatabaseNode.test.tsx

Testes do componente

index.ts

Interface pública do módulo

Não é necessário criar todos esses arquivos para cada componente. Eles devem existir conforme a responsabilidade e complexidade do componente.

# **6. TypeScript**

- Ativar `strict: true`.
- Ativar `noUncheckedIndexedAccess`.
- Ativar `exactOptionalPropertyTypes` quando compatível.
- Evitar `any`.
- Utilizar `unknown` para dados externos ainda não validados.
- Evitar type assertions desnecessárias.
- Evitar o operador non-null assertion (`!`) sem garantias.
- Utilizar discriminated unions para representar estados e eventos.
- Utilizar generics quando houver benefício real de reutilização.
- Utilizar `readonly` para estruturas que não devem ser modificadas.
- Priorizar type inference quando o tipo for evidente.
- Utilizar `satisfies` para validar contratos sem perder inferência.
- Garantir exhaustive checking em unions.
- Utilizar Zod ou equivalente para validação em runtime.
- Diferenciar tipos de domínio, persistência e apresentação quando suas responsabilidades forem diferentes.
- Não utilizar tipos complexos apenas para demonstrar domínio técnico.

# **7. Helpers, Utils e Custom Hooks**

- Helpers devem ter responsabilidades específicas.
- Utilitários genéricos devem ser independentes do domínio.
- Evitar arquivos gigantes chamados `utils.ts`.
- Separar utilitários por contexto.
- Priorizar funções puras e determinísticas.
- Manter helpers específicos próximos ao módulo que os utiliza.
- Promover helpers para módulos compartilhados somente quando houver reutilização real.
- Utilizar custom hooks para encapsular comportamento relacionado ao React.
- Separar algoritmos matemáticos dos hooks.
- Evitar dependências ocultas de estados globais.

| Categoria           | Exemplo                       |
| ------------------- | ----------------------------- |
| Helper de domínio   | `calculateQueueCapacity()`    |
| Utilitário genérico | `formatBytes()`               |
| Custom hook         | `useSimulationPlayback()`     |
| Caso de uso         | `RunSimulationUseCase`        |
| Serviço de domínio  | `BottleneckAnalyzer`          |
| Adaptador           | `IndexedDBProjectRepository`  |
| Mapper              | `mapGraphToSimulationInput()` |
| Validador           | `validateSimulationGraph()`   |

# **8. Design Patterns**

Utilizar os padrões de projeto quando resolverem problemas reais, não apenas para incluir os 23 padrões GoF no projeto.

| Padrão                  | Aplicação no ScaleLab                                           |
| ----------------------- | --------------------------------------------------------------- |
| Strategy                | Algoritmos de load balancing                                    |
| Factory                 | Criação de componentes simuláveis                               |
| Abstract Factory        | Famílias de componentes de infraestrutura                       |
| Adapter                 | Integração com bibliotecas externas                             |
| Observer                | Atualizações das métricas                                       |
| Command                 | Undo e redo do canvas                                           |
| Composite               | Agrupamento de componentes e servidores                         |
| State                   | Estados da simulação                                            |
| Builder                 | Construção de cenários complexos                                |
| Facade                  | Interface pública do motor                                      |
| Decorator               | Instrumentação de componentes                                   |
| Chain of Responsibility | Regras do Advisor                                               |
| Memento                 | Snapshots da simulação                                          |
| Repository              | Persistência de projetos                                        |
| Specification           | Validação de cenários e SLOs                                    |
| Dependency Injection    | Substituição de implementações                                  |
| Event Sourcing          | Registro de intervenções durante a simulação, quando necessário |

# **9. Gerenciamento de estado**

- Separar estado visual, estado de domínio e estado de simulação.
- Utilizar Zustand ou solução equivalente para estado compartilhado, quando necessário.
- Não concentrar toda a aplicação em uma única store.
- Utilizar seletores específicos.
- Evitar armazenar informações que podem ser derivadas.
- Não misturar estado persistente com estado temporário da interface.
- Utilizar atualizações imutáveis.
- Separar histórico de edição do histórico da simulação.
- Implementar undo e redo por comandos ou patches.
- Evitar renderizações desnecessárias durante a simulação.
- Não armazenar cada evento individual do DES no estado reativo do React.

# **10. Persistência, banco de dados e ORM**

- Utilizar IndexedDB para persistência local.
- Utilizar Dexie.js como camada de abstração do IndexedDB.
- Caso seja introduzido um backend SQL, utilizar ORM como Prisma ou Drizzle.
- Utilizar migrations versionadas.
- Não alterar schemas de produção manualmente.
- Validar dados antes da persistência.
- Utilizar transações em operações que exigem atomicidade.
- Definir índices de acordo com os padrões de consulta.
- Evitar consultas N+1.
- Evitar `SELECT *` desnecessário.
- Utilizar paginação para grandes volumes de dados.
- Utilizar queries parametrizadas.
- Não expor entidades do ORM diretamente à interface.
- Versionar o schema dos projetos exportados.
- Implementar migração de arquivos JSON antigos.
- Garantir importação e exportação de projetos.
- Evitar dependência direta do mecanismo de persistência nas regras de negócio.

**Observação:** o IndexedDB não precisa de um ORM relacional. O Dexie.js é suficiente para uma arquitetura local-first.

# **11. Estilização e Design System**

- Utilizar arquivos de estilização separados para componentes complexos.
- Priorizar CSS Modules ou outra solução consistente de encapsulamento.
- Utilizar Tailwind CSS de forma organizada, caso seja escolhido.
- Evitar grandes sequências de classes repetidas.
- Centralizar design tokens.
- Utilizar CSS Custom Properties.
- Padronizar tipografia, espaçamentos, cores, bordas e sombras.
- Implementar dark mode e light mode.
- Utilizar ícones consistentes.
- Evitar valores de cores espalhados pelo código.
- Utilizar componentes reutilizáveis para elementos básicos da interface.
- Separar componentes do Design System de componentes de domínio.
- Utilizar Storybook para documentar componentes quando agregar valor.
- Implementar responsividade.
- Respeitar `prefers-reduced-motion`.
- Utilizar animações que não comprometam o desempenho do canvas.

# **12. Testes e qualidade de software**

Os testes devem fazer parte do desenvolvimento, mesmo sem uma infraestrutura de integração contínua.

Pirâmide de testes: priorizar testes rápidos e independentes.

- Utilizar Vitest para testes unitários.
- Utilizar React Testing Library para componentes.
- Utilizar Playwright para testes E2E.
- Utilizar fast-check para Property-Based Testing.
- Aplicar TDD principalmente em algoritmos críticos.
- Utilizar Arrange, Act, Assert.
- Testar comportamentos, não detalhes internos de implementação.
- Utilizar mocks somente quando necessário.
- Criar fixtures reutilizáveis.
- Testar casos extremos e condições de erro.
- Garantir testes determinísticos.
- Evitar dependência da ordem de execução dos testes.
- Utilizar testes de regressão para bugs corrigidos.
- Implementar benchmarks do motor.
- Testar cenários de alta carga.
- Testar importação e exportação de projetos.
- Testar acessibilidade.
- Priorizar cobertura de regras críticas em vez de perseguir uma porcentagem arbitrária.
- Executar os testes localmente antes de commits relevantes.

# **13. Boas práticas específicas do motor de simulação**

Esta é uma das partes mais importantes do ScaleLab, pois diferencia um simulador de engenharia de um simples editor de diagramas.

- Separar completamente o motor analítico do motor DES.
- Utilizar contratos de entrada e saída consistentes entre os motores.
- Executar simulações pesadas em Web Workers.
- Separar tempo virtual de tempo real.
- Utilizar seeds determinísticas.
- Utilizar streams independentes de RNG.
- Registrar intervenções com timestamps virtuais.
- Versionar os modelos matemáticos.
- Documentar fórmulas, hipóteses e limitações.
- Garantir consistência das unidades de medida.
- Evitar representar capacidade infinita implicitamente.
- Modelar contenção de CPU, RAM, disco e conexões separadamente.
- Validar grafos antes de executar simulações.
- Detectar ciclos inválidos.
- Limitar retries e loops.
- Implementar cancelamento de simulações.
- Implementar orçamento computacional de eventos.
- Utilizar estruturas de dados eficientes, como priority queues e heaps.
- Não criar uma animação individual para cada requisição em cenários de alta escala.
- Agregar métricas antes de enviá-las para a interface.
- Utilizar snapshots para replay e inspeção.
- Separar métricas estimadas de métricas obtidas pelo DES.
- Validar o DES contra soluções analíticas em cenários compatíveis.
- Utilizar testes de invariantes matemáticas.
- Implementar comparação antes/depois com a mesma carga de entrada.
- Registrar a versão do motor utilizada em cada execução.
- Não apresentar resultados simulados como benchmarks reais.
- Utilizar intervalos de confiança quando houver múltiplas execuções estocásticas.

# **14. Performance**

- Utilizar lazy loading.
- Utilizar code splitting.
- Evitar bloquear a main thread.
- Utilizar Web Workers para processamento intensivo.
- Utilizar virtualização de listas extensas.
- Utilizar debounce e throttle quando necessário.
- Evitar reprocessamento desnecessário de grafos.
- Utilizar cache para cálculos reutilizáveis.
- Implementar processamento incremental quando justificável.
- Evitar memory leaks.
- Remover event listeners e subscriptions quando não forem mais necessários.
- Liberar recursos de workers finalizados.
- Utilizar estruturas de dados apropriadas.
- Considerar complexidade temporal e espacial dos algoritmos.
- Utilizar profiling antes de otimizar.
- Estabelecer limites de memória e processamento.
- Avaliar desempenho em computadores com configurações modestas.
- Não comprometer a precisão matemática silenciosamente para melhorar desempenho.

# **15. Segurança**

- Aplicar Security by Design.
- Considerar as recomendações do OWASP Top 10.
- Validar todas as entradas externas.
- Validar arquivos JSON importados.
- Limitar tamanho de arquivos e grafos.
- Evitar execução de código arbitrário fornecido pelo usuário.
- Evitar `eval()` e mecanismos equivalentes.
- Prevenir XSS.
- Sanitizar Markdown e conteúdo HTML quando aplicável.
- Não armazenar segredos no frontend.
- Utilizar variáveis de ambiente para configurações externas.
- Não versionar arquivos `.env` com credenciais.
- Disponibilizar `.env.example` quando necessário.
- Aplicar princípio do menor privilégio.
- Auditar dependências periodicamente.
- Evitar bibliotecas abandonadas ou desnecessárias.
- Utilizar versões estáveis das dependências.
- Manter lockfiles versionados.
- Executar containers sem privilégios de root quando possível.
- Não incluir dados sensíveis nos logs.

# **16. Tratamento de erros e observabilidade**

- Criar erros de domínio semânticos.
- Diferenciar erros de validação, infraestrutura e execução.
- Evitar lançar strings como exceções.
- Utilizar mensagens de erro claras e acionáveis.
- Utilizar structured logging quando necessário.
- Centralizar a configuração de logs.
- Diferenciar níveis `debug`, `info`, `warn` e `error`.
- Não utilizar `console.log` indiscriminadamente.
- Preservar a causa original das exceções.
- Não expor stack traces ao usuário final.
- Registrar duração e consumo de recursos das simulações.
- Diferenciar observabilidade da aplicação de observabilidade do cenário simulado.
- Implementar um painel de diagnóstico do motor para desenvolvimento.
- Evitar adicionar Prometheus, Grafana ou serviços externos apenas para monitorar o próprio aplicativo local.

# **17. Acessibilidade e experiência do usuário**

- Seguir WCAG 2.2 nível AA como referência.
- Utilizar HTML semântico.
- Garantir navegação por teclado.
- Garantir contraste adequado.
- Utilizar ARIA quando necessário.
- Não depender exclusivamente de cores para indicar gargalos.
- Disponibilizar tooltips explicativos.
- Exibir unidades em todas as métricas.
- Explicar conceitos técnicos dentro da interface.
- Disponibilizar alternativas textuais para informações do canvas.
- Implementar atalhos de teclado.
- Implementar confirmação para ações destrutivas.
- Garantir feedback visual durante operações demoradas.
- Preservar o trabalho do usuário em caso de falhas.
- Diferenciar alertas, erros e recomendações.
- Exibir a justificativa técnica das recomendações do Advisor.

# **18. Docker e ambiente de desenvolvimento**

O Docker deve fazer parte do projeto, mas sem introduzir uma infraestrutura de produção desnecessária.

- Utilizar Dockerfile.
- Utilizar Docker Compose quando houver múltiplos serviços ou perfis de execução.
- Utilizar multi-stage builds.
- Utilizar imagens base oficiais e enxutas.
- Fixar versões relevantes das imagens.
- Utilizar `.dockerignore`.
- Executar containers com usuário não root quando possível.
- Não incluir segredos nas imagens.
- Utilizar volumes para dados persistentes, quando necessário.
- Configurar health checks quando aplicável.
- Permitir execução local com poucos comandos.
- Documentar portas e configurações.
- Separar dependências de desenvolvimento e execução.
- Permitir desenvolvimento nativo sem Docker.
- Garantir builds reproduzíveis.
- Evitar Kubernetes, Terraform e orquestração distribuída para hospedar o próprio ScaleLab enquanto não houver necessidade.

Essas tecnologias podem existir como **componentes simuláveis dentro do ScaleLab**, sem necessariamente fazer parte da infraestrutura real do aplicativo.

# **19. Git e versionamento**

- Utilizar Conventional Commits.
- Manter commits pequenos, atômicos e semanticamente claros.
- Cada commit deve representar uma mudança compreensível.
- Evitar misturar refatoração, funcionalidades e correções no mesmo commit.
- Seguir o roadmap sequencial do projeto.
- Não exigir branches por funcionalidade.
- Não versionar dependências instaladas.
- Não versionar arquivos temporários.
- Configurar `.gitignore`.
- Utilizar Semantic Versioning para releases.
- Utilizar tags para versões relevantes.
- Manter um `CHANGELOG.md`.
- Executar verificações de qualidade manualmente antes de commits relevantes.

| Prefixo    | Exemplo                                          |
| ---------- | ------------------------------------------------ |
| `feat`     | `feat(simulation): implement event scheduler`    |
| `fix`      | `fix(cache): correct TTL expiration`             |
| `refactor` | `refactor(engine): isolate queue policies`       |
| `test`     | `test(engine): validate deterministic execution` |
| `docs`     | `docs(architecture): describe simulation models` |
| `perf`     | `perf(canvas): optimize edge rendering`          |
| `build`    | `build(docker): add multi-stage build`           |
| `chore`    | `chore(deps): update dependencies`               |
| `style`    | `style: normalize code formatting`               |

# **20. Documentação técnica**

- Manter README em inglês.
- Documentar instruções de instalação e execução.
- Documentar arquitetura utilizando C4 Model.
- Utilizar Mermaid para diagramas versionáveis.
- Utilizar Architecture Decision Records (ADRs).
- Documentar decisões arquiteturais e seus trade-offs.
- Documentar contratos entre módulos.
- Utilizar TSDoc para APIs públicas e algoritmos complexos.
- Documentar modelos matemáticos com referências bibliográficas.
- Documentar limitações conhecidas.
- Documentar a origem, região e data dos preços utilizados no Cost Estimator.
- Manter documentação próxima ao código correspondente.
- Atualizar documentação quando o comportamento mudar.
- Manter um glossário de termos de System Design.
- Documentar como adicionar novos componentes ao simulador.

# **21. Estrutura de diretórios recomendada**

Considerando o motor analítico, DES, Advisor, Cost Estimator, editor visual e modo educacional, sugiro um monorepo modular.

**scalelab/**

**apps/**

Aplicações

web/ — React e editor visual

**packages/**

Módulos independentes

domain/ — Entidades e regras de domínio

application/ — Casos de uso

simulation-core/ — Contratos e recursos compartilhados

analytical-engine/ — Motor analítico

des-engine/ — Simulação de eventos discretos

hybrid-engine/ — Orquestração híbrida

component-catalog/ — Componentes simuláveis

advisor/ — Diagnósticos e recomendações

cost-estimator/ — Estimativas financeiras

persistence/ — Adaptadores de armazenamento

ui/ — Design System

education/ — Desafios e avaliação

shared/ — Utilitários realmente compartilhados

**docs/**

Documentação técnica

architecture/

adr/

mathematical-models/

educational-content/

**tests/**

Testes transversais

e2e/

integration/

benchmarks/

fixtures/

**scripts/**

Scripts de desenvolvimento

**docker/**

Configurações auxiliares

Dockerfile

compose.yaml

package.json

tsconfig.json

eslint.config.js

.prettierrc

.editorconfig

.dockerignore

.gitignore

DEVELOPMENT_GUIDELINES.md

AGENTS.md

README.md

CHANGELOG.md

LICENSE

Essa estrutura representa a organização pretendida do projeto completo. Os diretórios e pacotes devem ser criados conforme suas funcionalidades forem implementadas, não antecipadamente.

# **22. Ferramentas de qualidade e desenvolvimento**

| Ferramenta            | Finalidade                           | Recomendação            |
| --------------------- | ------------------------------------ | ----------------------- |
| TypeScript Strict     | Segurança de tipos                   | Obrigatório             |
| ESLint                | Análise estática                     | Obrigatório             |
| Prettier              | Formatação                           | Obrigatório             |
| EditorConfig          | Consistência entre editores          | Obrigatório             |
| Vitest                | Testes unitários                     | Obrigatório             |
| React Testing Library | Testes de componentes                | Obrigatório             |
| Playwright            | Testes E2E                           | Obrigatório             |
| fast-check            | Testes de propriedades matemáticas   | Recomendado             |
| Zod                   | Validação de schemas                 | Recomendado             |
| Docker                | Ambiente reproduzível                | Obrigatório             |
| Docker Compose        | Orquestração local                   | Conforme necessidade    |
| Storybook             | Documentação visual                  | Recomendado             |
| Zustand               | Gerenciamento de estado              | Recomendado             |
| Dexie.js              | Persistência local                   | Recomendado             |
| Prisma ou Drizzle     | ORM relacional                       | Caso exista backend SQL |
| Mermaid               | Documentação arquitetural            | Recomendado             |
| Bun                   | Runtime e gerenciamento de pacotes   | Recomendado             |
| GitHub Actions        | CI/CD                                | Fora do escopo          |
| Husky                 | Git hooks                            | Fora do escopo          |
| GitLeaks              | Verificação automatizada de segredos | Fora do escopo          |
| lint-staged           | Verificações pre-commit              | Fora do escopo          |
| Commitlint            | Validação automática de commits      | Fora do escopo          |
| SonarQube             | Plataforma de análise de qualidade   | Fora do escopo          |
| Kubernetes            | Orquestração da aplicação            | Fora do escopo          |

# **23. Scripts obrigatórios**

As verificações devem estar disponíveis por comandos locais, sem depender de Git hooks ou pipelines.

| Comando                     | Responsabilidade                          |
| --------------------------- | ----------------------------------------- |
| `bun run dev`               | Ambiente de desenvolvimento               |
| `bun run build`             | Build da aplicação                        |
| `bun run preview`           | Visualizar build                          |
| `bun run lint`              | Análise estática                          |
| `bun run lint:fix`          | Correções automáticas                     |
| `bun run format`            | Formatação                                |
| `bun run format:check`      | Verificação de formatação                 |
| `bun run typecheck`         | Validação TypeScript                      |
| `bun run test`              | Testes unitários                          |
| `bun run test:watch`        | Testes durante desenvolvimento            |
| `bun run test:coverage`     | Cobertura de testes                       |
| `bun run test:integration`  | Testes de integração                      |
| `bun run test:e2e`          | Testes ponta a ponta                      |
| `bun run benchmark`         | Benchmarks do motor                       |
| `bun run check`             | Executar verificações locais de qualidade |
| `docker compose up --build` | Executar ambiente Docker                  |

# **24. Definition of Done**

Cada funcionalidade implementada deve atender aos critérios pertinentes antes de ser considerada concluída.

## **Checklist de qualidade**

0/18

Atende aos requisitos da funcionalidade.

Respeita as fronteiras arquiteturais.

Utiliza nomenclatura semântica em inglês.

Não introduz duplicação desnecessária.

Não introduz dependências circulares.

Possui tipagem adequada.

Possui tratamento de erros.

Possui testes para comportamentos relevantes.

Passa nas verificações de lint e TypeScript.

Passa nos testes existentes.

Não compromete a acessibilidade.

Não introduz problemas conhecidos de segurança.

Não introduz regressões relevantes de performance.

Possui documentação quando necessária.

Não adiciona dependências sem justificativa.

Não introduz código morto.

Pode ser executada no ambiente previsto.

Possui commit seguindo Conventional Commits.

Reiniciar checklist

# **25. Diretrizes para agentes de IA**

Como o projeto poderá ser desenvolvido com auxílio de agentes de programação, também estabeleceria regras específicas no `AGENTS.md`.

- Ler as diretrizes de desenvolvimento antes de implementar funcionalidades.
- Respeitar o roadmap sequencial.
- Não antecipar funcionalidades de commits futuros.
- Não alterar a arquitetura sem justificativa.
- Não adicionar dependências sem necessidade.
- Reutilizar componentes e serviços existentes.
- Não modificar arquivos não relacionados à tarefa.
- Não desabilitar regras do ESLint para contornar problemas.
- Não utilizar `any` para resolver erros de tipagem.
- Não remover testes para fazer uma implementação passar.
- Não inventar resultados de benchmarks.
- Não substituir funcionalidades reais por mocks sem informar.
- Não deixar placeholders em funcionalidades consideradas concluídas.
- Não criar GitHub Actions, Husky, GitLeaks ou infraestrutura de CI/CD.
- Executar as verificações locais pertinentes.
- Informar arquivos alterados, decisões tomadas e limitações conhecidas.
- Preservar a licença educacional personalizada do ScaleLab.
- Solicitar autorização antes de alterações arquiteturais significativas.

## **Referências conceituais**

Além dos dois livros mencionados, utilizaria estas obras como referências de engenharia para o projeto:

[10 Books Every Programmer Must Read](https://images.openai.com/static-rsc-4/3ZXzanN1JDoz-0I0WWBSOBYk7QVW-pTj6w6ZBqfzu9HxFYAUOuaB2Q1dRz_upAGsq8QFQHWmeEXkWtIwEdaOwbxLz4Ga8X85G3ZrG2m6FsZYw2fccptBDCwuNm1afMpBj_vihF3hIaqIPJhMSADpG_8hzUI3zxdOxnE4OtxNo-o?purpose=inline)

**Clean Code** — Robert C. Martin, 2008.

Legibilidade, nomenclatura, funções, responsabilidades e tratamento de erros.

[Mua Clean Architecture: A Craftsman's Guide to Software Structure and Design (Robert C. Martin Series) trên Amazon Mỹ chính hãng 2025 | Fado](https://images.openai.com/static-rsc-4/nHotQq2GvagizWlQshHY967-21_wMu5K9tMZ_KM05H6E_AjC_S2-CZWD3JO7K7Eu3RGobpHnl-vYrefafDlBVL8ZpxggJGZuD0wItIs4mHmqJ_vnigMkBTXjThtNFOGpYlB_Waz0qmy_KnYlWniptwgn_xzTFX3Vvx1XHCJNtKA?purpose=inline)

**Clean Architecture** — Robert C. Martin, 2017.

Fronteiras arquiteturais, inversão de dependências e independência de frameworks.

[A Philosophy of Software Design | bol](https://images.openai.com/static-rsc-4/rFuO1Kq2g_rjqXSuUPn0kq8LTjK4rQLARLavswJI7uq2qz3vLObYGKDeKBbREcsEXhdtaPFnQV21z9-fn4N4npGiqn0b3_bVcfhy7jQ9jehuxeFwgSR6ZzZQoHC6-12Lcnx2HDikW1BfC6xVEahXW7lrXHdmN__jnHLvGXVnwsI?purpose=inline)

**A Philosophy of Software Design** — John Ousterhout, 2021 (2ª edição).

Gerenciamento de complexidade e módulos profundos. Complementa e contrapõe algumas recomendações de Clean Code.

[Designing Data-Intensive Applications: The Big Ideas Behind Reliable, Scalable, and Maintainable Systems Second Hand Books - Snatch Books](https://images.openai.com/static-rsc-4/6T8CXy60nH90l13QA2zy8rG8-6yp1ZfwCEkWXFxIU1ndsp_nBJdqK8XWqnsfMcTY6IGcmbfRRXv0e-RJLjGu2ZT-EC9DNNcyYHOO1vZMOfgBbMTyf-dPUCKIp3wvhTkwGa-HdbtshAwIE0YKT3g53I9yA4ENJLTr5oNjiOtzUUo?purpose=inline)

**Designing Data-Intensive Applications** — Martin Kleppmann, 2017.

Sistemas distribuídos, replicação, consistência, particionamento e processamento de dados.

[Refactoring: Improving the Design of Existing Code (2nd Edition) (Addison-Wesley Signature Series (Fowler)): Fowler, Martin: 9780134757599: Amazon.com: Books](https://images.openai.com/static-rsc-4/5GOmkgJf_typ-PQ60cDL7Lq5RwXa8RbvY7A95NGYAbfWGuUQZ7zMb2iLAHnVYY5qXe_5zZ3IZA4H9BRdgMwR4xgYstL7qoipWD2cSNJ6cPz05EGrZwC7053ZvKVHanYsVhSEDsu932EbwtIzLFzCEJ66LrXYDZKqqiyVG3yI0ws?purpose=inline)

**Refactoring** — Martin Fowler, 2018 (2ª edição).

Evolução segura do código e identificação de code smells.

[the Pragmatic Programmer The Your journey to mastery 20th Anniversary Edition | eBay](https://images.openai.com/static-rsc-4/pOPJOvEMgbR9a4pzNrZjSQXoxAANneh09iF7-6I0_kcJCrc01ZuVxokAeOQnvRaRWkIN6Z2dzWIAwRsy1Cc32znA32aEIGmTDdlgY-gdlA_NcQpwmHNHaVfvoi5sFGdX8bkip113JA-Z20yVgzvyWLD7QIv6Mm0zwPXKVKM3C84?purpose=inline)

**The Pragmatic Programmer** — David Thomas e Andrew Hunt, 2019 (2ª edição).

Pragmatismo, manutenção, responsabilidade e qualidade de engenharia.

[Addison-Wesley Professional Computing Design Patterns: Elements of Reusable Object-Oriented Software, (Hardcover) - Walmart.com](https://images.openai.com/static-rsc-4/-XAG3e69qhp1l5JFrBlUgGKvjB4u_ZcdV6WdoUHQPmq0N5G9UUt-kcewYXqRBzMj_Ij5fIASiIxIucy60EUPQBraAowXe7EAklcHdmHWeNBuIxhXaYLlvBpZ4WvVQXHSD083bo7LrOaG4DGoMJqKkEVbzSTxTKrwH1c22SVEukI?purpose=inline)

**Design Patterns: Elements of Reusable Object-Oriented Software** — Gang of Four, 1994.

Os 23 padrões clássicos de projeto.

[Fundamentals of Software Architecture: A Modern Engineering Approach | Barnes & Noble®](https://images.openai.com/static-rsc-4/-hagrJ5TZUjum6-Du2IOp0lXMmLvuoLUsLb1gzEWrdCGDj8CiAgo7k7JkVcTNht-JF99JOQKm2xFYIcrs7cEo8QFJwWcJoCiM4Ie1PkG_HL7Ixa6J77WfKUTyRA3wH06R3kUjWus_54GjDcGAT3dABNMHEeRrSIsGqoqkw-rucA?purpose=inline)

**Fundamentals of Software Architecture** — Mark Richards e Neal Ford.

Estilos arquiteturais, características de qualidade e trade-offs.

Esta lista é uma síntese dos princípios dessas obras combinados com práticas modernas de desenvolvimento, não uma transcrição integral dos livros.

**A filosofia que adotaria para o ScaleLab é: qualidade de engenharia profissional sem burocracia corporativa.** O projeto deve demonstrar que você sabe projetar, implementar, testar e documentar sistemas complexos, mas também que sabe identificar quando uma ferramenta, abstração ou infraestrutura é desnecessária. Afinal, essa capacidade de avaliar trade-offs é justamente o que o ScaleLab pretende ensinar.
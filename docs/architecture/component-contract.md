# Contrato de componentes e guia de extensão

> Documento parcial. Os vínculos com os modelos de simulação (seção 6 do roadmap) e de custo (seção 9) ainda não existem e serão descritos quando forem implementados.

## Visão geral

Um **componente** é um tipo de nó que o usuário pode colocar no canvas, por exemplo `application-server` ou `sql-database`. Cada tipo é descrito por uma `NodeDefinition` (pacote `application`) e registrado em um `ComponentRegistry`. As definições do MVP ficam em `packages/component-catalog`.

O nó em si (`Node`, pacote `domain`) guarda só dados: `id`, `componentType`, `name`, `config`, e, opcionalmente, `hostId`, `resourceLimits` e `systemIds`. Quem dá significado ao `config` é a definição do tipo.

## A `NodeDefinition`

| Campo             | Finalidade                                                                                                                                                                                                  |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `type`            | Identificador único do tipo, em kebab-case (`ComponentTypeId`).                                                                                                                                             |
| `displayName`     | Nome exibido na paleta.                                                                                                                                                                                     |
| `description`     | Explicação curta, exibida na paleta e no inspetor.                                                                                                                                                          |
| `category`        | `traffic`, `compute`, `networking`, `storage`, `messaging` ou `infrastructure`.                                                                                                                             |
| `ports`           | Portas de entrada e saída, cada uma com `id`, `name`, `direction` e `kind`.                                                                                                                                 |
| `configSchema`    | Schema Zod que valida o `config` dos nós do tipo.                                                                                                                                                           |
| `defaultConfig`   | Configuração inicial. Precisa passar no próprio `configSchema`.                                                                                                                                             |
| `isSimulatable`   | `true` exatamente quando há um `simulationModel`. Componentes sem modelo aparecem marcados na paleta como "ainda não simulável"; os demais mostram quais motores os simulam.                                |
| `simulationModel` | Os modelos que simulam o componente: `analytical` e `discreteEvent` (nomes dos modelos como os motores os registram em `engine.modelVersions`) e `documentation` (documento em `docs/mathematical-models`). |

`defineNodeDefinition` valida a definição no momento em que ela é escrita: portas repetidas, um `defaultConfig` rejeitado pelo próprio schema ou `isSimulatable` sem `simulationModel` (ou o contrário) geram um `ValidationError` na inicialização, e não quando o usuário arrasta o componente.

### Categorias com significado especial

- `networking`: o nó é **transparente** nos caminhos das classes de requisição. O balanceador de carga não aparece como passo, e o caminho o atravessa.
- `infrastructure`: o nó pode ser **anfitrião** (`hostId`). O `physical-server` é o único do MVP.
- `traffic`: o nó é ponto de entrada. O primeiro passo de toda classe de requisição precisa ser alcançável a partir de um nó desta categoria.

### Portas

O `kind` de uma porta (`request`, `sql`, `cache` ou `message`) define o que flui por ela. Uma aresta só é válida se ligar uma porta de **saída** a uma de **entrada** do **mesmo** `kind`.

## Decisões de modelagem do schema v1

- **Host é um nó.** Um servidor físico é um nó `physical-server`. Seus pools de CPU, memória, disco e rede são o `config` dele (`hostResourcesSchema`). Os nós aninhados referenciam o servidor por `hostId`; não existe lista separada de hosts.
- **Hierarquias independentes.** `hostId` (física, usada pelo motor) e `systemIds` (lógica, usada pela visão C4) não se influenciam. Ver [ADR 0004](../adr/0004-independent-physical-and-logical-hierarchies.md).
- **Caminhos pertencem às classes de requisição.** Cada passo (`RequestStep`) declara `cpuTimeMs`, `diskIops`, `connectionHoldTimeMs` e, para consultas SQL, `queryType`. O banco só declara capacidade. Leitura e escrita são classes diferentes: não existe `readRatio`. Ver [ADR 0003](../adr/0003-request-classes-own-the-call-paths.md).
- **Coerência do caminho.** Cada passo, a partir do segundo, precisa ser alcançável por algum passo anterior, atravessando apenas nós transparentes. Isso permite cache-aside: o servidor de aplicação chama o cache e, se houver miss, chama o banco.
- **Capacidade nunca é implícita.** Todo recurso declara um limite. Quando o valor pode ser ilimitado, isso é dito explicitamente, como `ttlMs: null` no cache.
- **Conexões.** Cada aresta tem `connection` (protocolo, latência, timeout, retentativas limitadas, backoff, jitter e propagação de deadline). O protocolo inicial depende do tipo de porta. Ver [editor.md](./editor.md).
- **Intervenções.** O `Scenario` guarda um log de intervenções com tempo virtual. Há três ações: `fail-node`, `recover-node` e `scale-node-replicas`. Novas ações exigem uma migração do schema do arquivo.

## Como adicionar um componente

1. **Crie o arquivo da definição** em `packages/component-catalog/src/<nome-do-componente>.ts`, com:
   - o identificador do tipo (`componentTypeIdSchema.parse("meu-componente")`);
   - o `configSchema` em Zod, com unidades nos nomes dos campos (`...Ms`, `...Bytes`) e sem valores implicitamente infinitos;
   - as portas, escolhendo o `kind` correto;
   - `defaultConfig` e `defineNodeDefinition(...)`.
2. **Exporte** a definição em `packages/component-catalog/src/index.ts`.
3. **Escreva os testes** ao lado do arquivo: configuração padrão válida, valores inválidos rejeitados, direção e tipo das portas.
4. **Inclua o componente** na lista de `catalog-contracts.test.ts`, que verifica o contrato de todo o catálogo e a montagem de uma arquitetura completa.
5. **Respeite as fronteiras.** `component-catalog` só importa `application`. O vocabulário do domínio necessário (por exemplo `componentTypeIdSchema` e `portIdSchema`) é reexportado por `application`; se faltar algum símbolo, acrescente-o a esse bloco de reexportação, não uma dependência nova.
6. **Atualize a documentação** e, se o componente mudar o schema do arquivo de projeto, adicione a migração correspondente (`CURRENT_SCHEMA_VERSION` e `PROJECT_FILE_MIGRATIONS`).

**Regra do modelo de simulação.** Um componente só entra no catálogo como simulável se aponta para modelos reais dos dois motores. `tests/models/component-bindings.test.ts` confere que cada nome citado existe em `modelVersions` do motor analítico e do DES, o que `component-catalog` não consegue ver sozinho (ele não importa os motores). Os oito componentes do MVP estão ligados assim:

| Componente           | Modelos analíticos      | Modelos do DES                             |
| -------------------- | ----------------------- | ------------------------------------------ |
| `traffic-generator`  | `flow`                  | `arrivals`                                 |
| `physical-server`    | `hostContention`        | `hostProcessorSharing`                     |
| `load-balancer`      | `loadBalancing`         | `loadBalancing`                            |
| `application-server` | `queueing`, `flow`      | `requestLifecycle`, `serviceTime`          |
| `cache`              | `cache`                 | `cacheHitRatio`                            |
| `sql-database`       | `database`, `queueing`  | `database`                                 |
| `message-queue`      | `asyncPath`             | `asynchronousMessages`                     |
| `worker`             | `asyncPath`, `queueing` | `asynchronousMessages`, `requestLifecycle` |

O `costModel` liga o componente aos modelos de custo, a documentação contextual aparece no inspetor, e o passo a passo completo de extensão (inclusive o que muda na interface, no custo e nos testes) está em [contributing.md](../contributing.md).

## Validações disponíveis

| Função                      | Verifica                                                                                                                                 |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `validateArchitectureGraph` | IDs únicos, tipos conhecidos, `config` válido, arestas com nós e portas existentes, direção e tipo das portas, hosts, sistemas e ciclos. |
| `validateRequestClassPaths` | Nós existentes, entrada alcançável a partir de um gerador de tráfego e cada passo conectado a algum passo anterior.                      |
| `parseProjectFile`          | Valida dados não confiáveis (JSON importado) contra o schema versionado.                                                                 |
| `migrateProjectFile`        | Atualiza arquivos de versões anteriores antes da validação.                                                                              |

As funções de validação do grafo não lançam exceções: devolvem todos os problemas encontrados, para que a interface os liste de uma vez.

## Configuração do balanceador de carga

O `load-balancer` tem `strategy` (`round-robin`, `least-connections` ou `weighted`) e as configurações do **health check**: `healthCheckEnabled` (padrão `false`), `healthCheckDetectionMs` e `healthCheckRecoveryMs` (padrão 3000 ms, sem efeito enquanto estiver desligado). Os **pesos** das réplicas não ficam no balanceador, e sim na **conexão** que sai dele para o destino (`replicaWeights`, lista por réplica; vazia = pesos iguais), porque pertencem à relação entre os dois. O inspetor mostra os pesos só nas conexões que saem de um balanceador. Se uma réplica está saudável é estado de execução do DES e não faz parte do projeto nem do contrato de entrada. Arquivos de versões anteriores são migrados para a versão 3 com esses padrões escritos explicitamente.

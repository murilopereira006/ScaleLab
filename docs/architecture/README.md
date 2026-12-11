# Arquitetura

Diagramas no modelo C4 (níveis 1 e 2), em Mermaid. Os níveis de componente e de código ficam fora da v1.

> Os diagramas descrevem a arquitetura **planejada**. Os contêineres são criados conforme as seções do roadmap (`docs/PLANNING.md`) avançam.

## Nível 1: contexto do sistema

```mermaid
flowchart TB
  learner(["Estudante ou engenheiro<br/>[Pessoa]<br/>Projeta e simula arquiteturas"])
  scalelab["ScaleLab<br/>[Sistema de software]<br/>Laboratório local-first de system design"]
  browser["Navegador web<br/>[Sistema externo]<br/>Executa a aplicação e armazena dados locais"]
  files[("Arquivos de projeto JSON<br/>[Sistema externo]<br/>Importação, exportação e compartilhamento")]

  learner -->|"Constrói e simula arquiteturas"| scalelab
  scalelab -->|"Executa e persiste dados em"| browser
  scalelab <-->|"Exporta e importa projetos"| files
```

O ScaleLab não possui backend. Não há chamadas de rede para serviços próprios (ver [ADR 0001](../adr/0001-local-first-without-backend.md)).

## Nível 2: contêineres

```mermaid
flowchart TB
  learner(["Estudante ou engenheiro"])

  subgraph browser["Navegador web"]
    web["Aplicação web<br/>[React + TypeScript]<br/>Editor visual, painéis e visualização"]
    worker["Simulation Worker<br/>[Web Worker]<br/>Motores analítico, DES e híbrido"]
    storage[("IndexedDB<br/>[Dexie]<br/>Projetos e cenários locais")]
  end

  files[("Arquivo de projeto JSON<br/>Versionado e validado")]

  learner -->|"Usa"| web
  web -->|"Envia cenário e intervenções;<br/>recebe métricas agregadas"| worker
  web -->|"Lê e grava projetos"| storage
  web <-->|"Exporta e importa"| files
```

| Contêiner         | Responsabilidade                                                         | Seção do roadmap |
| ----------------- | ------------------------------------------------------------------------ | ---------------- |
| Aplicação web     | Editor, estado da interface, dashboard e modo educacional                | 1, 3, 8 e 10     |
| Simulation Worker | Executa simulações fora da main thread, com cancelamento e orçamentos    | 4, 5, 7 e 11     |
| IndexedDB         | Persistência local de projetos, com autosave e recuperação               | 3                |
| Arquivo JSON      | Formato de exportação versionado, com pipeline de migração               | 2 e 3            |

## Organização interna

A organização em pacotes, as dependências permitidas entre eles e as regras impostas pelo ESLint estão descritas em `docs/PLANNING.md` (seção 2) e em [ADR 0006](../adr/0006-tooling-and-build-decisions.md).

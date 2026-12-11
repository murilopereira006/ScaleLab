# 0001. Aplicação local-first, sem backend

- **Status:** Accepted
- **Data:** 2026-12-10
- **Seções do roadmap afetadas:** todas (em especial 3 e 11)

## Contexto

O ScaleLab é um projeto de estudo e portfólio. O roteiro original previa um backend (Fastify, Postgres, Prisma, BullMQ e autenticação) para compartilhar projetos. Isso adicionaria infraestrutura, superfície de segurança e manutenção sem contribuir para o objetivo central: o motor de simulação.

## Decisão

A aplicação roda inteiramente no navegador. Projetos são persistidos localmente com IndexedDB (via Dexie) e exportados e importados como arquivos JSON versionados. Compartilhar um projeto significa enviar o arquivo.

## Alternativas consideradas

| Alternativa                        | Vantagens                                 | Desvantagens                                            |
| ---------------------------------- | ----------------------------------------- | ------------------------------------------------------- |
| Backend com banco SQL              | Compartilhamento e contas de usuário      | Infraestrutura, autenticação e segurança fora do foco   |
| Local-first com exportação em JSON | Simples, privado, sem custo de hospedagem | Sem colaboração em tempo real nem links compartilháveis |

## Consequências

- **Positivas:** menos código a manter, nenhuma conta ou segredo no servidor e execução offline.
- **Negativas e riscos:** o JSON importado é entrada não confiável e precisa de validação, limites de tamanho e migração de versões.
- **Limitações conhecidas:** introduzir um backend no futuro exigirá uma nova decisão arquitetural e uma ADR que substitua esta.

## Referências

- `DEVELOPMENT_GUIDELINES.md`, seções 10 e 15.

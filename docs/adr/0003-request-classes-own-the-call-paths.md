# 0003. Classes de requisição são donas dos caminhos

- **Status:** Accepted
- **Data:** 2026-12-10
- **Seções do roadmap afetadas:** 2, 3, 4 e 5

## Contexto

É preciso definir quem decide o caminho que uma requisição percorre pela arquitetura. Se cada nó decidir o próprio roteamento, o resultado depende de configuração espalhada e é difícil de analisar e comparar.

## Decisão

Cada `RequestClass` declara um caminho linear de passos. Cada passo referencia um nó e declara suas demandas (CPU em ms, IOPS, tempo de retenção de conexão e custo por tipo de query). Os nós apenas consomem recursos. O balanceador de carga é transparente no caminho, e o cache pode encerrar o caminho em caso de hit. Leitura e escrita pertencem à classe de requisição, não ao banco.

## Alternativas consideradas

| Alternativa                     | Vantagens                                | Desvantagens                                            |
| ------------------------------- | ---------------------------------------- | ------------------------------------------------------- |
| Roteamento decidido por cada nó | Próximo do comportamento real de proxies | Difícil de validar e de propagar demanda analiticamente |
| Caminho linear por classe       | Simples de validar, simular e comparar   | Não representa ramificações condicionais no MVP         |

## Consequências

- **Positivas:** validação do caminho contra o grafo e propagação analítica de demanda diretamente por classe.
- **Negativas e riscos:** fluxos com ramificações e fan-out ficam fora do MVP.
- **Limitações conhecidas:** o schema v1 precisa nascer com essa estrutura; mudanças posteriores exigem migração versionada.

## Referências

- `docs/PLANNING.md`, seções 1.1 e 3 (seção 2).

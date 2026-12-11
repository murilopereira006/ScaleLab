# 0005. Streams de números aleatórios independentes por fonte

- **Status:** Accepted
- **Data:** 2026-12-10
- **Seções do roadmap afetadas:** 4, 5 e 7

## Contexto

Comparar duas arquiteturas sob a mesma carga só é válido se as chegadas forem idênticas nas duas execuções. Com um único gerador compartilhado, alterar o grafo muda a ordem de consumo dos números e, com ela, a sequência de chegadas.

## Decisão

Cada fonte de aleatoriedade (chegadas, cada nó e cada classe) usa uma stream independente, derivada de `seed` e de um nome estável. O PRNG é implementado no próprio projeto, sem dependência externa. Uma execução é definida por `seed` e pelo log de intervenções com timestamps virtuais.

## Alternativas consideradas

| Alternativa                     | Vantagens                                 | Desvantagens                                       |
| ------------------------------- | ----------------------------------------- | -------------------------------------------------- |
| Um gerador global               | Simples                                   | Qualquer mudança no grafo altera todas as chegadas |
| Streams independentes por fonte | Common random numbers e reprodutibilidade | Exige nomes estáveis e derivação cuidadosa da seed |

## Consequências

- **Positivas:** comparações antes/depois controladas e testes determinísticos.
- **Negativas e riscos:** a derivação da stream precisa evitar correlação entre fontes, e isso deve ser coberto por testes estatísticos.
- **Limitações conhecidas:** renomear uma fonte altera sua sequência, portanto os nomes fazem parte do contrato do modelo.

## Referências

- `DEVELOPMENT_GUIDELINES.md`, seção 13.

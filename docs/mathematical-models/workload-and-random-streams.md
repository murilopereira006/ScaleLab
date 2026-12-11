# Perfis de carga e streams aleatórios

Versão: **1**. Código: `packages/simulation-core/src/workload` e `.../random`.

## Perfis de carga

Um perfil é uma função `λ(t)` de taxa de chegada (requisições por segundo) sobre `[0, D)`, decomposta em segmentos em que a taxa é constante ou varia linearmente:

| Perfil     | `λ(t)`                                                                  |
| ---------- | ----------------------------------------------------------------------- |
| `constant` | `r`                                                                     |
| `ramp`     | de `r_início` a `r_fim`, linear em `D`                                  |
| `spike`    | `r_base`, exceto em `[início, início + duração)`, onde vale `r_pico`    |
| `burst`    | a cada período `P`, `r_rajada` nos primeiros `d` ms e `r_base` no resto |

- **Pico:** o maior valor nos extremos dos segmentos. É a taxa que o motor analítico usa.
- **Total esperado:** `Σ média do segmento × duração`. Calculado exatamente por segmento.
- **Taxa média:** total esperado sobre `D`.

## Chegadas

- **Poisson** (processo não homogêneo, por _thinning_): sorteiam-se intervalos exponenciais à taxa de pico `λ_max`; cada chegada é mantida com probabilidade `λ(t)/λ_max`.
- **Determinístico:** a `k`-ésima chegada ocorre quando o número esperado de requisições acumuladas atinge `k`. Dentro de um segmento linear, o instante é a raiz positiva de `r₀ t + s t²/2 = k'`.
- Um orçamento (`maxArrivals`, 10 milhões por padrão) interrompe cronogramas grandes demais com um `ExecutionError`.

## Streams aleatórios

Cada fonte de aleatoriedade (chegadas, cada nó, cada classe) usa um **stream independente**, derivado só de `seed` e de um nome estável. O gerador é o **xoshiro128\*\***; o estado é expandido a partir de `seed` e do hash FNV-1a do nome por SplitMix32. Por isso, mudar a arquitetura não altera os números que as outras fontes sorteiam (números aleatórios comuns), e comparar duas arquiteturas com a mesma semente é uma comparação controlada.

Os testes verificam determinismo, independência da ordem de criação dos streams, uniformidade (qui-quadrado), momentos, correlação nula entre streams e as médias e variâncias da distribuição exponencial e da normal. As contagens de chegadas de Poisson são comparadas com a média esperada (erro padrão) e com a variância (igual à média).

## Limitações

- O gerador é adequado a simulação, não a criptografia.
- Renomear uma fonte altera a sequência dela: os nomes fazem parte do contrato do modelo.

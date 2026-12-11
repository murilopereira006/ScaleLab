# Taxa de acerto do cache (aproximação de Che)

Versão do modelo: **1**. Código: `packages/simulation-core/src/cache`. Substitui uma taxa de acerto digitada pelo usuário por um valor **derivado** da popularidade das chaves, do tamanho do item, da memória e do TTL.

## Modelo

As requisições pedem chaves independentemente, com **popularidade de Zipf**: a chave de posto `i` (de `N`) é pedida com probabilidade `p_i = i^(−α) / Σ_j j^(−α)`. Com `α = 0` todas são igualmente populares.

Um cache **LRU** com capacidade `B` itens (memória dividida pelo tamanho do item) recebe `λ` consultas por segundo. A aproximação de Che diz que um item é expulso depois de um **tempo característico** `t_c` sem ser pedido, onde `t_c` é a solução de

`Σ_i ( 1 − exp(−λ · p_i · t_c) ) = B`

(ocupação esperada igual à capacidade). A probabilidade de a chave `i` estar no cache é `1 − exp(−λ p_i t_c)` e a taxa de acerto é

`h = Σ_i p_i · ( 1 − exp(−λ p_i · τ) )`, com `τ = min(t_c, TTL)`.

O TTL é tratado como tempo de ociosidade: o relógio de um item é reiniciado quando ele é pedido. Se todas as chaves cabem (`B ≥ N`) e nada expira, `τ = ∞` e `h = 1`. Sem memória (`B < 1`) ou sem tráfego, `h = 0`.

## Aquecimento

Em um cache frio nada é expulso até ele encher, então o tempo de residência de um item é o tempo desde a partida: a mesma fórmula vale com `τ(t) = min(t, τ)`. O modelo devolve a taxa de acerto `h(t)` e o tempo que um cache frio leva para chegar a 95% da taxa de acerto de regime.

## Cálculo

- `t_c` é encontrado por bisseção (a ocupação cresce de 0 a `N` com `t`).
- Até 4000 chaves, cada chave é uma classe de popularidade. Acima disso, as 4000 mais populares são mantidas e a cauda é agrupada em 1500 faixas geométricas, cada uma com a probabilidade média da faixa (regra do ponto médio sobre a integral de `x^(−α)`). Um milhão de chaves custa cerca de 5500 classes. Os testes comparam a versão agrupada com a exata (diferença menor que 0,002).
- Dentro do motor analítico, a taxa de acerto de cada cache é resolvida junto com o fluxo por iteração de ponto fixo (caches em sequência dependem uns dos outros). Cada rodada recalcula a taxa que chega a cada cache e a taxa de acerto correspondente, até a mudança ficar abaixo de 1e-10.

## Validação

Os testes comparam a previsão com a simulação direta de um cache LRU alimentado por um gerador Zipf com sementes fixas: três configurações `(N, α, capacidade)` concordam com a taxa medida dentro de 0,02, e o caso com TTL ocioso também. Com popularidade uniforme, a taxa de acerto é exatamente `B/N`, o resultado exato do LRU.

## Hipóteses

- Modelo de referência independente (IRM): as requisições não têm correlação temporal.
- Política LRU. Outras políticas de remoção não são modeladas.
- Popularidade estacionária.

## Limitações

- A aproximação de Che é precisa para caches grandes; para caches muito pequenos (poucas dezenas de itens) o erro cresce.
- Cargas reais têm localidade temporal que o IRM não captura, o que costuma tornar a taxa real maior.
- O TTL é de ociosidade (reiniciado a cada acesso). Um TTL fixo desde a inserção expira itens mais cedo e daria taxas menores.
- A invalidação por escrita não é modelada.

## Referências

- H. Che, Y. Tung, Z. Wang, "Hierarchical Web Caching Systems: Modeling, Design and Experimental Results", _IEEE JSAC_ 20(7), 2002.
- C. Fricker, P. Robert, J. Roberts, "A Versatile and Accurate Approximation for LRU Cache Performance", _ITC 24_, 2012.
- N. C. Fofack, P. Nain, G. Neglia, D. Towsley, "Analysis of TTL-based Cache Networks", _ValueTools_, 2012.

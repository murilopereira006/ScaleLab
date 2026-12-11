# 0010. Processor sharing do host por tempo virtual

- **Status:** Accepted
- **Data:** 2026-12-11
- **Seções do roadmap afetadas:** 5 (commits 093 e 095)
- **Autorização:** decisão de projeto interna ao `des-engine`: não altera fronteiras entre pacotes nem contratos. Registrada porque o plano a classifica como o modelo de maior risco da seção 5.

## Contexto

Componentes aninhados num servidor físico (`hostId`) competem pela CPU, pelo disco e pela rede dele. O motor analítico trata isso como _processor sharing_ (PS) em regime estável: se a demanda `D` passa da capacidade `C`, todos recebem `1/s` do que pedem, com `s = D/C`. O motor de eventos discretos precisa reproduzir o mesmo efeito **evento a evento**, e a conclusão de cada trabalho em CPU depende de quantos outros estão rodando no host naquele instante. Se um trabalho começa ou termina, a velocidade de todos os outros muda, e os eventos de conclusão já agendados deixam de estar certos.

Além disso, cada componente tem a sua própria estação de CPU (servidores FIFO, ver o modelo de requisição). A contenção do host precisa conviver com ela, sem trocá-la: um componente com 2 núcleos nunca executa mais de 2 trabalhos ao mesmo tempo, esteja o host contendido ou não.

## Decisão

1. **Composição.** A estação do componente decide **quem roda**; o PS do host decide **a que velocidade**. Um trabalho em execução num componente aninhado avança a `velocidade_do_componente × f`, em que `f = min(1, C_host / N)` e `N` é o número de trabalhos em execução, somados todos os componentes do host. Componentes fora de qualquer host mantêm conclusão com evento agendado direto.
2. **Tempo virtual.** Cada host mantém um relógio virtual `V(t) = ∫ f(τ) dτ`. Um trabalho com trabalho restante `w` (em ms de um núcleo na velocidade do componente) termina quando `V` avança `w`, ou seja, tem um **instante virtual de término fixo**, `V_início + w`, que não muda quando `f` muda. O host guarda os trabalhos num heap por instante virtual de término e mantém **um único evento de conclusão pendente**, o do próximo a terminar. Quando `N` muda, o host atualiza `V`, cancela esse evento e agenda outro. O custo por mudança é `O(log N)`, e não `O(N)`.
3. **Desempate.** Trabalhos com o mesmo instante virtual terminam na ordem em que começaram. Os instantes são comparados com uma tolerância relativa de `1e-9`, para que o erro de ponto flutuante do relógio virtual não reordene trabalhos.
4. **Cancelamento.** Cancelar um trabalho (timeout com propagação de deadline, falha de nó) o remove do heap por exclusão preguiçosa e recalcula `f`.
5. **Escopo no commit 093.** CPU do host com PS por tempo virtual, mais a checagem de memória: memória é uma alocação e não uma taxa, então um host com memória sobrecomprometida é só **sinalizado** no resultado, como no motor analítico. O **disco** do host usa o mesmo mecanismo (pool PS com capacidade em IOPS e trabalho em operações), mas só passa a ter carga quando os passos declaram IOPS, no commit 095 (banco de dados). A rede só tem demanda dos caches, e o modelo não declara tamanho de mensagem; segue sem contenção (limitação já documentada no motor analítico).

## Alternativas consideradas

| Alternativa                                                          | Vantagens                                 | Desvantagens                                                                                    |
| -------------------------------------------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Reagendar o evento de conclusão de **cada** trabalho a cada mudança  | Conceitualmente direto                    | `O(N)` por início ou fim de trabalho: com milhares de trabalhos, a simulação fica quadrática    |
| Fatiar o tempo em quanta fixos (round robin)                         | Simples, sem reagendamento                | Resultado depende do tamanho do quantum, custo proporcional ao tempo simulado e não aos eventos |
| Multiplicar o tempo de serviço pelo slowdown médio do regime estável | Barato, igual ao motor analítico          | Não é DES: esconde a dinâmica de rajadas, e a comparação entre os motores deixaria de ser teste |
| **Tempo virtual com um evento pendente por host**                    | `O(log N)`, exato para PS, determinístico | Mais difícil de depurar; o relógio virtual exige cuidado com ponto flutuante (item 3)           |

## Consequências

- **Positivas:** a contenção do host é exata para PS e cresce com o número de eventos, não com o quadrado dele; o mesmo mecanismo serve ao disco (commit 095); a estação do componente continua valendo.
- **Negativas e riscos:** o relógio virtual acumula erro de ponto flutuante em execuções longas; mitigado pela tolerância relativa e por testes de propriedade (conservação do trabalho: a soma do trabalho concluído é igual à soma do trabalho pedido).
- **Limitações conhecidas:** PS é uma aproximação do escalonador de um sistema operacional (sem prioridades, custo de troca de contexto nem afinidade); todos os trabalhos em execução no host pesam igual; a memória não gera desaceleração, só um aviso; a rede não tem contenção.

## Referências

- [Modelos matemáticos do motor analítico](../mathematical-models/analytical-engine.md), seção 4 (contenção do host).
- L. Kleinrock, _Queueing Systems, Volume 2: Computer Applications_, Wiley, 1976 (processor sharing).
- [ADR 0005](./0005-independent-random-streams-per-source.md): fluxos aleatórios independentes por fonte.

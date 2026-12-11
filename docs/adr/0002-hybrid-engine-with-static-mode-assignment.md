# 0002. Motor híbrido com atribuição estática de modo

- **Status:** Accepted
- **Data:** 2026-12-10
- **Seções do roadmap afetadas:** 4, 5 e 7

## Contexto

O objetivo é simular cargas de até um milhão de requisições por segundo no navegador. Um DES puro cria um evento por requisição e não escala para esse volume. Um modelo analítico puro escala, mas não representa filas, timeouts e falhas com fidelidade.

## Decisão

O motor híbrido escolhe o modo de cada nó antes da execução: nós com utilização estimada igual ou superior a cerca de 70% no pico do perfil de carga, mais seus vizinhos diretos, rodam em DES. Os demais usam o modelo de fluido. O motor analítico continua existindo depois do DES, como prévia ao vivo no editor e como oráculo para validar o DES.

Não há troca de modo durante a execução, exceto nos pontos discretos de intervenção, quando o analítico reavalia a atribuição.

## Alternativas consideradas

| Alternativa                    | Vantagens                          | Desvantagens                                             |
| ------------------------------ | ---------------------------------- | -------------------------------------------------------- |
| DES puro                       | Fidelidade máxima e modelo simples | Custo proporcional ao número de requisições              |
| Fluido puro                    | Escala independentemente da carga  | Não representa filas, timeouts nem rejeição              |
| Troca dinâmica de modo         | Adapta-se ao estado da execução    | Acoplamento complexo e difícil de reproduzir             |
| Atribuição estática com replan | Previsível, reprodutível e barata  | Depende da qualidade da estimativa inicial de utilização |

## Consequências

- **Positivas:** execuções reprodutíveis e custo controlado.
- **Negativas e riscos:** o acoplamento fluido↔DES nas fronteiras pode produzir números convincentes e errados. Uma ADR própria precisa ser escrita antes do primeiro commit da seção 7, e o erro contra o DES puro deve ser medido e documentado.
- **Limitações conhecidas:** o limiar de 70% é uma heurística inicial sujeita a calibração.

## Referências

- `docs/PLANNING.md`, seções 1.1 e 3 (seção 7).

# Glossário de System Design

Termos usados no ScaleLab. O glossário cresce junto com o projeto.

| Termo                 | Definição                                                                                                            |
| --------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Analytical engine     | Motor que estima desempenho com fórmulas fechadas (teoria das filas), sem simular eventos individuais.               |
| Arrival rate (λ)      | Taxa média de chegada de requisições, em requisições por segundo.                                                    |
| Backpressure          | Sinal de que um consumidor está saturado, levando o produtor a reduzir ou rejeitar o envio.                          |
| Bounded queue         | Fila com capacidade máxima. Quando cheia, novas requisições são rejeitadas (load shedding).                          |
| Bottleneck            | Recurso que limita a vazão do sistema, por exemplo CPU, conexões ou IOPS.                                            |
| C4 model              | Modelo de documentação arquitetural em quatro níveis: contexto, contêineres, componentes e código.                   |
| Common random numbers | Técnica que reutiliza as mesmas sequências aleatórias em execuções comparadas para reduzir a variância da diferença. |
| Concurrency slot      | Vaga de execução simultânea. Um chamador síncrono mantém o slot enquanto aguarda a dependência.                      |
| DES                   | _Discrete-event simulation_: simulação baseada em eventos ordenados por um relógio virtual.                          |
| Fluid model           | Aproximação que trata o tráfego como fluxo contínuo, em vez de requisições individuais.                              |
| Host                  | Servidor físico (ou virtual) cujos recursos de CPU, RAM, disco e rede são compartilhados pelos nós nele aninhados.   |
| Hybrid engine         | Motor que combina modelo de fluido e DES, escolhendo o modo por nó antes da execução.                                |
| Intervention          | Ação do usuário durante uma simulação, registrada com timestamp virtual para reprodução.                             |
| Little's law          | Relação L = λ × W entre o número médio de itens no sistema, a taxa de chegada e o tempo médio de permanência.        |
| Load balancer         | Componente que distribui requisições entre réplicas. No ScaleLab é transparente no caminho da requisição.            |
| Orphan work           | Trabalho a jusante que continua após o cliente desistir por timeout.                                                 |
| Processor sharing     | Disciplina em que a capacidade de um recurso é dividida igualmente entre os trabalhos ativos.                        |
| Request class         | Descrição de um tipo de requisição, com seu caminho linear de passos e suas demandas por recurso.                    |
| Retry storm           | Amplificação de carga causada por retentativas simultâneas durante uma degradação.                                   |
| Seed                  | Valor inicial que torna uma simulação estocástica reprodutível.                                                      |
| Service time          | Tempo que um recurso gasta atendendo uma requisição, sem contar a espera em fila.                                    |
| SLO                   | _Service-level objective_: meta mensurável de qualidade, como p95 de latência ou taxa de erros.                      |
| Utilization (ρ)       | Fração da capacidade de um recurso que está em uso. Valores próximos de 1 indicam saturação.                         |
| Virtual time          | Tempo da simulação, independente do tempo real de execução.                                                          |
| Warm-up               | Período inicial da simulação, descartado das métricas por não representar o regime estável.                          |

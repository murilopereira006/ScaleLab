# 0020. Segurança, limites de execução, acessibilidade, desempenho do frontend e distribuição

- **Status:** Accepted
- **Data:** 2026-12-12
- **Seções do roadmap afetadas:** 11 (commits 179–190) e commits adicionais fora da numeração

## Contexto

A Seção 11 endurece o ScaleLab antes da v1.0: entrada não confiável, custo de uma simulação, acessibilidade, desempenho, distribuição. O Murilo aprovou as decisões da Seção 10, em particular a **aba Aprender** e a opção aditiva **`everyRequest`** do _worker_ de execução (commit 174), e pediu que a justificativa arquitetural ficasse registrada. Esta ADR a registra (item 1) e as decisões da Seção 11.

## Decisão

1. **Por que a aba Aprender e a opção `everyRequest`.** Um desafio é julgado por p95, e o percentil de uma arquitetura só existe quando cada requisição é simulada do começo ao fim: com parte do caminho fluida, o motor híbrido só tem médias, e o p95 de uma parte nunca é apresentado como o da arquitetura ([ADR 0018](./0018-fidelity-and-portability-adjustments.md)). Sem a opção, a execução padrão (híbrida) deixaria o veredito de todo desafio em "desconhecido"; julgar com outra coisa seria apresentar uma estimativa como medida. A opção é **aditiva**: o protocolo do _worker_ ganha um campo opcional, os motores não mudam (o limiar de ocupação do híbrido, `busyThreshold`, já existia e vale 0 aqui), e as demais execuções continuam como eram. A aba Aprender existe porque os modelos e os desafios precisam de um lugar onde começar, ler o enunciado, conferir e ver o resultado; está em `apps/web` e depende só do pacote `education` (que depende só de `application`), sem mudar as fronteiras.
2. **Importação endurecida** (`security: harden untrusted project imports`). A forma do JSON é conferida antes de qualquer leitura (`checkUntrustedJson`): profundidade, número de valores, tamanho dos textos, números não finitos e as chaves `__proto__`, `constructor` e `prototype`, sem recursão. Testes de propriedades (fast-check) exigem que a importação só falhe com `ValidationError`. Não há renderizador de Markdown; uma regra do ESLint proíbe montar marcação a partir de texto.
3. **Orçamento de uma execução** (`security: enforce simulation resource budgets`). `assessRunBudget` estima requisições e eventos antes de uma execução com todas as requisições (aviso a partir de 100 mil requisições ou 1 M de eventos; recusa a partir de 2 M de requisições, 15 M de eventos ou 1 h de duração) e o motor recebe o dobro como teto. Uma execução recusada ou interrompida por um limite **não tem resultado**, não vira execução fluida e não aprova desafio nem objetivo. O determinismo das execuções concluídas não muda (testado).
4. **CSP e auditoria de dependências** (`security: add content security policy and dependency audit script`). Uma só política (`apps/web/src/security/content-security-policy.ts`) vira a `<meta>` do build e o cabeçalho do servidor do contêiner. O PixiJS passa a usar `pixi.js/unsafe-eval` (a versão sem `eval`). `bun run audit` usa `bun audit`; resultado de 2026-12-12: nenhuma vulnerabilidade conhecida.
5. **Acessibilidade** (`test: add accessibility validation`, `feat(web): add keyboard shortcuts`, `feat(web): support reduced motion preferences`). WCAG 2.2 AA como referência, conferida com axe (nova dependência de desenvolvimento, `@axe-core/playwright` 4.14.1) em todas as abas, nos dois temas, em português e em tela de celular e de tablet. Alternativa ao arrastar: **Conectar e posicionar** no inspetor (as mesmas regras do canvas). Atalhos documentados (`?`). Movimento: Sistema, Reduzido ou Completo, com a escolha do usuário acima da do sistema. A barra de abas do painel é fixa e rola na horizontal.
6. **Desempenho do frontend** (`perf(web): optimize large architecture rendering`). Os painéis carregam na primeira abertura da aba, o IndexedDB carrega depois do primeiro desenho, e o canvas conserva a identidade dos elementos que não mudaram e só desenha os que estão à vista a partir de 100 componentes. Medido antes e depois (ver [benchmarks/web.md](../benchmarks/web.md)): chunk principal 1.049 → 837 kB (322 → 262 kB comprimido), tempo até o editor útil −17% com CPU 4× mais lenta e rede lenta, e em 500 componentes o pan de 53 para 57 quadros por segundo e o bloqueio por tarefas longas de 1,6 s para 0,8 s. Nada foi removido: o ECharts e o PixiJS continuam, só carregam depois.
7. **Componentes adicionados ao vivo** (`fix(web): place and mark the components added during a run`). O diagrama da aba Simulação calcula onde desenhar um cache adicionado (ao lado da conexão, perto de quem o chama, fora de outros servidores e sem sobrepor), com contorno tracejado e nota "adicionado durante a execução"; o cálculo vem do layout do projeto e da ordem das intervenções (mesmo lugar no _replay_) e o projeto não é alterado.
8. **Transparência** (`feat(web): show the mathematics reference and the evidence of each recommendation`). A aba Referência traz os quatro tipos de valor (medido, estimado, aproximado, indisponível) e, por modelo, fórmulas, hipóteses e limites; as evidências do consultor dizem o componente de cada valor e que são estimativas do modelo analítico.
9. **Integridade dos desafios** (`test: add regression simulation fixtures`). Os resultados dos motores em modelos e desafios são guardados por versão de motor (`tests/models/fixtures/regression`), e a calibração de cada desafio (versões dos motores, versão e preços do catálogo, critérios, números do início) é um arquivo gravado que um teste confere. As versões do DES (1.1.0) e do híbrido (0.2.0) subiram, porque os ajustes anteriores à Seção 10 mudaram resultados sem mudar a versão.
10. **Distribuição** (`build(docker): add multi-stage build and compose`). Dockerfile em dois estágios (Bun para construir, nginx sem privilégios para servir; 57 MB; usuário não root; sistema de arquivos somente leitura; todas as capacidades retiradas), `compose.yaml` com a porta só em `127.0.0.1`. Nada é publicado em registro algum. Os 48 testes E2E passam contra o contêiner.
11. **Encerramento de simulações** (`fix(web): end the worker of a simulation that is over or does not answer a stop`). O _worker_ de uma execução termina quando ela termina, e Parar termina o _worker_ se ele não responder em 1,5 s; a aba Aprender cancela a conferência ao ser fechada.
12. **Desempenho do motor analítico** (`perf(analytical-engine): look up the replica shares of a node instead of searching for them`). O _benchmark_ refeito mostrou 680 ms numa cadeia de 500 servidores (contra 71 ms no registro): vinha do commit que modelou o balanceamento (a busca do balanceador de cada nó percorria todos os passos); agora são 49 ms, com os mesmos resultados.

## Alternativas consideradas

| Alternativa                                         | Vantagens                  | Desvantagens                                           |
| --------------------------------------------------- | -------------------------- | ------------------------------------------------------ |
| Julgar desafios com a execução híbrida padrão       | Mais rápida                | Sem percentis: nenhum veredito                         |
| **Julgar simulando toda requisição, com orçamento** | Percentis medidos          | Mais lenta; precisa de aviso e de limites              |
| Cair para o modo fluido quando a execução é grande  | Sempre responde            | Apresentaria uma estimativa como medida                |
| **Recusar ou marcar como incompleto**               | Honesto                    | O usuário precisa encurtar a carga                     |
| CSP só por cabeçalho                                | Inclui `frame-ancestors`   | Não vale sem um servidor que o envie                   |
| **CSP na página e no cabeçalho, de uma só fonte**   | Vale sempre                | `style-src-attr 'unsafe-inline'` ainda é preciso       |
| Cortar o ECharts ou o PixiJS para reduzir o bundle  | Menor                      | Perda de função                                        |
| **Carregar sob demanda**                            | Mesma função, início menor | Um instante de espera na primeira abertura de cada aba |

## Consequências

- **Positivas:** uma importação que não derruba nada, execuções com limite e sem resultado enganoso, acessibilidade conferida por máquina, início e canvas mais leves, imagem de contêiner mínima, calibração dos desafios atrelada às versões e aos preços.
- **Negativas e riscos:** a conformidade com o WCAG foi conferida por máquina, não por pessoas que usam tecnologias assistivas; os limites de execução vêm de estimativas (conferidas contra execuções reais, mas estimativas); as medições do canvas são de um navegador sem tela, em uma máquina.
- **Limitações conhecidas:** ver `docs/known-limitations.md`.

## Referências

[ADR 0018](./0018-fidelity-and-portability-adjustments.md), [ADR 0019](./0019-education-layer.md), [security.md](../security.md), [benchmarks/web.md](../benchmarks/web.md), [self-hosting.md](../self-hosting.md).

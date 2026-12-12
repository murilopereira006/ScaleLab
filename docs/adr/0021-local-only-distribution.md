# 0021. Distribuição exclusivamente local: sem serviço, offline e importação em _worker_

- **Status:** Accepted
- **Data:** 2026-12-12
- **Seções do roadmap afetadas:** fechamento da v1.0.0 (depois da Seção 11)

## Contexto

O Murilo decidiu que o ScaleLab **não** será publicado como serviço, SaaS ou aplicação hospedada: é local-first e self-hosted, para quem tem o código-fonte, nos termos da licença SEUL (que também proíbe oferecê-lo como serviço hospedado sem autorização). Por isso não há tags, _releases_, imagens em registro, domínio, infraestrutura em nuvem, telemetria ou integração contínua, e o `push` é decidido por ele.

## Decisão

1. **Offline de verdade e conferido.** Depois de instalar as dependências (ou construir a imagem), nada precisa de rede: as fontes são as do sistema (nenhuma _web font_), os ícones e gráficos são desenhados pela aplicação, e os motores, os catálogos de preços, os modelos, os desafios e a documentação dos componentes estão no pacote. `tests/e2e/offline.spec.ts` bloqueia toda requisição a outro _host_, roda um desafio, uma simulação, a comparação de cenários, o consultor e a estimativa de custos, e falha se a página tentar alcançar algo fora. A CSP (`connect-src 'self'`) já impedia o envio de dados a terceiros. Só dois apontamentos saem da máquina, ambos _links_ opcionais: as páginas de origem dos preços da AWS (a aba Custo diz que não são necessárias) e o crédito do React Flow no canvas.
2. **Importação em _Web Worker_.** A leitura do arquivo e a validação (`importProjectFile`, a mesma função, com os mesmos limites, proteções e mensagens) rodam num _worker_ que termina ao acabar; a página só confere o tamanho do arquivo. O botão **Cancelar a importação** termina o _worker_ na hora e o projeto não é alterado; o erro de validação volta como `ValidationError` com as mesmas mensagens traduzidas. Onde não há _workers_ (ambiente de teste), a mesma função roda na página. Nenhuma fronteira de pacote mudou.
3. **Docker.** A imagem continua construída localmente, sem imagem do ScaleLab em registro; a porta continua só em `127.0.0.1`. `no-new-privileges` fica num arquivo opcional (`compose.hardened.yaml`), porque o pacote _snap_ do Docker no Ubuntu não deixa a imagem iniciar com ele; o padrão funciona em qualquer motor.
4. **README para quem acabou de obter o código.** Propósito educacional, arquitetura local-first, requisitos (o que foi testado nesta máquina separado do que é estimativa), instalação com Bun, Docker Compose, comandos de desenvolvimento, teste e construção, funcionamento offline, onde os projetos ficam, importação, exportação e _backup_, limitações dos motores e as condições da licença.

## Alternativas consideradas

| Alternativa                           | Vantagens                                 | Desvantagens                                    |
| ------------------------------------- | ----------------------------------------- | ----------------------------------------------- |
| Validar o arquivo na página           | Mais simples                              | Trava a página com um arquivo grande            |
| **Validar num _worker_ cancelável**   | A página segue viva; cancelar libera tudo | Uma peça a mais (cliente, protocolo e _worker_) |
| `no-new-privileges` no `compose.yaml` | Mais endurecido                           | Não inicia no Docker via _snap_                 |
| **Arquivo opcional de endurecimento** | O padrão funciona em todo lugar           | Quem quer o endurecimento precisa pedir         |

## Consequências

- **Positivas:** a promessa de que nada sai da máquina é conferida por um teste; arquivos grandes não travam a interface.
- **Negativas:** o teste offline prova o que a aplicação faz com esses fluxos, não todos os caminhos de código; o `no-new-privileges` não foi verificado funcionando nesta máquina (só em motores que o permitem).
- **Limitações:** ver `docs/known-limitations.md`.

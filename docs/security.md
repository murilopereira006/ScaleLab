# Segurança

O ScaleLab é local-first: não tem backend, conta, rede nem servidor de dados. A superfície de ataque é o que o navegador recebe de fora (um arquivo de projeto importado), o que a página carrega e o custo de uma simulação. Este documento diz o que é feito em cada ponto, como conferir e o que continua como risco.

## Arquivo de projeto importado (entrada não confiável)

`importProjectFile` trata o texto como dado, nunca como código, nesta ordem:

0. **Onde roda:** a página só confere o tamanho do arquivo; o resto (itens 1 a 6) roda num _Web Worker_ (`apps/web/src/simulation/import`).
1. **Tamanho do texto**: no máximo 5 M caracteres (`FILE_TOO_LARGE`).
2. **`JSON.parse`** (`NOT_JSON` se falha).
3. **Forma do JSON** (`checkUntrustedJson`, sem recursão, para o trabalho ser limitado pelos limites e não pelo arquivo): profundidade ≤ 24 (`DEPTH_EXCEEDED`), no máximo 400 000 valores (`TOO_COMPLEX`), textos ≤ 20 000 caracteres (`STRING_TOO_LONG`), nenhum número não finito, como `1e999` (`NON_FINITE_NUMBER`) e nenhuma chave `__proto__`, `constructor` ou `prototype` em lugar algum (`FORBIDDEN_KEY`, a defesa contra _prototype pollution_).
4. **Migração e schema** (zod): versão suportada, tipos e faixas dos valores.
5. **Limites de complexidade**: 500 nós, 2 000 conexões, 100 classes, 100 passos por classe, 1 000 intervenções, e os mesmos limites em cada cenário guardado (no máximo 20).
6. **Referências**: nós, portas, sistemas e passos que não existem são recusados (`validateProjectDraft`).

Testes: casos de cada recusa e testes de propriedades (fast-check) em `packages/application/src/project-file-io`: o que quer que seja o texto, ou um JSON qualquer, ou um arquivo válido danificado em um campo, a importação só falha com `ValidationError`.

O projeto guardado no IndexedDB é validado pelo mesmo schema ao ser lido; um registro ilegível vai para uma área de recuperação e nunca é executado.

## XSS e conteúdo educacional

- Nenhum texto é transformado em marcação: o texto de um projeto, de um template, de um desafio ou de uma mensagem de erro é mostrado como texto (React o escapa). **Não há renderizador de Markdown** na aplicação; a documentação dos componentes e os enunciados dos desafios são texto simples nos dois idiomas.
- Uma regra do ESLint (`no-restricted-syntax`) proíbe `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML` e `insertAdjacentHTML` em todo o código; se um dia um renderizador de Markdown entrar, ele precisa de uma decisão (ADR), de um sanitizador e do afrouxamento explícito dessa regra.
- O nome de um arquivo exportado é derivado do nome do projeto e limpo de caracteres de caminho (`file-name.ts`).

## Política de segurança de conteúdo (CSP)

A página construída leva um `<meta http-equiv="Content-Security-Policy">` gerado a partir de `apps/web/src/security/content-security-policy.ts`:

`default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'`

O PixiJS monta parte do seu código de shader com `new Function`; o canvas importa `pixi.js/unsafe-eval` (apesar do nome, é a versão que **não** precisa de `eval`), e o teste E2E confere que o canvas do fluxo de requisições aparece sob a política. Sem script em linha, sem `eval`, sem conexão a outro servidor, sem frames nem plugins. O teste E2E `tests/e2e/security.spec.ts` roda a aplicação inteira sob a política (a simulação nos workers, os gráficos do ECharts e o canvas do PixiJS) e falha se o navegador registrar qualquer violação. Quem serve o app (o `docker compose`, ver [self-hosting](./self-hosting.md)) envia a mesma política como cabeçalho, com `frame-ancestors 'none'`, que uma tag `<meta>` não aplica. O servidor de desenvolvimento não leva a política: o recarregamento a quente usa código em linha.

**Risco aceito:** `style-src-attr 'unsafe-inline'`, porque o React, o ECharts e o canvas posicionam elementos com atributos `style`. Um atributo `style` não executa código.

## Custo de uma simulação

- Toda simulação roda em um **Web Worker**: a página não congela. A execução que simula toda requisição (`everyRequest`) é medida antes (`assessRunBudget`): pergunta ao usuário a partir de 100 000 requisições ou 1 M de eventos, recusa acima de 2 M requisições, 15 M eventos ou 1 h de duração, e o motor ainda tem seu próprio teto de eventos (ver [o motor de eventos](./mathematical-models/discrete-event-engine.md), seção 11). Uma execução recusada ou interrompida não tem resultado e **nunca** é trocada por uma mais leve nem usada para aprovar um desafio.
- **Cancelar** termina o worker (`worker.terminate()`), o que libera a memória e o processamento na hora; a aba Aprender também cancela a conferência em andamento quando é fechada.

## Dependências

`bun run audit` (script `scripts/audit-dependencies.mjs`) consulta as advisories do registro npm com o `bun audit` e falha em vulnerabilidade de nível alto ou acima (o nível é o primeiro argumento). Precisa de rede; sem rede, falha e diz isso, em vez de passar em silêncio.

Resultado em 2026-12-12: **nenhuma vulnerabilidade conhecida em 416 pacotes** (`bun audit`, Bun 1.4.5). O projeto não usa nenhuma dependência de execução além de React, React Flow, ECharts, PixiJS, Zod e Zustand; o resto é de desenvolvimento. Nada é carregado de CDN: todos os arquivos vêm do próprio servidor.

## O que continua como risco

- Um arquivo de projeto de 5 M caracteres dentro de todos os limites ainda leva alguns segundos para ser validado (no limite), mas a leitura e a validação rodam num _Web Worker_ que se encerra ao terminar, com um botão para cancelar: a página não trava, e cancelar termina o worker. Os limites, as proteções e as mensagens são os mesmos (é a mesma função).
- A simulação de um projeto grande dentro dos limites ainda consome CPU e memória do navegador do usuário; o aviso e os limites reduzem, não eliminam.
- Os preços do catálogo e os textos educacionais são dados do repositório, não conteúdo do usuário: confiança no próprio repositório.
- Não há autenticação nem controle de acesso: quem abre a página pode alterar o projeto local daquele navegador (o que é o desenho).

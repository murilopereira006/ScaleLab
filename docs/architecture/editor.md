# Arquitetura do editor visual

Como o editor da seção 3 é organizado. Complementa [component-contract.md](./component-contract.md).

## Estado

O estado é dividido em stores pequenas do Zustand, cada uma com seletores específicos:

| Store            | Conteúdo                                                                                                  | Persistido                     |
| ---------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------ |
| `document-store` | O `ProjectDraft` em edição e o histórico de undo e redo                                                   | Sim, o draft (o histórico não) |
| `ui-store`       | Seleção, aba aberta, aviso do canvas, mensagem de projeto, confirmação pendente, pedido de ajuste de zoom | Não                            |

Posições que o React Flow mede ou durante um arrasto ficam em estado local do container do canvas e só chegam ao documento quando o arrasto termina.

## Draft e arquivo de projeto

O `ProjectDraft` (pacote `application`) é o projeto como é editado e pode estar incompleto: sem workload, com classes sem passos. O arquivo de projeto (schema `domain`, versão 2) é estrito. `validateProjectDraft` define o que falta para o projeto poder ser exportado ou simulado, e a exportação recusa projetos que não passam nessa verificação, listando os problemas.

O schema da versão 2 acrescenta:

- `connection` em cada aresta (protocolo, latência, timeout, retentativas limitadas a 10, backoff, jitter e propagação de deadline);
- `layout.nodePositions`, as posições no canvas, separadas da arquitetura para que mover um nó nunca altere o que é simulado.

A migração 1 → 2 (`PROJECT_FILE_MIGRATIONS`) dá às arestas antigas a conexão padrão, que reproduz o comportamento da versão 1 (sem retentativas e sem timeout próprio), e cria um layout vazio.

## Comandos e histórico

Toda alteração do projeto é um `EditorCommand` puro (`apply(draft) → draft`), definido em `application`. O `document-store` os executa por `executeCommand`, que registra o antes e o depois de cada passo. Como os drafts são imutáveis e compartilham estrutura, guardar os dois lados é barato e torna o undo exato.

- Comandos com a mesma `coalesceKey` em sequência (digitar um número) viram um único passo.
- Comandos compostos (`composeCommands`) desfazem juntos, como mover um nó e mudar seu host.
- O histórico guarda até 200 passos e é separado do log de intervenções da simulação.

## Aninhamento em servidores físicos

O documento sempre guarda posições **absolutas**. O canvas converte para posições relativas ao servidor ao desenhar nós aninhados, e converte de volta ao fim de um arrasto. O servidor cresce para conter seus nós aninhados. Ao soltar um nó, o centro dele decide em qual servidor ele fica, e o tamanho usado nessa decisão é o anterior ao arrasto, para que o nó não aumente o servidor que está deixando.

## Persistência

`ProjectRepository` é uma porta de `application`; `DexieProjectRepository` (pacote `persistence`) a implementa com IndexedDB. O salvamento é automático, 500 ms após a última edição, e só começa depois que a restauração termina, para que o projeto vazio exibido durante o carregamento não sobrescreva o salvo. Um registro ilegível é copiado para uma tabela de recuperação antes de o app começar um projeto novo.

## Importação de arquivos

O arquivo importado é entrada não confiável. `importProjectFile` limita o tamanho (5 MB), interpreta o texto apenas como dados, migra, valida com Zod e contra os componentes registrados, e limita componentes (500), conexões (2000), classes (100), passos por classe (100) e intervenções (1000). Qualquer falha vira um `ValidationError` com mensagens para o usuário; o projeto atual não é tocado. Testes com fast-check garantem que nenhum JSON ou arquivo danificado produz outro tipo de erro.

## Limitações conhecidas

- Projetos incompletos não podem ser exportados.
- O layout automático estima a altura dos nós e não mede.
- Há um único projeto salvo por navegador; não existe lista de projetos.

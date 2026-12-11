# Internacionalização

A interface está em inglês (`en`) e em português do Brasil (`pt-BR`). A decisão e as alternativas estão na [ADR 0008](../adr/0008-internationalization.md).

## Como funciona

- O módulo fica em `apps/web/src/i18n`. `messages.en.ts` é a fonte de verdade: dele saem as chaves e os parâmetros de cada mensagem. `messages.pt-BR.ts` é um `Record` das mesmas chaves, então uma tradução faltando não compila.
- `useI18n()` devolve `t` (chaves tipadas, parâmetros verificados), `tOr` (chaves montadas em tempo de execução, com texto de reserva), `formatNumber`, `formatList` e o idioma atual. Sem provedor, os componentes falam inglês.
- O idioma inicial é o escolhido pelo usuário (guardado em `localStorage`) ou, na primeira visita, o do navegador: qualquer variante de português vira `pt-BR`, o resto vira `en`. O atributo `lang` do `<html>` e as mensagens do Zod acompanham o idioma.

## Mensagens com plural e parâmetros

```ts
"selection.count": { one: "{count} component selected", other: "{count} components selected" },
"toolbar.undoStep": "Undo {step} (Ctrl+Z)",
```

Mensagens no plural exigem `{count}`. O português usa as mesmas categorias `one` e `other` do inglês (via `Intl.PluralRules`).

## Erros de domínio

`domain` e `application` não conhecem i18n. Cada problema de validação tem um `code` estável e `params` com os valores citados. A interface traduz com `translateIssue` (chave `issue.<CODE>` ou `issue.<CODE>.<variante>`) e `translateConnectionRejection` (chave `connection.<CODE>`). Quando não existe tradução, a `message` em inglês é exibida.

## Como adicionar um texto

1. Acrescente a chave em `messages.en.ts` e a tradução em `messages.pt-BR.ts`.
2. Use `t("chave", { parametro })` no componente.
3. `bun run check` falha se faltar a tradução ou se os parâmetros divergirem.

## Como adicionar um componente ao catálogo

Além do guia de [component-contract.md](./component-contract.md), traduza o nome e a descrição (`component.<tipo>.name` e `.description`), os nomes das portas novas (`port.<id>`) e os rótulos das configurações (`field.<chave>`, `unit.<unidade>` e `option.<valor>`). Enquanto faltar, a interface mostra o texto em inglês do catálogo.

## O que não é traduzido

- Nomes que o usuário digita (projeto, nós, classes de requisição) e identificadores técnicos (`cache-1`).
- Detalhes técnicos de falhas do navegador.
- O nome de um projeto novo (`Untitled project`) e as mensagens de erro em inglês de código que não passa pela interface.

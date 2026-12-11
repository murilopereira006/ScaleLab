# 0008. Internacionalização própria e tipada (en e pt-BR)

- **Status:** Accepted
- **Data:** 2026-12-11
- **Seções do roadmap afetadas:** desvio pedido antes da seção 4; toda a interface

## Contexto

O Murilo pediu que toda a interface esteja disponível em inglês e em português do Brasil, antes de continuar o roadmap. As guidelines mantêm código e README em inglês, mas não impedem uma interface traduzida. Os textos aparecem em componentes React, em confirmações disparadas fora de componentes, em mensagens de erro que vêm dos pacotes `domain` e `application` e em rótulos gerados a partir de schemas Zod.

## Decisão

1. **Solução própria, sem biblioteca.** São dois idiomas, com mensagens curtas, interpolação simples e plural básico. Isso cabe em cerca de 100 linhas tipadas, e `Intl` (`PluralRules`, `NumberFormat`) cobre o resto. Uma biblioteca como `i18next` ou `react-intl` traria runtime, formato de mensagem e configuração que o projeto não usaria.
2. **Chaves tipadas.** O inglês (`en`) é a fonte de verdade: o tipo das chaves e dos parâmetros vem dele. O `pt-BR` é um `Record` das mesmas chaves, então uma chave faltando ou sobrando é erro de compilação. Um teste confere também que cada tradução usa os mesmos parâmetros e o mesmo formato (texto simples ou plural).
3. **Idioma.** O padrão é o idioma do navegador (qualquer variante de português vira `pt-BR`; o restante, `en`). A escolha do usuário é salva em `localStorage` e prevalece. O atributo `lang` do `<html>` acompanha o idioma.
4. **Erros de domínio sem acoplar os pacotes.** `domain` e `application` continuam sem depender de React ou de i18n. Cada problema de validação já tem um `code` estável; passa a ter também `params` (nomes, valores) com os dados da mensagem. A camada web mapeia `code` para uma chave (`issue.<CODE>`) e interpola os `params`. A `message` em inglês permanece como texto de reserva e para logs.
5. **Mensagens do Zod** acompanham o idioma pelo próprio mecanismo de locales do Zod (`z.config`), sem texto nosso.
6. **Componentes do catálogo.** Nome, descrição e portas dos componentes continuam em inglês no catálogo (dados do domínio). A interface os traduz por chave (`component.<tipo>.name`, `port.<id>`), com o texto do catálogo como reserva para componentes futuros ainda sem tradução.
7. **Números e unidades** que a interface formata usam `Intl.NumberFormat` do idioma ativo. Campos de edição mostram o número como digitado, porque precisam ser editáveis.

## Alternativas consideradas

| Alternativa                 | Vantagens                                                                | Desvantagens                                                                                                                  |
| --------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `i18next` + `react-i18next` | Ecossistema, carregamento sob demanda                                    | Várias dependências, chaves como string sem checagem estática por padrão                                                      |
| `react-intl` / FormatJS     | ICU completo                                                             | Peso e formato de mensagem desnecessários para dois idiomas                                                                   |
| Solução própria tipada      | Zero dependência, erro de compilação para chave faltando, simples de ler | Sem ICU completo: só interpolação e plural `one`/`other`; novos idiomas exigem ajustes se tiverem outras categorias de plural |

## Consequências

- **Positivas:** nenhuma dependência nova, tradução incompleta não compila, e domínio e aplicação seguem livres de i18n.
- **Negativas e riscos:** novas mensagens exigem editar dois arquivos, e os `params` precisam ser mantidos ao criar novos problemas de validação.
- **Limitações conhecidas:** detalhes técnicos de erros do navegador (por exemplo, falhas de armazenamento) continuam no texto original. O conteúdo que o usuário digita (nomes de nós, de classes e do projeto) não é traduzido.

## Referências

- `docs/adr/0006-tooling-and-build-decisions.md` (poucas dependências).
- `DEVELOPMENT_GUIDELINES.md`, seções 2 e 17.

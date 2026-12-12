# Hospedagem própria

O ScaleLab é para ser usado **localmente**, por quem tem o código-fonte, e não é oferecido como serviço: a licença ([LICENSE](../LICENSE)) proíbe hospedá-lo para outras pessoas sem autorização por escrito. Este guia é sobre rodá-lo na sua própria máquina. É um conjunto de arquivos estáticos: uma página, scripts, estilos e três _workers_ da simulação. Não há servidor de aplicação, banco de dados, conta nem chamada a outro servidor; o projeto de cada pessoa fica no navegador dela (IndexedDB). Hospedar é, portanto, entregar esses arquivos com alguns cabeçalhos.

## Com Docker (o caminho mais simples)

```bash
docker compose up --build      # constrói a imagem nesta máquina e sobe o servidor
```

Abra <http://localhost:8080>. Para parar: `docker compose down`.

| O quê                | Valor                                                                                                                                                                                                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Porta no contêiner   | `8080` (o servidor roda sem privilégios, e portas abaixo de 1024 exigiriam root)                                                                                                                                    |
| Porta publicada      | `127.0.0.1:8080`, só esta máquina. Para outra porta, mude o lado esquerdo de `ports:` em `compose.yaml`. Para expor na rede, troque `127.0.0.1:8080:8080` por `8080:8080`: então ponha um proxy com HTTPS na frente |
| Usuário              | `nginx` (uid 101), **não** root                                                                                                                                                                                     |
| Sistema de arquivos  | somente leitura (`read_only: true`), com `/tmp` em memória                                                                                                                                                          |
| Capacidades do Linux | todas retiradas (`cap_drop: [ALL]`)                                                                                                                                                                                 |
| Verificação de saúde | `GET /healthz` responde `200 ok` (o `HEALTHCHECK` da imagem e o `docker compose ps` o usam)                                                                                                                         |
| Imagem               | `scalelab:local`, cerca de 57 MB (nginx e os arquivos construídos: sem Bun, sem Node, sem código-fonte)                                                                                                             |

A imagem **não é publicada em lugar nenhum**: ela é construída e fica na sua máquina. O `Dockerfile` tem dois estágios: o primeiro (`oven/bun`) instala as dependências com o lockfile congelado, roda `bun run build` e gera a configuração do servidor; o segundo (`nginxinc/nginx-unprivileged`) só copia o resultado.

**Endurecimento opcional:** `docker compose -f compose.yaml -f compose.hardened.yaml up --build` acrescenta `no-new-privileges`. O pacote _snap_ do Docker no Ubuntu não deixa esta imagem iniciar com ele (testado: o contêiner reinicia com `operation not permitted`), por isso ele não está no `compose.yaml` e a execução padrão funciona em qualquer motor.

## Sem Docker

```bash
bun install
bun run build                  # gera apps/web/dist
bun run preview                # ou sirva apps/web/dist com qualquer servidor de arquivos
```

Qualquer servidor serve: copie `apps/web/dist` e faça com que um caminho que não seja um arquivo devolva `index.html`. Use `docker/nginx.conf.template` como ponto de partida; ele mostra os cabeçalhos abaixo.

## Cabeçalhos

O servidor do contêiner envia:

| Cabeçalho                    | Valor                                                                                                            | Para quê                                                                                              |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `Content-Security-Policy`    | a política de `apps/web/src/security/content-security-policy.ts`, com `frame-ancestors 'none'`                   | só scripts e _workers_ do próprio servidor, nenhuma conexão a outro; ver [security.md](./security.md) |
| `X-Content-Type-Options`     | `nosniff`                                                                                                        | o navegador não adivinha o tipo dos arquivos                                                          |
| `Referrer-Policy`            | `no-referrer`                                                                                                    |                                                                                                       |
| `Permissions-Policy`         | câmera, microfone, localização e pagamento desligados                                                            |                                                                                                       |
| `Cross-Origin-Opener-Policy` | `same-origin`                                                                                                    |                                                                                                       |
| `Cache-Control`              | `public, max-age=31536000, immutable` em `/assets/` (os nomes levam um _hash_ do conteúdo); `no-cache` na página | uma versão nova é percebida na visita seguinte                                                        |

A política também está na própria página (uma tag `<meta>`), então ela vale mesmo num servidor que não envie cabeçalhos; só o `frame-ancestors` depende do cabeçalho. Se o seu servidor sobrescreve a política, mantenha ao menos `script-src 'self'` e `connect-src 'self'`: o ScaleLab não precisa de mais nada e o teste E2E `tests/e2e/security.spec.ts` confere que a aplicação inteira funciona sob ela.

Os _workers_ precisam ser servidos com tipo JavaScript (`text/javascript`) e módulos ES; o `vite build` já os gera assim.

## Configuração

Não há variáveis de ambiente nem arquivo de configuração em execução: tudo é decidido na construção. O que se pode ajustar:

- **Porta publicada**: `compose.yaml`.
- **Idioma e tema**: cada pessoa escolhe no cabeçalho da aplicação (inglês ou português do Brasil, claro ou escuro, movimento completo ou reduzido); a escolha fica no navegador.
- **Testar uma instância já no ar**: `E2E_BASE_URL=http://127.0.0.1:8080 bun run test:e2e` roda os testes de ponta a ponta contra ela em vez de construir e servir a aplicação (nesta forma, os 48 testes passam contra o contêiner).

## Dados

Nada sai do navegador. O projeto é guardado em IndexedDB neste navegador, neste endereço (origem): trocar de porta ou de máquina troca de projeto. Para levar um projeto, use **Exportar** e **Importar** (arquivo `.scalelab.json`, que leva também cenários, objetivos e configurações de custo). Limpar os dados do site apaga o projeto guardado, então exporte o que importa.

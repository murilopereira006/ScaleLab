# Guia de uso

## O editor

1. **Monte a arquitetura.** Na paleta (à esquerda), clique em **Adicionar** ou arraste um componente para o canvas. Conecte as portas arrastando de uma saída até uma entrada; a cor do tipo entre parênteses e o texto dizem o que cada porta carrega, e só combinações compatíveis são aceitas. **Sem arrastar:** selecione um componente e use **Conectar e posicionar** no inspetor (escolhe a porta, o destino e o servidor em que ele roda), com as mesmas regras.
2. **Descreva o tráfego.** Em **Classes de requisição**, cada classe tem um caminho de passos (componente, CPU, IOPS, retenção de conexão); em **Carga de trabalho**, o perfil (constante, rampa, pico ou rajada), a duração, a mistura de classes e a semente.
3. **Veja a estimativa ao vivo** na aba **Prévia** (motor analítico) e nos selos de utilização dos componentes. A aba **Validação** lista o que impede de simular.
4. **Atalhos:** `?` mostra a lista (Ctrl/⌘+Z desfaz, Ctrl/⌘+Shift+Z refaz, Ctrl/⌘+D duplica, Ctrl/⌘+A seleciona tudo, Delete exclui com confirmação, Esc limpa a seleção, F ajusta a visão).
5. **Arquivo do projeto.** **Exportar** e **Importar** levam o projeto inteiro (arquitetura, classes, carga, semente, intervenções, cenários, objetivos e custos). A importação confere tamanho, forma e referências e recusa o que não for um projeto.

Ao lado do idioma e do tema há a escolha de **Movimento**: Sistema (segue o sistema operacional), Reduzido ou Completo.

## Sistemas e C4

Em **Sistemas**, crie grupos lógicos e marque os componentes selecionados nos que eles pertencem (um componente pode estar em vários, e um servidor físico atende vários). Em **C4** está a visão de **Contexto** (pessoas, sistemas e o que depende de quê) e a de **Contêineres** (os componentes dentro de cada sistema); clicar num sistema abre os contêineres dele (zoom semântico). Ambas são geradas a partir das etiquetas e das conexões e trazem a lista de relações em texto.

## Simulação

- **Simulação**: roda o motor híbrido (fluido nos trechos ociosos, evento a evento nos ocupados) com controles de pausa, velocidade e intervenções ao vivo (escalar, falha e recuperação, adicionar cache). Cada figura diz de onde vem: **simulada** (contada, requisição a requisição), **estimada** (média do modo fluido) ou **indisponível** (por exemplo, percentis de uma execução que não simulou tudo). Não existem _traces_ individuais no modo fluido.
- **Todas as requisições**: para medir percentis da arquitetura inteira é preciso simular cada requisição. A aba **Aprender** faz isso ao conferir um desafio. Uma execução muito grande pede confirmação antes; uma além dos limites não é feita (ver [security.md](./security.md)); nunca é trocada por uma execução mais leve, e uma execução interrompida por um limite não aprova nada.
- A **semente** e o log de intervenções reproduzem uma execução exatamente.

## Custos, cenários e consultor

- **Custo**: escolha o catálogo (genérico, AWS us-east-1, _homelab_) e ajuste as premissas (período, tamanho da resposta, memória por núcleo, núcleos de um cache, IOPS incluídos e perfil de carga ao longo do período). Cada preço mostra fonte, unidade, moeda e data de conferência; preço desconhecido aparece como tal, não é inventado.
- **Cenários**: guarde cópias do projeto e compare-as lado a lado (mesma semente e carga). Ficam no arquivo do projeto.
- **Consultor**: diagnostica gargalos com a evidência (métrica, valor e unidade), recomenda mudanças como _patches_ do grafo, compara antes e depois com a mesma semente e aplica a que você escolher (desfazível). Os objetivos (p95 e disponibilidade) ficam no projeto.

## Aprender

Em **Aprender** há quatro **modelos** para começar (monólito simples, web-fila-worker, cache-aside e servidor doméstico) e quatro **desafios** (blog caseiro, encurtador de URL, API de tarefas e Black Friday). Um desafio começa com um projeto que não cumpre as metas: mude a arquitetura (nunca a carga), use **Conferir minha solução** e veja, meta por meta, o que foi medido. O orçamento é julgado pelos preços do próprio desafio. Dicas aparecem uma por vez. O inspetor de cada componente explica como ele é modelado, as fórmulas e o que o modelo deixa de fora.

## Referência dentro da aplicação

A aba **Referência** diz como ler cada valor (**medido**, **estimado**, **aproximado** ou **indisponível**) e traz, para cada modelo, as fórmulas, as hipóteses e o que ele deixa de fora; a referência completa, com as derivações, está em [mathematical-models/reference.md](./mathematical-models/reference.md). As evidências do consultor dizem de qual componente vem cada valor e que são estimativas do modelo analítico no pico, não medidas.

## Acessibilidade

A interface segue o WCAG 2.2 AA como referência (contraste nos temas claro e escuro, foco visível, navegação por teclado, rótulos e leitores de tela), nunca usa só a cor para dizer um estado, tem alternativas em texto para os diagramas e funciona em telas de celular e de tablet. A conformidade é conferida por testes automáticos (`tests/e2e/accessibility.spec.ts`, com axe); isso não substitui uma avaliação com pessoas que usam tecnologias assistivas.

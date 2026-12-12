# Limitações conhecidas e pendências não bloqueantes

Itens que não impedem o uso do ScaleLab, registrados para serem tratados depois. Cada um diz onde está a limitação e o que falta.

## Interface

- **Componentes adicionados ao vivo.** Um cache criado por `add-cache` durante a execução não faz parte do projeto, e o canvas do editor não o mostra. O diagrama da aba Simulação o desenha ao lado da conexão onde ele entrou, perto de quem o chama, sem sobrepor outro componente e fora dos servidores que não são os do chamador, com contorno tracejado e a nota "adicionado durante a execução (não está no projeto)", também na descrição em texto; a posição é calculada a partir do layout do projeto e da ordem das intervenções, então um _replay_ o desenha no mesmo lugar, e o projeto não é alterado.
- **Otimização dos _bundles_.** O _chunk_ principal do app passou de 800 kB, e os _chunks_ de ECharts (cerca de 512 kB) e PixiJS (cerca de 287 kB) são grandes. Os dois são carregados sob demanda, mas ainda não há divisão fina do código do editor, nem importação parcial além da que já é feita. O aviso de _chunks_ acima de 500 kB do Vite existe desde antes.

## Observabilidade

- **Modo fluido.** Só há médias: sem percentis, sem _traces_, sem logs sintéticos e sem filas contadas (a fila de um nó fluido é um valor esperado). Os nós em modo discreto têm tudo isso. As figuras de nós fluidos aparecem rotuladas "estimado".
- **Fluxo das partículas.** Os quadros contam chamadas por nó, então a taxa de um nó com várias conexões de entrada é repartida igualmente entre elas, só para a animação.
- **Falhas injetadas ao vivo** são registradas no relógio do último evento processado, que pode ficar alguns milissegundos antes do limite do passo.
- **Memória.** `performance.memory` só existe em navegadores baseados em Chromium.

## Simulação

- **Aquecimento do cache na parte fluida** é linear (ver [Aproximações do modo fluido](./mathematical-models/hybrid-engine.md)).
- **Percentis e histogramas** usam baldes fixos de latência: a precisão é a da largura do balde.

## Reconfiguração viva

- **Trabalho semeado a partir de um valor esperado.** Quando um nó fluido passa a ser simulado um a um (ADR 0018), a fila e a ocupação que ele recebe vêm da utilização e da fila esperada do último quadro fluido, com o tempo médio de serviço em cada requisição semeada: conserva o trabalho, mas não é a distribuição real, que o modo fluido não guarda.
- **Nós discretos ficam discretos.** Depois de simulado um a um, um nó não volta a fluido na execução (para não perder suas filas): custo de tempo de cálculo, não de precisão.
- **A região ainda reinicia** quando a mudança não é compatível com a sessão em curso (por exemplo, uma classe que muda o conjunto de nós discretos de modo que a sessão não possa acrescentá-la); a ADR 0016 descreve quando.

## Custos, objetivos e consultor

- **Preços da AWS** (us-east-1) foram lidos da AWS Price List API em 2026-12-12 (ADR 0018). O catálogo tem um preço por recurso: não aplica as faixas mais baratas do tráfego de saída e do SQS, as franquias gratuitas mensais, o IOPS-base de 3.000 do gp3 (configure-o em "IOPS que acompanham o armazenamento"), a vazão provisionada, os volumes multi-AZ nem filas FIFO. Os preços envelhecem: o arquivo é atualizado à mão.
- **O custo é uma estimativa a partir de premissas** (período, tamanho da resposta, memória por núcleo, núcleos de um cache, IOPS incluídos e perfil de carga), guardadas no projeto e editáveis na aba Custo. O perfil de carga escala só o que flui; núcleos, memória e disco são pagos pelo período inteiro.
- **Cenários, objetivos e custos** estão no arquivo do projeto (schema v4), com no máximo 20 cenários; cada cenário repete o projeto, e o arquivo cresce com eles.
- **Percentis na comparação** só são dados quando toda requisição foi simulada do começo ao fim; se parte do caminho é um fluxo, ficam indisponíveis (e a média dessa parte é uma estimativa). O percentil de uma parte do caminho não é apresentado como o da arquitetura.

## Camada educacional

- **C4 só até contêineres.** Os níveis de componente e de código, UML e padrões GoF ficam fora da v1. O layout é automático e não pode ser ajustado à mão.
- **Desafios calibrados para estes motores.** Cada desafio foi calibrado com os motores, os preços da AWS e a semente atuais; se um modelo mudar, os testes de `apps/web/src/editor/learn` dirão qual desafio deixou de ser jogável e precisa de recalibragem.
- **O julgamento simula toda requisição**, o que leva alguns segundos e cresce com a carga; as outras execuções usam o modo híbrido.
- **Os desafios são julgados só pelo p95, pelos erros e pelo custo do mês.** Não há pontuação nem histórico de tentativas.
- **Templates e desafios têm texto fixo** em inglês e português; outros idiomas exigiriam traduzir os dados do pacote `education`.

## Segurança, acessibilidade e distribuição

- **Acessibilidade conferida por máquina.** O axe confere as regras do WCAG 2.2 A e AA que uma máquina consegue conferir, nas abas e nos temas; isso não substitui uma avaliação com pessoas que usam leitores de tela, ampliação ou teclado apenas. Arrastar continua sendo o jeito principal de conectar no canvas; a alternativa é o painel **Conectar e posicionar** do inspetor.
- **`style-src-attr 'unsafe-inline'`** na política de segurança, porque o React, o ECharts e o canvas posicionam elementos com atributos `style`.
- **A validação de um arquivo grande** (no máximo 5 M de caracteres e 400 mil valores) leva alguns segundos no limite, mas roda num _Web Worker_ e pode ser cancelada: a página não trava.
- **Os limites de uma execução com todas as requisições vêm de uma estimativa** (requisições × passos × retentativas), conferida contra execuções reais; uma estimativa baixa ainda termina no teto de eventos do motor, como execução incompleta.
- **Medidas do canvas**: um navegador sem tela, uma máquina, três execuções por tamanho; memória só em navegadores baseados em Chromium. O quadro por segundo e a memória das visões da simulação (PixiJS e gráficos) não foram medidos.
- **Imagem de contêiner**: `no-new-privileges` não está no `compose.yaml` porque o pacote _snap_ do Docker no Ubuntu não deixa a imagem iniciar com ele.
- **Medição de memória e bundles**: o chunk principal continua acima de 500 kB (React, React Flow, Zod, a aplicação) e o aviso do Vite continua; o ECharts (512 kB) e o PixiJS (287 kB) carregam sob demanda.
- **`compose.hardened.yaml`** (`no-new-privileges`) não foi verificado funcionando nesta máquina: o Docker do _snap_ não inicia a imagem com ele. A configuração é válida e a execução padrão não depende dela.
- **O teste offline** cobre os fluxos essenciais (desafio, simulação, cenários, consultor, custos, referência), não todos os caminhos do código; os _links_ para as páginas de origem dos preços e o crédito do React Flow são opcionais e apontam para fora.

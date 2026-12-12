# Limitações conhecidas e pendências não bloqueantes

Itens que não impedem o uso do ScaleLab, registrados para serem tratados depois. Cada um diz onde está a limitação e o que falta.

## Interface

- **Posição dos componentes adicionados ao vivo no canvas.** Um cache criado por `add-cache` durante a execução não tem posição no projeto: o diagrama da aba Simulação o põe numa fileira embaixo, e o canvas do editor não o mostra (ele existe só na execução). Falta decidir onde ele fica no desenho (por exemplo, ao lado do componente que ele protege) e se vira parte do projeto.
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

- **Quando a região ainda reinicia.** Um nó fluido que passa a ser simulado um a um e uma classe que passa a alcançar a região (ADR 0016): a região antiga termina o que tem de uma vez e a nova começa vazia.
- **Nós discretos ficam discretos.** Depois de simulado um a um, um nó não volta a fluido na execução (para não perder suas filas): custo de tempo de cálculo, não de precisão.
- **Utilização depois de escalar para baixo.** Uma réplica retirada continua entrando na utilização média acumulada do resultado final.

## Custos, objetivos e consultor

- **Preços da AWS.** Só os do _Fargate_ batem com cifras públicas conferidas aproximadamente; os de EBS, tráfego de saída e SQS foram lembrados da lista pública e não foram conferidos (a fonte de cada um diz isso). Atualize à mão antes de confiar.
- **O custo é uma estimativa a partir de premissas** (horas, tamanho da resposta, memória por núcleo, núcleos de um cache), mostradas na aba Custo; a carga é o pico mantido por todo o período.
- **SLOs e cenários vivem no navegador**, não no arquivo do projeto (o schema não mudou).
- **Percentis na comparação** só são dados quando toda requisição foi simulada do começo ao fim; se parte do caminho é um fluxo, ficam indisponíveis (e a média dessa parte é uma estimativa). O percentil de uma parte do caminho não é apresentado como o da arquitetura.

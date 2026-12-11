import type { Message } from "./i18n.types";
import type { MessageKey } from "./message-types";

/** Brazilian Portuguese. Must define every key of the English catalog. */
export const ptBR: Readonly<Record<MessageKey, Message>> = {
  "app.name": "ScaleLab",
  "shell.region.palette": "Paleta de componentes",
  "shell.region.canvas": "Canvas da arquitetura",
  "shell.region.inspector": "Inspetor",
  "shell.region.analysis": "Painel de análise",
  "language.label": "Idioma",
  "language.option.en": "English",
  "language.option.pt-BR": "Português (Brasil)",
  "theme.label": "Tema",
  "theme.option.system": "Sistema",
  "theme.option.light": "Claro",
  "theme.option.dark": "Escuro",
  "component.traffic-generator.name": "Gerador de tráfego",
  "component.traffic-generator.description":
    "Origem das requisições simuladas, controlada pela carga de trabalho do cenário.",
  "component.physical-server.name": "Servidor físico",
  "component.physical-server.description":
    "Uma máquina cuja CPU, memória, disco e rede são compartilhados pelos nós aninhados nela.",
  "component.application-server.name": "Servidor de aplicação",
  "component.application-server.description":
    "Executa a lógica de negócio em instâncias replicadas e chama suas dependências.",
  "component.load-balancer.name": "Balanceador de carga",
  "component.load-balancer.description":
    "Distribui as requisições entre as réplicas do próximo componente.",
  "component.sql-database.name": "Banco de dados SQL",
  "component.sql-database.description":
    "Banco relacional com pool de conexões limitado, CPU e IOPS de disco.",
  "component.cache.name": "Cache",
  "component.cache.description":
    "Cache em memória cuja taxa de acerto decorre da popularidade, do tamanho, da memória e do TTL.",
  "component.message-queue.name": "Fila de mensagens",
  "component.message-queue.description":
    "Fila limitada que desacopla quem publica dos workers que consomem as mensagens.",
  "component.worker.name": "Worker",
  "component.worker.description":
    "Consome mensagens de uma fila e executa o trabalho assíncrono por trás delas.",
  "port.requests": "Requisições",
  "port.downstream-requests": "Requisições a dependências",
  "port.queries": "Consultas",
  "port.cache-lookups": "Consultas ao cache",
  "port.publish": "Mensagens publicadas",
  "port.lookups": "Consultas",
  "port.deliver": "Mensagens entregues",
  "port.jobs": "Tarefas",
  "port.balanced-requests": "Requisições balanceadas",
  "category.traffic": "Tráfego",
  "category.compute": "Computação",
  "category.networking": "Rede",
  "category.storage": "Armazenamento",
  "category.messaging": "Mensageria",
  "category.infrastructure": "Infraestrutura",
  "portKind.request": "requisição",
  "portKind.sql": "consulta SQL",
  "portKind.cache": "consulta ao cache",
  "portKind.message": "mensagem",
  "common.dismiss": "Dispensar",
  "node.notSimulatable": "Ainda não simulável",
  "node.ariaLabel": "{name}, {type}",
  "node.meta": "{type} · {category}",
  "node.portLabel": "{name} ({kind})",
  "node.handleLabel.input": "porta de entrada: {name}",
  "node.handleLabel.output": "porta de saída: {name}",
  "host.nested": { one: "{count} componente aninhado", other: "{count} componentes aninhados" },
  "host.ariaLabel": "{name}, {type}, {nested}",
  "palette.searchLabel": "Buscar componentes",
  "palette.categoryLabel": "Categoria",
  "palette.allCategories": "Todas as categorias",
  "palette.noMatch": "Nenhum componente corresponde à busca.",
  "palette.listLabel": "Componentes",
  "palette.add": "Adicionar ao canvas",
  "palette.addLabel": "Adicionar {name} ao canvas",
  "canvas.minimap": "Visão geral do diagrama",
  "canvas.notice.title": "Não foi possível conectar.",
  "canvas.aria.nodeDescription":
    "Pressione Enter ou Espaço para selecionar um nó. Depois use as setas para movê-lo. Pressione Delete para removê-lo e Esc para cancelar.",
  "canvas.aria.nodeDescriptionKeyboardDisabled":
    "Pressione Enter ou Espaço para selecionar um nó. Pressione Delete para removê-lo e Esc para cancelar.",
  "canvas.aria.edgeDescription":
    "Pressione Enter ou Espaço para selecionar uma conexão. Depois pressione Delete para removê-la ou Esc para cancelar.",
  "canvas.aria.controls": "Painel de controle",
  "canvas.aria.zoomIn": "Aumentar zoom",
  "canvas.aria.zoomOut": "Diminuir zoom",
  "canvas.aria.fitView": "Ajustar à tela",
  "canvas.aria.interactive": "Alternar interatividade",
  "canvas.aria.minimap": "Minimapa",
  "canvas.aria.handle": "Ponto de conexão",
  "issue.DUPLICATE_ID.node": 'O identificador de nó "{id}" é usado mais de uma vez.',
  "issue.DUPLICATE_ID.edge": 'O identificador de conexão "{id}" é usado mais de uma vez.',
  "issue.DUPLICATE_ID.system": 'O identificador de sistema "{id}" é usado mais de uma vez.',
  "issue.DUPLICATE_ID.request-class":
    'O identificador de classe de requisição "{id}" é usado mais de uma vez.',
  "issue.UNKNOWN_COMPONENT_TYPE": 'O nó "{node}" usa o tipo de componente desconhecido "{type}".',
  "issue.INVALID_NODE_CONFIG": 'Nó "{node}": {detail}',
  "issue.UNKNOWN_HOST": 'O nó "{node}" está aninhado no servidor desconhecido "{host}".',
  "issue.INVALID_HOST":
    'O nó "{node}" só pode ser aninhado em um nó de infraestrutura, como um servidor físico.',
  "issue.UNKNOWN_SYSTEM": 'O nó "{node}" pertence ao sistema desconhecido "{system}".',
  "issue.UNKNOWN_EDGE_NODE.start": 'A conexão "{edge}" começa no nó desconhecido "{node}".',
  "issue.UNKNOWN_EDGE_NODE.end": 'A conexão "{edge}" termina no nó desconhecido "{node}".',
  "issue.UNKNOWN_PORT": 'A conexão "{edge}" usa a porta desconhecida "{port}" em "{node}".',
  "issue.WRONG_PORT_DIRECTION":
    'A conexão "{edge}" deve ligar uma porta de saída a uma porta de entrada.',
  "issue.INCOMPATIBLE_PORT_KINDS":
    'A conexão "{edge}" liga uma porta de "{sourceKind}" a uma porta de "{targetKind}".',
  "issue.CYCLE_DETECTED": "A arquitetura contém um ciclo de dependências: {cycle}.",
  "issue.UNKNOWN_STEP_NODE":
    'O passo {step} da classe de requisição "{class}" aponta para o nó desconhecido "{node}".',
  "issue.ENTRY_NOT_REACHABLE":
    'A classe de requisição "{class}" começa em "{node}", que nenhum gerador de tráfego alcança.',
  "issue.PATH_NOT_CONNECTED":
    'A classe de requisição "{class}" chega a "{node}" no passo {step}, mas nenhum passo anterior está conectado a ele.',
  "issue.NO_REQUEST_CLASS":
    "Adicione ao menos uma classe de requisição descrevendo o caminho de uma requisição.",
  "issue.EMPTY_REQUEST_CLASS": 'A classe de requisição "{class}" não tem passos.',
  "issue.NO_WORKLOAD":
    "Crie uma carga de trabalho para descrever o tráfego que chega à arquitetura.",
  "issue.INVALID_WORKLOAD": "{detail}",
  "issue.INVALID_WORKLOAD.SPIKE_OUTLIVES_WORKLOAD":
    "O pico deve terminar antes do fim da carga de trabalho.",
  "issue.INVALID_WORKLOAD.BURST_LONGER_THAN_PERIOD":
    "Uma rajada não pode durar mais que o seu período.",
  "issue.INVALID_WORKLOAD.REPEATED_CLASS_IN_MIX":
    "Cada classe de requisição pode aparecer só uma vez na mistura.",
  "issue.UNKNOWN_REQUEST_CLASS_IN_MIX":
    'A carga de trabalho mistura a classe de requisição desconhecida "{id}".',
  "issue.FILE_TOO_LARGE": "O arquivo é maior que o limite de {megabytes} MB.",
  "issue.NOT_JSON": "O arquivo não é um JSON válido.",
  "issue.LIMIT_EXCEEDED.nodes":
    "O arquivo tem {count} componentes, mais que o limite de {maximum}.",
  "issue.LIMIT_EXCEEDED.edges": "O arquivo tem {count} conexões, mais que o limite de {maximum}.",
  "issue.LIMIT_EXCEEDED.request-classes":
    "O arquivo tem {count} classes de requisição, mais que o limite de {maximum}.",
  "issue.LIMIT_EXCEEDED.interventions":
    "O arquivo tem {count} intervenções, mais que o limite de {maximum}.",
  "issue.LIMIT_EXCEEDED.steps":
    "O arquivo tem {count} passos em {context}, mais que o limite de {maximum}.",
  "issue.UNSUPPORTED_SCHEMA_VERSION.not-an-object": "O arquivo de projeto deve ser um objeto JSON.",
  "issue.UNSUPPORTED_SCHEMA_VERSION.invalid":
    "O arquivo de projeto não tem uma versão de schema válida.",
  "issue.UNSUPPORTED_SCHEMA_VERSION.newer":
    "O arquivo de projeto usa a versão de schema {fileVersion}, mais nova que a versão suportada {supportedVersion}.",
  "issue.UNSUPPORTED_SCHEMA_VERSION.no-migration":
    "Não há migração disponível a partir da versão de schema {fileVersion}.",
  "connection.UNKNOWN_NODE": "Um dos nós que você está conectando não existe mais.",
  "connection.SELF_CONNECTION":
    '"{node}" não pode ser conectado a si mesmo. Conecte-o a outro componente.',
  "connection.UNKNOWN_PORT": "Inicie a conexão a partir de uma porta de um componente registrado.",
  "connection.WRONG_PORT_DIRECTION":
    "As conexões vão de uma porta de saída para uma porta de entrada. Comece em uma saída e termine em uma entrada.",
  "connection.INCOMPATIBLE_PORT_KINDS":
    '"{sourcePort}" em "{sourceNode}" envia tráfego de {sourceKind}, mas "{targetPort}" em "{targetNode}" recebe tráfego de {targetKind}. Conecte portas do mesmo tipo.',
  "connection.DUPLICATE_CONNECTION": "Essas duas portas já estão conectadas.",
  "connection.WOULD_CREATE_CYCLE":
    "Essa conexão criaria um ciclo de dependências ({cycle}). Remova antes uma conexão do ciclo.",
  "validation.none": "Nenhum problema encontrado. O projeto pode ser exportado.",
  "validation.summary": {
    one: "{count} item a corrigir antes que este projeto possa ser exportado ou simulado:",
    other: "{count} itens a corrigir antes que este projeto possa ser exportado ou simulado:",
  },
  "validation.listLabel": "Problemas de validação",
  "validation.subject.edge": "Conexão",
  "validation.subject.workload": "Carga de trabalho",
  "projectFile.groupLabel": "Arquivo de projeto",
  "projectFile.new": "Novo projeto",
  "projectFile.export": "Exportar",
  "projectFile.import": "Importar",
  "projectFile.importInput": "Arquivo de projeto a importar",
  "projectFile.exported": "Projeto exportado.",
  "projectFile.imported": '"{name}" importado.',
  "projectFile.exportFailed":
    "O projeto não está completo o bastante para ser exportado. Corrija os problemas listados e tente de novo.",
  "projectFile.importFailed": "Não foi possível importar o arquivo.",
  "projectFile.importTooLarge": "O arquivo é grande demais para ser importado.",
  "projectFile.importLimit": "O limite é {megabytes} MB.",
  "projectFile.unexpected": "Algo deu errado.",
  "banner.more": "…e mais {count}.",
  "confirm.cancel": "Cancelar",
  "confirm.delete": "Excluir",
  "confirm.canUndo": "Você pode desfazer isso.",
  "confirm.deleteNodes.titleOne": "Excluir o componente?",
  "confirm.deleteNodes.titleMany": "Excluir os componentes?",
  "confirm.deleteNodes.subjectOne": '"{name}" será excluído.',
  "confirm.deleteNodes.subjectMany": "{count} componentes serão excluídos.",
  "confirm.deleteNodes.alongside": "Isso também remove {items}.",
  "confirm.deleteNodes.connections": { one: "{count} conexão", other: "{count} conexões" },
  "confirm.deleteNodes.steps": {
    one: "{count} passo de requisição",
    other: "{count} passos de requisição",
  },
  "confirm.deleteNodes.nested": {
    one: "{count} componente aninhado permanece no canvas, fora do servidor.",
    other: "{count} componentes aninhados permanecem no canvas, fora do servidor.",
  },
  "confirm.deleteEdge.title": "Excluir a conexão?",
  "confirm.deleteEdge.message": "A conexão será excluída. Você pode desfazer isso.",
  "confirm.deleteClass.title": "Excluir a classe de requisição?",
  "confirm.deleteClass.message":
    '"{name}" e o seu caminho serão excluídos, e ela sairá da mistura da carga de trabalho. Você pode desfazer isso.',
  "confirm.deleteProject.title": "Excluir este projeto?",
  "confirm.deleteProject.message":
    "O projeto atual será excluído deste navegador e um novo projeto vazio será iniciado. Exporte-o antes se quiser manter uma cópia. Isso não pode ser desfeito.",
  "confirm.deleteProject.confirm": "Excluir projeto",
  "confirm.replaceProject.title": "Substituir o projeto atual?",
  "confirm.replaceProject.message":
    'Importar "{name}" substitui o projeto em que você está trabalhando. Exporte o atual antes se quiser mantê-lo. Isso não pode ser desfeito.',
  "confirm.replaceProject.confirm": "Substituir projeto",
};

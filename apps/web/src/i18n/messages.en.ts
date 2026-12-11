import type { PluralMessage } from "./i18n.types";

/**
 * English is the source of truth: the keys and the parameters of every message come from this
 * object. Placeholders are written `{name}`. A plural message needs `{count}`.
 */
export const en = {
  "app.name": "ScaleLab",
  "shell.region.palette": "Component palette",
  "shell.region.canvas": "Architecture canvas",
  "shell.region.inspector": "Inspector",
  "shell.region.analysis": "Analysis panel",
  "language.label": "Language",
  "language.option.en": "English",
  "language.option.pt-BR": "Português (Brasil)",
  "theme.label": "Theme",
  "theme.option.system": "System",
  "theme.option.light": "Light",
  "theme.option.dark": "Dark",
  "component.traffic-generator.name": "Traffic generator",
  "component.traffic-generator.description":
    "Origin of the simulated requests, driven by the scenario workload.",
  "component.physical-server.name": "Physical server",
  "component.physical-server.description":
    "A machine whose CPU, memory, disk and network are shared by the nodes nested in it.",
  "component.application-server.name": "Application server",
  "component.application-server.description":
    "Runs business logic on replicated instances and calls its dependencies.",
  "component.load-balancer.name": "Load balancer",
  "component.load-balancer.description":
    "Spreads requests across the replicas of the next component.",
  "component.sql-database.name": "SQL database",
  "component.sql-database.description":
    "Relational database with a bounded connection pool, CPU and disk IOPS.",
  "component.cache.name": "Cache",
  "component.cache.description":
    "In-memory cache whose hit ratio follows from popularity, size, memory and TTL.",
  "component.message-queue.name": "Message queue",
  "component.message-queue.description":
    "Bounded queue that decouples publishers from the workers consuming messages.",
  "component.worker.name": "Worker",
  "component.worker.description":
    "Consumes messages from a queue and runs the asynchronous job behind them.",
  "port.requests": "Requests",
  "port.downstream-requests": "Downstream requests",
  "port.queries": "Queries",
  "port.cache-lookups": "Cache lookups",
  "port.publish": "Published messages",
  "port.lookups": "Lookups",
  "port.deliver": "Delivered messages",
  "port.jobs": "Jobs",
  "port.balanced-requests": "Balanced requests",
  "category.traffic": "Traffic",
  "category.compute": "Compute",
  "category.networking": "Networking",
  "category.storage": "Storage",
  "category.messaging": "Messaging",
  "category.infrastructure": "Infrastructure",
  "portKind.request": "request",
  "portKind.sql": "SQL query",
  "portKind.cache": "cache lookup",
  "portKind.message": "message",
  "common.dismiss": "Dismiss",
  "node.notSimulatable": "Not simulatable yet",
  "node.ariaLabel": "{name}, {type}",
  "node.meta": "{type} · {category}",
  "node.portLabel": "{name} ({kind})",
  "node.handleLabel.input": "input port: {name}",
  "node.handleLabel.output": "output port: {name}",
  "host.nested": { one: "{count} nested component", other: "{count} nested components" },
  "host.ariaLabel": "{name}, {type}, {nested}",
  "palette.searchLabel": "Search components",
  "palette.categoryLabel": "Category",
  "palette.allCategories": "All categories",
  "palette.noMatch": "No components match your search.",
  "palette.listLabel": "Components",
  "palette.add": "Add to canvas",
  "palette.addLabel": "Add {name} to the canvas",
  "canvas.minimap": "Diagram overview",
  "canvas.notice.title": "Cannot connect.",
  "canvas.aria.nodeDescription":
    "Press enter or space to select a node. You can then use the arrow keys to move the node around. Press delete to remove it and escape to cancel.",
  "canvas.aria.nodeDescriptionKeyboardDisabled":
    "Press enter or space to select a node. Press delete to remove it and escape to cancel.",
  "canvas.aria.edgeDescription":
    "Press enter or space to select an edge. You can then press delete to remove it or escape to cancel.",
  "canvas.aria.controls": "Control Panel",
  "canvas.aria.zoomIn": "Zoom In",
  "canvas.aria.zoomOut": "Zoom Out",
  "canvas.aria.fitView": "Fit View",
  "canvas.aria.interactive": "Toggle Interactivity",
  "canvas.aria.minimap": "Mini Map",
  "canvas.aria.handle": "Handle",
  "issue.DUPLICATE_ID.node": 'The node identifier "{id}" is used more than once.',
  "issue.DUPLICATE_ID.edge": 'The connection identifier "{id}" is used more than once.',
  "issue.DUPLICATE_ID.system": 'The system identifier "{id}" is used more than once.',
  "issue.DUPLICATE_ID.request-class": 'The request class identifier "{id}" is used more than once.',
  "issue.UNKNOWN_COMPONENT_TYPE": 'Node "{node}" uses the unknown component type "{type}".',
  "issue.INVALID_NODE_CONFIG": 'Node "{node}": {detail}',
  "issue.UNKNOWN_HOST": 'Node "{node}" is nested in the unknown host "{host}".',
  "issue.INVALID_HOST":
    'Node "{node}" can only be nested in an infrastructure node such as a physical server.',
  "issue.UNKNOWN_SYSTEM": 'Node "{node}" belongs to the unknown system "{system}".',
  "issue.UNKNOWN_EDGE_NODE.start": 'Connection "{edge}" starts at the unknown node "{node}".',
  "issue.UNKNOWN_EDGE_NODE.end": 'Connection "{edge}" ends at the unknown node "{node}".',
  "issue.UNKNOWN_PORT": 'Connection "{edge}" uses the unknown port "{port}" on "{node}".',
  "issue.WRONG_PORT_DIRECTION": 'Connection "{edge}" must connect an output port to an input port.',
  "issue.INCOMPATIBLE_PORT_KINDS":
    'Connection "{edge}" connects a "{sourceKind}" port to a "{targetKind}" port.',
  "issue.CYCLE_DETECTED": "The architecture contains a dependency cycle: {cycle}.",
  "issue.UNKNOWN_STEP_NODE":
    'Request class "{class}" step {step} targets the unknown node "{node}".',
  "issue.ENTRY_NOT_REACHABLE":
    'Request class "{class}" starts at "{node}", which no traffic generator reaches.',
  "issue.PATH_NOT_CONNECTED":
    'Request class "{class}" reaches "{node}" at step {step}, but no earlier step is connected to it.',
  "issue.NO_REQUEST_CLASS": "Add at least one request class describing the path of a request.",
  "issue.EMPTY_REQUEST_CLASS": 'Request class "{class}" has no steps.',
  "issue.NO_WORKLOAD": "Create a workload to describe the traffic that reaches the architecture.",
  "issue.INVALID_WORKLOAD": "{detail}",
  "issue.INVALID_WORKLOAD.SPIKE_OUTLIVES_WORKLOAD": "The spike must end before the workload does.",
  "issue.INVALID_WORKLOAD.BURST_LONGER_THAN_PERIOD": "A burst cannot last longer than its period.",
  "issue.INVALID_WORKLOAD.REPEATED_CLASS_IN_MIX":
    "Each request class may appear only once in the mix.",
  "issue.UNKNOWN_REQUEST_CLASS_IN_MIX": 'The workload mixes the unknown request class "{id}".',
  "issue.FILE_TOO_LARGE": "The file is larger than the limit of {megabytes} MB.",
  "issue.NOT_JSON": "The file is not valid JSON.",
  "issue.LIMIT_EXCEEDED.nodes":
    "The file has {count} components, more than the limit of {maximum}.",
  "issue.LIMIT_EXCEEDED.edges":
    "The file has {count} connections, more than the limit of {maximum}.",
  "issue.LIMIT_EXCEEDED.request-classes":
    "The file has {count} request classes, more than the limit of {maximum}.",
  "issue.LIMIT_EXCEEDED.interventions":
    "The file has {count} interventions, more than the limit of {maximum}.",
  "issue.LIMIT_EXCEEDED.steps":
    "The file has {count} steps in {context}, more than the limit of {maximum}.",
  "issue.UNSUPPORTED_SCHEMA_VERSION.not-an-object": "The project file must be a JSON object.",
  "issue.UNSUPPORTED_SCHEMA_VERSION.invalid": "The project file has no valid schema version.",
  "issue.UNSUPPORTED_SCHEMA_VERSION.newer":
    "The project file uses schema version {fileVersion}, newer than the supported version {supportedVersion}.",
  "issue.UNSUPPORTED_SCHEMA_VERSION.no-migration":
    "No migration is available from schema version {fileVersion}.",
  "connection.UNKNOWN_NODE": "One of the nodes you are connecting no longer exists.",
  "connection.SELF_CONNECTION":
    '"{node}" cannot be connected to itself. Connect it to a different component.',
  "connection.UNKNOWN_PORT": "Start the connection from a port of a registered component.",
  "connection.WRONG_PORT_DIRECTION":
    "Connections go from an output port to an input port. Start from an output and end at an input.",
  "connection.INCOMPATIBLE_PORT_KINDS":
    '"{sourcePort}" on "{sourceNode}" sends {sourceKind} traffic, but "{targetPort}" on "{targetNode}" receives {targetKind} traffic. Connect ports of the same kind.',
  "connection.DUPLICATE_CONNECTION": "These two ports are already connected.",
  "connection.WOULD_CREATE_CYCLE":
    "This connection would create a dependency cycle ({cycle}). Remove a connection in the loop first.",
  "validation.none": "No problems found. The project can be exported.",
  "validation.summary": {
    one: "{count} thing to fix before this project can be exported or simulated:",
    other: "{count} things to fix before this project can be exported or simulated:",
  },
  "validation.listLabel": "Validation problems",
  "validation.subject.edge": "Connection",
  "validation.subject.workload": "Workload",
  "projectFile.groupLabel": "Project file",
  "projectFile.new": "New project",
  "projectFile.export": "Export",
  "projectFile.import": "Import",
  "projectFile.importInput": "Project file to import",
  "projectFile.exported": "Project exported.",
  "projectFile.imported": 'Imported "{name}".',
  "projectFile.exportFailed":
    "The project is not complete enough to export. Fix the listed problems and try again.",
  "projectFile.importFailed": "The file could not be imported.",
  "projectFile.importTooLarge": "The file is too large to import.",
  "projectFile.importLimit": "The limit is {megabytes} MB.",
  "projectFile.unexpected": "Something went wrong.",
  "banner.more": "…and {count} more.",
  "confirm.cancel": "Cancel",
  "confirm.delete": "Delete",
  "confirm.canUndo": "You can undo this.",
  "confirm.deleteNodes.titleOne": "Delete component?",
  "confirm.deleteNodes.titleMany": "Delete components?",
  "confirm.deleteNodes.subjectOne": '"{name}" will be deleted.',
  "confirm.deleteNodes.subjectMany": "{count} components will be deleted.",
  "confirm.deleteNodes.alongside": "This also removes {items}.",
  "confirm.deleteNodes.connections": { one: "{count} connection", other: "{count} connections" },
  "confirm.deleteNodes.steps": { one: "{count} request step", other: "{count} request steps" },
  "confirm.deleteNodes.nested": {
    one: "{count} nested component stays on the canvas, outside the server.",
    other: "{count} nested components stay on the canvas, outside the server.",
  },
  "confirm.deleteEdge.title": "Delete connection?",
  "confirm.deleteEdge.message": "The connection will be deleted. You can undo this.",
  "confirm.deleteClass.title": "Delete request class?",
  "confirm.deleteClass.message":
    '"{name}" and its path will be deleted, and it will leave the workload mix. You can undo this.',
  "confirm.deleteProject.title": "Delete this project?",
  "confirm.deleteProject.message":
    "The current project will be deleted from this browser and a new empty one will start. Export it first if you want to keep a copy. This cannot be undone.",
  "confirm.deleteProject.confirm": "Delete project",
  "confirm.replaceProject.title": "Replace the current project?",
  "confirm.replaceProject.message":
    'Importing "{name}" replaces the project you are working on. Export the current one first if you want to keep it. This cannot be undone.',
  "confirm.replaceProject.confirm": "Replace project",
} as const satisfies Readonly<Record<string, string | PluralMessage>>;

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
} as const satisfies Readonly<Record<string, string | PluralMessage>>;

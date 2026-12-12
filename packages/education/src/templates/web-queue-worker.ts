import { defineArchitectureTemplate } from "@scalelab/application";
import { constantWorkload, edge, node, positionsOf, step, type NodeSpec } from "./builders";

const nodes: readonly NodeSpec[] = [
  { id: "users", type: "traffic-generator", name: "Users", config: {}, x: 0, y: 100 },
  {
    id: "web",
    type: "application-server",
    name: "Web front end",
    config: {
      replicas: 2,
      coresPerReplica: 2,
      maxConcurrencyPerReplica: 100,
      maxQueueLengthPerReplica: 200,
    },
    x: 280,
    y: 100,
    systems: ["front"],
  },
  {
    id: "queue",
    type: "message-queue",
    name: "Job queue",
    config: { maxMessages: 10_000, retentionMs: 3_600_000 },
    x: 560,
    y: 100,
    systems: ["back"],
  },
  {
    id: "worker",
    type: "worker",
    name: "Worker",
    config: { replicas: 3, coresPerReplica: 2, concurrencyPerReplica: 4 },
    x: 840,
    y: 100,
    systems: ["back"],
  },
];

/** The web-queue-worker style: the slow work leaves the request and goes through a queue. */
export const webQueueWorkerTemplate = defineArchitectureTemplate({
  id: "web-queue-worker",
  version: 1,
  title: { en: "Web, queue and worker", "pt-BR": "Web, fila e worker" },
  summary: {
    en: "The web front end answers at once and leaves the slow work to workers, through a queue that absorbs the bursts.",
    "pt-BR":
      "O front end web responde na hora e deixa o trabalho lento para os workers, por uma fila que absorve os picos.",
  },
  learningGoals: [
    {
      en: "See the queue grow during a burst and drain afterwards, while the front end stays fast.",
      "pt-BR":
        "Ver a fila crescer durante um pico e esvaziar depois, enquanto o front end segue rápido.",
    },
    {
      en: "Find out how many workers the steady load needs, and what a full queue does.",
      "pt-BR": "Descobrir quantos workers a carga constante exige, e o que uma fila cheia faz.",
    },
  ],
  draft: {
    name: "Web, queue and worker",
    architecture: {
      name: "Web, queue and worker",
      systems: [
        { id: "front", name: "Front end" },
        { id: "back", name: "Background processing" },
      ],
      nodes: nodes.map(node),
      edges: [
        edge("e1", ["users", "requests"], ["web", "requests"]),
        edge("e2", ["web", "publish"], ["queue", "publish"]),
        edge("e3", ["queue", "deliver"], ["worker", "jobs"]),
      ],
    },
    requestClasses: [
      {
        id: "upload",
        name: "Upload",
        clientTimeoutMs: 5000,
        steps: [step("web", 6), step("queue", 1), step("worker", 120)],
      },
    ],
    workload: constantWorkload("upload", 30),
    seed: 1,
    interventions: [],
    layout: positionsOf(nodes),
  },
});

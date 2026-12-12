import { DEFAULT_COST_ASSUMPTIONS } from "@scalelab/application";
import { defineChallenge } from "./challenge";
import { edge, node, positionsOf, step, type NodeSpec } from "../templates/builders";

const nodes: readonly NodeSpec[] = [
  { id: "readers", type: "traffic-generator", name: "Readers", config: {}, x: 0, y: 80 },
  {
    id: "blog",
    type: "application-server",
    name: "Blog",
    config: {
      replicas: 1,
      coresPerReplica: 1,
      maxConcurrencyPerReplica: 50,
      maxQueueLengthPerReplica: 100,
    },
    x: 300,
    y: 80,
    systems: ["blog"],
  },
  {
    id: "db",
    type: "sql-database",
    name: "Database",
    config: { maxConnections: 10, cpuCores: 1, diskIops: 3000, storageBytes: 10_737_418_240 },
    x: 600,
    y: 80,
    systems: ["blog"],
  },
];

/**
 * A personal blog that is quiet most of the month, until one post is shared widely. The server
 * starts too small for the afternoon the post goes viral, and the budget is too small to answer
 * by buying everything twice.
 */
export const homeBlogChallenge = defineChallenge({
  id: "home-blog",
  version: 1,
  title: { en: "Home blog", "pt-BR": "Blog caseiro" },
  story: {
    en: "Your blog is read by a few friends, on one small server. Then a post is shared on a popular forum and traffic quadruples for a while. Keep readers served and the pages fast, without spending more than the budget allows.",
    "pt-BR":
      "Seu blog é lido por alguns amigos, em um servidor pequeno. Então um post é compartilhado em um fórum popular e o tráfego quadruplica por um tempo. Mantenha os leitores atendidos e as páginas rápidas, sem gastar mais que o orçamento permite.",
  },
  scenario: {
    name: "Home blog",
    architecture: {
      name: "Home blog",
      systems: [{ id: "blog", name: "Blog" }],
      nodes: nodes.map(node),
      edges: [
        edge("e1", ["readers", "requests"], ["blog", "requests"]),
        edge("e2", ["blog", "queries"], ["db", "queries"]),
      ],
    },
    requestClasses: [
      {
        id: "read-post",
        name: "Read a post",
        clientTimeoutMs: 1500,
        steps: [step("blog", 12), step("db", 6, { queryType: "point-read", diskIops: 1 })],
      },
    ],
    workload: {
      profile: {
        kind: "spike",
        baseRequestsPerSecond: 20,
        peakRequestsPerSecond: 90,
        spikeStartMs: 20_000,
        spikeDurationMs: 20_000,
      },
      durationMs: 60_000,
      classMix: [{ requestClassId: "read-post", weight: 1 }],
      arrivalModel: "poisson",
    },
    seed: 11,
    interventions: [],
    layout: positionsOf(nodes),
  },
  objectives: {
    kind: "all",
    id: "home-blog-goal",
    name: "Home blog goal",
    parts: [
      {
        kind: "objective",
        id: "p95",
        name: "95% of pages in 500 ms",
        metric: "latency-p95-ms",
        target: 500,
      },
      {
        kind: "objective",
        id: "errors",
        name: "At most 2% errors",
        metric: "error-ratio",
        target: 0.02,
      },
    ],
  },
  budget: { limit: 160, currency: "USD" },
  costSettings: {
    catalogId: "aws-us-east-1",
    region: "us-east-1",
    assumptions: {
      ...DEFAULT_COST_ASSUMPTIONS,
      bytesPerResponse: 4 * 1024,
      includedIops: 3000,
      // A quiet month with one busy day: the traffic out and the busy share follow it.
      loadProfile: [
        { shareOfPeriod: 0.95, loadFraction: 0.15 },
        { shareOfPeriod: 0.05, loadFraction: 1 },
      ],
    },
  },
  hints: [
    {
      en: "Look at the utilization of each component when the post goes viral: which one saturates first?",
      "pt-BR": "Olhe a utilização de cada componente quando o post viraliza: qual satura primeiro?",
    },
    {
      en: "Cores are paid for the whole month, and the busy afternoon lasts a few hours: do not buy everything twice.",
      "pt-BR":
        "Os núcleos são pagos pelo mês inteiro e a tarde movimentada dura poucas horas: não compre tudo em dobro.",
    },
    {
      en: "The page costs 12 ms of CPU on the blog and 6 ms on the database: the blog is the one that runs out first.",
      "pt-BR":
        "A página custa 12 ms de CPU no blog e 6 ms no banco: o blog é o que acaba primeiro.",
    },
  ],
});

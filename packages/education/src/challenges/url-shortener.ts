import { DEFAULT_COST_ASSUMPTIONS } from "@scalelab/application";
import { edge, node, positionsOf, step, type NodeSpec } from "../templates/builders";
import { defineChallenge } from "./challenge";

const nodes: readonly NodeSpec[] = [
  { id: "clients", type: "traffic-generator", name: "Clients", config: {}, x: 0, y: 100 },
  {
    id: "api",
    type: "application-server",
    name: "Shortener API",
    config: {
      replicas: 2,
      coresPerReplica: 1,
      maxConcurrencyPerReplica: 100,
      maxQueueLengthPerReplica: 200,
    },
    x: 300,
    y: 100,
    systems: ["shortener"],
  },
  {
    id: "db",
    type: "sql-database",
    name: "Links database",
    config: { maxConnections: 40, cpuCores: 2, diskIops: 3000, storageBytes: 21_474_836_480 },
    x: 600,
    y: 100,
    systems: ["shortener"],
  },
];

/**
 * A link shortener: almost every request follows a short link, a few create one. The links that
 * people follow are few and popular, which is what a cache is for; the database that starts
 * alone cannot keep up with the reads, and a bigger database does not fit the budget.
 */
export const urlShortenerChallenge = defineChallenge({
  id: "url-shortener",
  version: 1,
  title: { en: "URL shortener", "pt-BR": "Encurtador de URL" },
  story: {
    en: "Your link shortener went public. Nineteen of every twenty requests follow a short link and one creates it, and a few links are far more popular than the rest. Every redirect has to be fast and almost none may fail, on a budget that does not allow a much bigger database.",
    "pt-BR":
      "Seu encurtador de links ficou público. Dezenove de cada vinte requisições seguem um link curto e uma o cria, e poucos links são muito mais populares que os demais. Todo redirecionamento precisa ser rápido e quase nenhum pode falhar, com um orçamento que não permite um banco muito maior.",
  },
  scenario: {
    name: "URL shortener",
    architecture: {
      name: "URL shortener",
      systems: [{ id: "shortener", name: "Shortener" }],
      nodes: nodes.map(node),
      edges: [
        edge("e1", ["clients", "requests"], ["api", "requests"]),
        edge("e2", ["api", "queries"], ["db", "queries"]),
      ],
    },
    requestClasses: [
      {
        id: "redirect",
        name: "Follow a short link",
        clientTimeoutMs: 1000,
        steps: [step("api", 2), step("db", 4, { queryType: "point-read", diskIops: 1 })],
      },
      {
        id: "create",
        name: "Create a short link",
        clientTimeoutMs: 2000,
        steps: [step("api", 3), step("db", 8, { queryType: "write", diskIops: 2 })],
      },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: 600 },
      durationMs: 60_000,
      classMix: [
        { requestClassId: "redirect", weight: 19 },
        { requestClassId: "create", weight: 1 },
      ],
      arrivalModel: "poisson",
    },
    seed: 21,
    interventions: [],
    layout: positionsOf(nodes),
  },
  objectives: {
    kind: "all",
    id: "url-shortener-goal",
    name: "URL shortener goal",
    parts: [
      {
        kind: "objective",
        id: "p95",
        name: "95% of requests in 150 ms",
        metric: "latency-p95-ms",
        target: 150,
      },
      {
        kind: "objective",
        id: "errors",
        name: "At most 0.5% errors",
        metric: "error-ratio",
        target: 0.005,
      },
    ],
  },
  budget: { limit: 260, currency: "USD" },
  costSettings: {
    catalogId: "aws-us-east-1",
    region: "us-east-1",
    assumptions: {
      ...DEFAULT_COST_ASSUMPTIONS,
      // A redirect is a few hundred bytes: the answer is a header, not a page.
      bytesPerResponse: 512,
      includedIops: 3000,
      loadProfile: [
        { shareOfPeriod: 0.7, loadFraction: 0.3 },
        { shareOfPeriod: 0.3, loadFraction: 1 },
      ],
    },
  },
  hints: [
    {
      en: "Find the component that saturates under 600 requests per second, and read what each request asks of it.",
      "pt-BR":
        "Ache o componente que satura com 600 requisições por segundo e leia o que cada requisição pede dele.",
    },
    {
      en: "Most requests read the same few links: add a cache between the API and the database, and make the redirect class ask it first.",
      "pt-BR":
        "A maioria das requisições lê os mesmos poucos links: ponha um cache entre a API e o banco e faça a classe de redirecionamento perguntar a ele primeiro.",
    },
    {
      en: "A cache holds what it can: compare its size with the number of distinct links that people follow.",
      "pt-BR":
        "Um cache guarda o que couber: compare o tamanho dele com o número de links distintos que as pessoas seguem.",
    },
  ],
});

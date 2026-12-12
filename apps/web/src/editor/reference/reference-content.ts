/** A text in the two languages of the interface. */
export interface Bilingual {
  readonly en: string;
  readonly "pt-BR": string;
}

const both = (en: string, ptBr: string): Bilingual => ({ en, "pt-BR": ptBr });

/** How sure a figure is, as the interface names it. */
export const FIGURE_KINDS = ["measured", "estimated", "approximate", "unavailable"] as const;
export type FigureKind = (typeof FIGURE_KINDS)[number];

export interface FigureKindEntry {
  readonly kind: FigureKind;
  readonly name: Bilingual;
  readonly meaning: Bilingual;
  readonly examples: Bilingual;
}

/** The four ways a figure can be given, so that none is mistaken for another. */
export const FIGURE_KIND_ENTRIES: readonly FigureKindEntry[] = [
  {
    kind: "measured",
    name: both("Measured (simulated)", "Medido (simulado)"),
    meaning: both(
      "Counted in a run: every request was simulated from start to end, and the figure comes from what happened.",
      "Contado em uma execução: cada requisição foi simulada do começo ao fim, e o valor vem do que aconteceu.",
    ),
    examples: both(
      "Latency percentiles of a run that simulated every request, the queues of components simulated one by one, traces.",
      "Percentis de latência de uma execução que simulou toda requisição, as filas dos componentes simulados um a um, os traces.",
    ),
  },
  {
    kind: "estimated",
    name: both("Estimated", "Estimado"),
    meaning: both(
      "Calculated by a model, not counted: the analytical model in steady state at the peak of the workload, or the fluid part of a hybrid run (averages only).",
      "Calculado por um modelo, não contado: o modelo analítico em regime estável no pico da carga, ou a parte fluida de uma execução híbrida (só médias).",
    ),
    examples: both(
      "The preview on the canvas, the evidence of the Advisor, the mean latency of fluid components, the expected queue of a fluid component.",
      "A prévia no canvas, as evidências do consultor, a latência média dos componentes fluidos, a fila esperada de um componente fluido.",
    ),
  },
  {
    kind: "approximate",
    name: both("Approximate", "Aproximado"),
    meaning: both(
      "Measured or estimated, but with a documented simplification that moves it from the exact value.",
      "Medido ou estimado, mas com uma simplificação documentada que o afasta do valor exato.",
    ),
    examples: both(
      "Percentiles (read from fixed latency buckets, off by less than a bucket), a cache added during a run in the fluid part (it warms up linearly), the work given to a component that turns discrete during a run (taken from the expected load of the last fluid step).",
      "Percentis (lidos de baldes fixos de latência, com erro menor que um balde), um cache adicionado durante a execução na parte fluida (esquenta de forma linear), o trabalho dado a um componente que passa a discreto durante a execução (vem da carga esperada do último passo fluido).",
    ),
  },
  {
    kind: "unavailable",
    name: both("Unavailable", "Indisponível"),
    meaning: both(
      "Not computed, and not replaced by a figure from somewhere else. Shown as unknown, never as zero or as met.",
      "Não calculado, e não substituído por um valor de outro lugar. Aparece como desconhecido, nunca como zero nem como cumprido.",
    ),
    examples: both(
      "Percentiles and traces of a run that has a fluid part, an objective that was not measured, a price the catalog does not have, a run that was stopped by a limit.",
      "Percentis e traces de uma execução que tem uma parte fluida, um objetivo que não foi medido, um preço que o catálogo não tem, uma execução interrompida por um limite.",
    ),
  },
];

export interface ReferenceSection {
  readonly id: string;
  readonly title: Bilingual;
  readonly summary: Bilingual;
  /** The formulas, one per line, as plain text. */
  readonly formulas: readonly Bilingual[];
  readonly assumptions: readonly Bilingual[];
  readonly limits: readonly Bilingual[];
  /** The kind of figure this model gives. */
  readonly gives: FigureKind;
}

export const REFERENCE_SECTIONS: readonly ReferenceSection[] = [
  {
    id: "analytical",
    gives: "estimated",
    title: both("Analytical engine", "Motor analítico"),
    summary: both(
      "A fast model of the architecture at the peak of the workload, in steady state. It gives the live preview and the evidence of the Advisor.",
      "Um modelo rápido da arquitetura no pico da carga de trabalho, em regime estável. Dá a prévia ao vivo e as evidências do consultor.",
    ),
    formulas: [
      both(
        "utilization = sum(rate x CPU ms) / 1000 / (replicas x cores)",
        "utilização = soma(taxa x ms de CPU) / 1000 / (réplicas x núcleos)",
      ),
      both(
        "M/M/c wait: Erlang C;  M/M/c/K when slots and queue are bounded",
        "espera M/M/c: Erlang C;  M/M/c/K quando slots e fila são limitados",
      ),
      both(
        "slots in use L = arrival rate x time a slot is held (Little's law)",
        "slots em uso L = taxa de chegada x tempo que o slot é mantido (lei de Little)",
      ),
      both(
        "host slowdown s = max(1, demand / capacity), for CPU, disk and network",
        "desaceleração do host s = max(1, demanda / capacidade), para CPU, disco e rede",
      ),
    ],
    assumptions: [
      both(
        "Poisson arrivals and exponential service times.",
        "Chegadas de Poisson e tempos de serviço exponenciais.",
      ),
      both(
        "The peak lasts for ever (steady state exists).",
        "O pico dura para sempre (o regime estável existe).",
      ),
    ],
    limits: [
      both(
        "A short peak saturates less than it predicts.",
        "Um pico curto satura menos do que ele prevê.",
      ),
      both(
        "Retries and timeouts add no load here; the event simulation does.",
        "Retentativas e tempos limite não somam carga aqui; a simulação de eventos soma.",
      ),
      both("Percentiles do not exist in it.", "Percentis não existem nele."),
    ],
  },
  {
    id: "discrete-event",
    gives: "measured",
    title: both("Discrete-event simulation", "Simulação de eventos discretos"),
    summary: both(
      "Simulates every request along the path of its class on a virtual clock, with queues, timeouts, retries, failures and recovery. The same input and seed always give the same result.",
      "Simula cada requisição pelo caminho da sua classe em um relógio virtual, com filas, tempos limite, retentativas, falhas e recuperação. A mesma entrada e a mesma semente dão sempre o mesmo resultado.",
    ),
    formulas: [
      both(
        "arrivals: Poisson process (exponential gaps) or evenly spaced",
        "chegadas: processo de Poisson (intervalos exponenciais) ou espaçadas igualmente",
      ),
      both(
        "percentile = linear interpolation inside the latency bucket where the cumulative count reaches p x total",
        "percentil = interpolação linear dentro do balde de latência onde a contagem acumulada atinge p x total",
      ),
      both(
        "use of a replica = capacity integral over the time it was part of its node",
        "uso de uma réplica = integral da capacidade sobre o tempo em que fez parte do nó",
      ),
    ],
    assumptions: [
      both(
        "Independent random streams per source, derived from the seed.",
        "Fluxos aleatórios independentes por fonte, derivados da semente.",
      ),
    ],
    limits: [
      both(
        "One run is one sample: compare with the same seed, or repeat with other seeds.",
        "Uma execução é uma amostra: compare com a mesma semente ou repita com outras sementes.",
      ),
      both(
        "Slower than the analytical model: a run that simulates every request is checked against a budget first.",
        "Mais lento que o modelo analítico: uma execução que simula toda requisição é conferida contra um orçamento antes.",
      ),
    ],
  },
  {
    id: "hybrid",
    gives: "approximate",
    title: both("Hybrid engine (fluid + events)", "Motor híbrido (fluido + eventos)"),
    summary: both(
      "Components that are busy (and their neighbors) are simulated request by request; the rest are a fluid of averages. It reaches traffic of a million requests per second as modeled load.",
      "Os componentes ocupados (e seus vizinhos) são simulados requisição a requisição; o resto é um fluido de médias. Chega a um milhão de requisições por segundo de carga modelada.",
    ),
    formulas: [
      both(
        "a component is simulated one by one from a utilization of 70% at the peak",
        "um componente é simulado um a um a partir de 70% de utilização no pico",
      ),
      both(
        "expected queue of a fluid component = rate x mean wait (Little's law)",
        "fila esperada de um componente fluido = taxa x espera média (lei de Little)",
      ),
      both(
        "cache added in the fluid part: fills linearly from 5% to 100% of its memory",
        "cache adicionado na parte fluida: enche de forma linear de 5% a 100% da memória",
      ),
    ],
    assumptions: [
      both(
        "Each step is in steady state, with no memory of the one before.",
        "Cada passo está em regime estável, sem memória do anterior.",
      ),
    ],
    limits: [
      both(
        "Only averages for the fluid part: no percentiles and no traces for it. Percentiles are given only when every request was simulated.",
        "Só médias na parte fluida: sem percentis nem traces. Os percentis só são dados quando toda requisição foi simulada.",
      ),
      both(
        "A component that turns discrete during a run starts from the expected load of the last fluid step, not from the real distribution.",
        "Um componente que passa a discreto durante a execução parte da carga esperada do último passo fluido, não da distribuição real.",
      ),
    ],
  },
  {
    id: "cache",
    gives: "approximate",
    title: both("Cache hit ratio", "Taxa de acerto do cache"),
    summary: both(
      "The hit ratio follows from how popular the keys are, how many fit in memory and how long they live; it is never typed in.",
      "A taxa de acerto vem de quão populares são as chaves, de quantas cabem na memória e de quanto tempo vivem; nunca é digitada.",
    ),
    formulas: [
      both(
        "popularity p_i proportional to i^-alpha (Zipf);  items that fit B = memory / item size",
        "popularidade p_i proporcional a i^-alfa (Zipf);  itens que cabem B = memória / tamanho do item",
      ),
      both(
        "hit ratio h = sum of p_i x (1 - e^(-lambda x p_i x tau)),  tau = min(t_c, TTL)",
        "taxa de acerto h = soma de p_i x (1 - e^(-lambda x p_i x tau)),  tau = min(t_c, TTL)",
      ),
    ],
    assumptions: [
      both(
        "Independent requests (no locality in time), LRU, popularity that does not change.",
        "Requisições independentes (sem localidade no tempo), LRU, popularidade que não muda.",
      ),
    ],
    limits: [
      both(
        "Real traffic has locality that makes the hit ratio higher; a write does not invalidate entries.",
        "O tráfego real tem localidade, que aumenta a taxa de acerto; uma escrita não invalida entradas.",
      ),
    ],
  },
  {
    id: "cost",
    gives: "estimated",
    title: both("Cost", "Custo"),
    summary: both(
      "What the architecture would cost for the period, from a price list with its source and date. It is an estimate from assumptions you can see and change, not a bill or a quote.",
      "O que a arquitetura custaria no período, a partir de uma lista de preços com fonte e data. É uma estimativa de premissas que você vê e muda, não uma fatura nem um orçamento.",
    ),
    formulas: [
      both(
        "compute = cores x hours x core price + GiB x hours x memory price (paid idle or busy)",
        "computação = núcleos x horas x preço do núcleo + GiB x horas x preço da memória (paga ociosa ou ocupada)",
      ),
      both(
        "storage = GiB x months x GiB-month price + (IOPS - included IOPS) x months x IOPS price",
        "armazenamento = GiB x meses x preço do GiB-mês + (IOPS - IOPS incluídos) x meses x preço do IOPS",
      ),
      both(
        "network = GiB sent out x price;  queue = messages x 3 billed requests x price per million",
        "rede = GiB enviados x preço;  fila = mensagens x 3 requisições cobradas x preço por milhão",
      ),
      both(
        "what flows (traffic, messages) follows the average of the load profile; what is provisioned does not",
        "o que flui (tráfego, mensagens) segue a média do perfil de carga; o que é provisionado, não",
      ),
    ],
    assumptions: [
      both(
        "One price per resource, in one currency, in one region.",
        "Um preço por recurso, em uma moeda, em uma região.",
      ),
    ],
    limits: [
      both(
        "No cheaper tiers or free allowances; a price the catalog does not have is left out and listed.",
        "Sem faixas mais baratas nem franquias gratuitas; um preço que o catálogo não tem fica de fora e é listado.",
      ),
    ],
  },
  {
    id: "objectives",
    gives: "unavailable",
    title: both("Objectives and challenges", "Objetivos e desafios"),
    summary: both(
      "An objective compares a measured figure with a target. A figure that was not measured leaves the objective unknown, and a challenge is passed only when every objective and the budget are met.",
      "Um objetivo compara um valor medido com uma meta. Um valor que não foi medido deixa o objetivo desconhecido, e um desafio só é cumprido quando todos os objetivos e o orçamento são cumpridos.",
    ),
    formulas: [
      both(
        "all: violated if one part is; unknown if none is violated and one is unknown",
        "all: violado se uma parte é; desconhecido se nenhuma é violada e uma é desconhecida",
      ),
      both(
        "a challenge is judged by simulating every request, with the prices of the challenge",
        "um desafio é julgado simulando toda requisição, com os preços do desafio",
      ),
    ],
    assumptions: [
      both(
        "The load, the seed and the request classes of a challenge are not the player's to change.",
        "A carga, a semente e as classes de requisição de um desafio não são de quem joga mudar.",
      ),
    ],
    limits: [
      both(
        "A run that was refused or stopped by a limit has no result and approves nothing; it is never swapped for a lighter one.",
        "Uma execução recusada ou interrompida por um limite não tem resultado e não aprova nada; nunca é trocada por uma mais leve.",
      ),
    ],
  },
];

/** Where the full reference is, for whoever wants every formula and its derivation. */
export const FULL_REFERENCE_PATH = "docs/mathematical-models/reference.md";

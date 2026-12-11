export interface ParticleOptions {
  /** The most particles alive at once. */
  readonly maxParticles: number;
  /** How long a particle takes to cross a connection, in real milliseconds. */
  readonly travelMs: number;
  /** Cap on the virtual-to-real speed used to pace spawning, which can be unbounded. */
  readonly maxSpeed: number;
}

export const DEFAULT_PARTICLE_OPTIONS: ParticleOptions = {
  maxParticles: 400,
  travelMs: 1200,
  maxSpeed: 1_000_000,
};

export interface Particle {
  readonly edgeId: string;
  /** 0 at the source, 1 at the target. */
  readonly progress: number;
}

/**
 * Particles that stand for requests crossing the connections. Purely visual and deterministic:
 * a connection spawns particles in proportion to its flow, and every particle stands for the
 * same number of requests (`requestsPerParticle`), which grows when the flow would exceed the
 * budget, so the animation samples the traffic instead of drawing all of it. It reads rates
 * and a speed and never touches the simulation: the animation cannot change a result.
 */
export class ParticleSystem {
  private live: { edgeId: string; ageMs: number }[] = [];
  private readonly carry = new Map<string, number>();
  private ratio = 1;
  private spawnedTotal = 0;
  private rates: Readonly<Record<string, number>> = {};
  private visualSpeed = 1;
  private readonly options: ParticleOptions;

  constructor(options: Partial<ParticleOptions> = {}) {
    this.options = { ...DEFAULT_PARTICLE_OPTIONS, ...options };
  }

  /** Requests per virtual second on each connection, and the virtual ms per real ms of playback. */
  setFlow(ratesPerSecond: Readonly<Record<string, number>>, speed: number): void {
    this.rates = ratesPerSecond;
    this.visualSpeed = Number.isFinite(speed)
      ? Math.min(Math.max(speed, 0), this.options.maxSpeed)
      : this.options.maxSpeed;
    const realRate =
      Object.values(ratesPerSecond).reduce((sum, rate) => sum + Math.max(0, rate), 0) *
      this.visualSpeed;
    // Particles alive in steady state = spawn rate x travel time, kept within the budget.
    this.ratio = Math.max(
      1,
      (realRate * (this.options.travelMs / 1000)) / this.options.maxParticles,
    );
  }

  /** Requests each particle stands for. */
  get requestsPerParticle(): number {
    return this.ratio;
  }

  /** Particles created since the start (or the last `clear`), alive or not. */
  get spawned(): number {
    return this.spawnedTotal;
  }

  get count(): number {
    return this.live.length;
  }

  advance(dtMs: number): void {
    const dt = Math.max(0, dtMs);
    for (const particle of this.live) {
      particle.ageMs += dt;
    }
    this.live = this.live.filter((particle) => particle.ageMs < this.options.travelMs);
    for (const [edgeId, rate] of Object.entries(this.rates)) {
      const owed =
        (this.carry.get(edgeId) ?? 0) +
        (Math.max(0, rate) * this.visualSpeed * (dt / 1000)) / this.ratio;
      const spawn = Math.floor(owed);
      this.carry.set(edgeId, owed - spawn);
      for (
        let index = 0;
        index < spawn && this.live.length < this.options.maxParticles;
        index += 1
      ) {
        // Spread what spawns in one step along the way it would have travelled meanwhile.
        this.live.push({ edgeId, ageMs: ((spawn - 1 - index) / spawn) * dt });
        this.spawnedTotal += 1;
      }
    }
  }

  particles(): readonly Particle[] {
    return this.live.map((particle) => ({
      edgeId: particle.edgeId,
      progress: Math.min(1, particle.ageMs / this.options.travelMs),
    }));
  }

  clear(): void {
    this.live = [];
    this.spawnedTotal = 0;
    this.carry.clear();
  }
}

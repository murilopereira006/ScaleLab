import { UINT32_MODULUS, createSplitMix32, hashText } from "./hash";

const TWO_POW_26 = 67_108_864;
const TWO_POW_53 = 9_007_199_254_740_992;

function rotateLeft(value: number, shift: number): number {
  return ((value << shift) | (value >>> (32 - shift))) >>> 0;
}

/**
 * A reproducible sequence of random numbers (xoshiro128**). It depends only on the seed and on
 * the stream name, never on how many other streams exist or in which order they were created.
 */
export class RandomStream {
  private state0: number;
  private state1: number;
  private state2: number;
  private state3: number;

  constructor(seed: number, name: string) {
    const expand = createSplitMix32((seed >>> 0) ^ Math.imul(hashText(name), 0x2545f491));
    this.state0 = expand();
    this.state1 = expand();
    this.state2 = expand();
    this.state3 = expand();
    if ((this.state0 | this.state1 | this.state2 | this.state3) === 0) {
      // The all-zero state is the one state xoshiro cannot leave.
      this.state0 = 1;
    }
  }

  /** Next unsigned 32-bit integer. */
  nextUint32(): number {
    const result = Math.imul(rotateLeft(Math.imul(this.state1, 5) >>> 0, 7), 9) >>> 0;
    const shifted = (this.state1 << 9) >>> 0;
    this.state2 = (this.state2 ^ this.state0) >>> 0;
    this.state3 = (this.state3 ^ this.state1) >>> 0;
    this.state1 = (this.state1 ^ this.state2) >>> 0;
    this.state0 = (this.state0 ^ this.state3) >>> 0;
    this.state2 = (this.state2 ^ shifted) >>> 0;
    this.state3 = rotateLeft(this.state3, 11);
    return result;
  }

  /** Uniform number in [0, 1) with 53 bits of precision. */
  nextFloat(): number {
    const high = this.nextUint32() >>> 5;
    const low = this.nextUint32() >>> 6;
    return (high * TWO_POW_26 + low) / TWO_POW_53;
  }

  /** Uniform integer in [0, maxExclusive). */
  nextInt(maxExclusive: number): number {
    if (!Number.isInteger(maxExclusive) || maxExclusive <= 0 || maxExclusive > UINT32_MODULUS) {
      throw new RangeError(
        `maxExclusive must be an integer in [1, 2^32], received ${maxExclusive}`,
      );
    }
    return Math.floor(this.nextFloat() * maxExclusive);
  }

  /** Exponentially distributed number with the given rate (mean 1 / rate). */
  nextExponential(rate: number): number {
    if (!(rate > 0) || !Number.isFinite(rate)) {
      throw new RangeError(`rate must be a positive, finite number, received ${rate}`);
    }
    // 1 - u lies in (0, 1], so the logarithm is always finite.
    return -Math.log(1 - this.nextFloat()) / rate;
  }

  /** Standard normal number (Box-Muller). */
  nextNormal(): number {
    const radius = Math.sqrt(-2 * Math.log(1 - this.nextFloat()));
    return radius * Math.cos(2 * Math.PI * this.nextFloat());
  }
}

/**
 * The independent random streams of one run. Naming a stream after its source (arrivals,
 * a node, a request class) keeps results comparable: changing the architecture does not
 * change the numbers the other sources draw.
 */
export class RandomStreams {
  private readonly streamsByName = new Map<string, RandomStream>();

  constructor(private readonly seed: number) {
    if (!Number.isInteger(seed) || seed < 0 || seed >= UINT32_MODULUS) {
      throw new RangeError(`The seed must be an unsigned 32-bit integer, received ${seed}`);
    }
  }

  /** The stream with this name. Asking again returns the same stream, in its current position. */
  stream(name: string): RandomStream {
    const existing = this.streamsByName.get(name);
    if (existing !== undefined) {
      return existing;
    }
    const created = new RandomStream(this.seed, name);
    this.streamsByName.set(name, created);
    return created;
  }
}

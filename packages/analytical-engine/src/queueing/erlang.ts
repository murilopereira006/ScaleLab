/**
 * Erlang B: the probability that an arrival finds all `servers` busy in a loss system (no
 * waiting room) offered `offeredLoad` erlangs. Computed with the stable recurrence
 * B(0) = 1, B(k) = a * B(k-1) / (k + a * B(k-1)), which never overflows.
 */
export function calculateErlangB(servers: number, offeredLoad: number): number {
  if (!Number.isInteger(servers) || servers < 0) {
    throw new RangeError(`servers must be a non-negative integer, received ${servers}`);
  }
  if (!(offeredLoad >= 0)) {
    throw new RangeError(`offeredLoad must be a non-negative number, received ${offeredLoad}`);
  }
  let blocking = 1;
  for (let count = 1; count <= servers; count += 1) {
    blocking = (offeredLoad * blocking) / (count + offeredLoad * blocking);
  }
  return blocking;
}

/**
 * Erlang C: the probability that an arrival has to wait in an M/M/c queue with unlimited waiting
 * room. Requires offeredLoad < servers (a stable queue).
 */
export function calculateErlangC(servers: number, offeredLoad: number): number {
  if (!(offeredLoad < servers)) {
    throw new RangeError("Erlang C needs an offered load below the number of servers");
  }
  if (offeredLoad === 0) {
    return 0;
  }
  const utilization = offeredLoad / servers;
  const blocking = calculateErlangB(servers, offeredLoad);
  return blocking / (1 - utilization * (1 - blocking));
}

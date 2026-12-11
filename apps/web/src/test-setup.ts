import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

/**
 * jsdom lacks the layout APIs React Flow measures with. These minimal test doubles let the
 * canvas mount; real layout behaviour is covered by the Playwright tests.
 */
class ResizeObserverDouble {
  observe = (): undefined => undefined;
  unobserve = (): undefined => undefined;
  disconnect = (): undefined => undefined;
}
globalThis.ResizeObserver = ResizeObserverDouble;

class DOMMatrixReadOnlyDouble {
  m22 = 1;
  constructor(transform?: string) {
    const scale = /scale\(([\d.]+)\)/.exec(transform ?? "")?.[1];
    this.m22 = scale === undefined ? 1 : Number(scale);
  }
}
globalThis.DOMMatrixReadOnly = DOMMatrixReadOnlyDouble as unknown as typeof DOMMatrixReadOnly;

afterEach(() => {
  cleanup();
});

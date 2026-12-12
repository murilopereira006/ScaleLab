import { TemplateRegistry } from "@scalelab/application";
import { cacheAsideTemplate } from "./cache-aside";
import { homeServerTemplate } from "./home-server";
import { simpleMonolithTemplate } from "./simple-monolith";
import { webQueueWorkerTemplate } from "./web-queue-worker";

export { cacheAsideTemplate, homeServerTemplate, simpleMonolithTemplate, webQueueWorkerTemplate };

/** The free templates: architectures to start from, with no goal and no grading. */
export const FREE_TEMPLATES = [
  simpleMonolithTemplate,
  webQueueWorkerTemplate,
  cacheAsideTemplate,
  homeServerTemplate,
] as const;

/** A registry with every template that comes with ScaleLab. */
export function createTemplateRegistry(): TemplateRegistry {
  const registry = new TemplateRegistry();
  for (const template of FREE_TEMPLATES) {
    registry.register(template);
  }
  return registry;
}

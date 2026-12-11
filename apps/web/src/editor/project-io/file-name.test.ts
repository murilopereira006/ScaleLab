import { describe, expect, it } from "vitest";
import { createExportFileName } from "./file-name";

describe("createExportFileName", () => {
  it.each([
    ["My Blog", "my-blog.scalelab.json"],
    ["  Café  da Manhã! ", "cafe-da-manha.scalelab.json"],
    ["../../etc/passwd", "etc-passwd.scalelab.json"],
    ["***", "project.scalelab.json"],
    ["", "project.scalelab.json"],
  ])("turns %j into %j", (name, expected) => {
    expect(createExportFileName(name)).toBe(expected);
  });
});

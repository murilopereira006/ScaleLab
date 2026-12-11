import { describeSchemaFields } from "@scalelab/application";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { SchemaForm } from "./SchemaForm";

const fields = describeSchemaFields(
  z.object({
    ttlMs: z.number().positive().nullable(),
    strategy: z.enum(["round-robin", "weighted"]),
  }),
);

describe("SchemaForm", () => {
  it("labels every input with its unit", () => {
    render(
      <SchemaForm
        fields={fields}
        texts={{ ttlMs: "300", strategy: "weighted" }}
        errors={{}}
        onTextChange={vi.fn()}
        onFieldBlur={vi.fn()}
      />,
    );

    expect(screen.getByRole("textbox", { name: "TTL (ms)" })).toBeDefined();
    expect(screen.getByRole("combobox", { name: "Strategy" })).toBeDefined();
  });

  it("reports edits and blurs by field key", () => {
    const onTextChange = vi.fn();
    const onFieldBlur = vi.fn();
    render(
      <SchemaForm
        fields={fields}
        texts={{ ttlMs: "300", strategy: "weighted" }}
        errors={{}}
        onTextChange={onTextChange}
        onFieldBlur={onFieldBlur}
      />,
    );
    const input = screen.getByRole("textbox", { name: "TTL (ms)" });

    fireEvent.change(input, { target: { value: "500" } });
    fireEvent.blur(input);

    expect(onTextChange).toHaveBeenCalledWith("ttlMs", "500");
    expect(onFieldBlur).toHaveBeenCalledWith("ttlMs");
  });

  it("connects an error message to its input for assistive technology", () => {
    render(
      <SchemaForm
        fields={fields}
        texts={{ ttlMs: "-1", strategy: "weighted" }}
        errors={{ ttlMs: "Too small" }}
        onTextChange={vi.fn()}
        onFieldBlur={vi.fn()}
      />,
    );

    const input = screen.getByRole("textbox", { name: "TTL (ms)" });

    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(
      screen.getByRole("textbox", { name: "TTL (ms)" }).getAttribute("aria-describedby"),
    ).toContain("error");
    expect(screen.getByText("Too small")).toBeDefined();
  });

  it("says when a component has no settings", () => {
    render(
      <SchemaForm
        fields={[]}
        texts={{}}
        errors={{}}
        onTextChange={vi.fn()}
        onFieldBlur={vi.fn()}
      />,
    );

    expect(screen.getByText("This component has no settings.")).toBeDefined();
  });
});

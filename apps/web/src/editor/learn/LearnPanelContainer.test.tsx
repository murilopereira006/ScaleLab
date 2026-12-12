import { createEmptyProjectDraft } from "@scalelab/application";
import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import { useDocumentStore } from "../state/document-store";
import { useUiStore } from "../state/ui-store";
import { LearnPanelContainer } from "./LearnPanelContainer";

describe("learn panel container", () => {
  beforeEach(() => {
    useDocumentStore.setState({ draft: createEmptyProjectDraft() });
    useUiStore.setState({ pendingConfirmation: null, learnChallengeId: null });
  });

  it("starts a template into an empty project at once, named in the language of the interface", () => {
    renderWithLocale(<LearnPanelContainer />, "pt-BR");
    fireEvent.click(screen.getByRole("button", { name: "Começar de Monólito simples" }));
    const { draft } = useDocumentStore.getState();
    expect(draft.name).toBe("Monólito simples");
    expect(draft.architecture.nodes.length).toBeGreaterThan(1);
  });

  it("asks before it replaces a project that has work in it", () => {
    useDocumentStore.setState({
      draft: {
        ...createEmptyProjectDraft("Mine"),
        requestClasses: [{ id: "r" as never, name: "r", steps: [], clientTimeoutMs: 1000 }],
      },
    });
    renderWithLocale(<LearnPanelContainer />, "en");
    fireEvent.click(screen.getByRole("button", { name: "Start from Simple monolith" }));
    expect(useDocumentStore.getState().draft.name).toBe("Mine");
    const pending = useUiStore.getState().pendingConfirmation;
    expect(pending?.title).toBe("Replace the project?");
    pending?.onConfirm();
    expect(useDocumentStore.getState().draft.name).toBe("Simple monolith");
  });

  it("starts a challenge with its objectives and its prices in the project", () => {
    renderWithLocale(<LearnPanelContainer />, "en");
    fireEvent.click(screen.getByRole("radio", { name: "Home blog" }));
    expect(screen.getByText("95th percentile latency up to 500 ms")).toBeTruthy();
    expect(screen.getByText("Requests that fail: at most 2%")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Start this challenge" }));
    const { draft } = useDocumentStore.getState();
    expect(draft.name).toBe("Home blog");
    expect(draft.slos).toHaveLength(1);
    expect(draft.costSettings?.catalogId).toBe("aws-us-east-1");
  });

  it("remembers the challenge that was open when the tab is left and visited again", () => {
    const { unmount } = renderWithLocale(<LearnPanelContainer />, "en");
    fireEvent.click(screen.getByRole("radio", { name: "URL shortener" }));
    unmount();
    renderWithLocale(<LearnPanelContainer />, "en");
    expect(screen.getByRole<HTMLInputElement>("radio", { name: "URL shortener" }).checked).toBe(
      true,
    );
  });

  it("judges a project whose load was changed without running anything", async () => {
    renderWithLocale(<LearnPanelContainer />, "en");
    fireEvent.click(screen.getByRole("radio", { name: "Home blog" }));
    fireEvent.click(screen.getByRole("button", { name: "Check my solution" }));
    // The empty project has none of the load of the challenge.
    expect((await screen.findByRole("alert")).textContent).toContain("cannot be judged");
  });
});

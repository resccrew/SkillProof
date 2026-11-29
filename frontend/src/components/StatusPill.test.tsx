import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n";
import { StatusPill } from "./StatusPill";

function renderPill(status: Parameters<typeof StatusPill>[0]["status"]) {
  return render(
    <I18nProvider>
      <StatusPill status={status} />
    </I18nProvider>,
  );
}

describe("StatusPill", () => {
  it("renders the Polish label and status class for a draft assessment", () => {
    renderPill("draft");
    const el = screen.getByText("Szkic");
    expect(el.closest(".status-pill")).toHaveClass("status-draft");
  });

  it("renders the Polish label and status class for a published assessment", () => {
    renderPill("published");
    expect(screen.getByText("Opublikowany").closest(".status-pill")).toHaveClass("status-published");
  });

  it("renders every invitation status including the new interrupted status", () => {
    const statuses: Parameters<typeof StatusPill>[0]["status"][] = [
      "invited",
      "started",
      "submitted",
      "expired",
      "interrupted",
    ];
    for (const status of statuses) {
      const { unmount } = renderPill(status);
      expect(document.querySelector(`.status-${status}`)).not.toBeNull();
      unmount();
    }
  });
});
